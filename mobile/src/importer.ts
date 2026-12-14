// Reads Instagram's "Download your information" export (JSON, "Saved").
// Files we care about, wherever they sit in the zip:
//   saved_posts.json       – every save (incl. ones not in a folder), creator + date
//   saved_collections.json – folder names and which posts are in each
// Current layout (2025+): root arrays of { timestamp, label_values: [...] }.
//   saved_posts: label_values = URL, Caption, Owner{Username}; timestamp = save time.
//   saved_collections: label_values = Name, Update time, Media[ { dict: <post fields> } ].
// Older layouts are handled by a generic walk: any object holding an instagram.com
// post link is a save, and "Collection" header entries set the current folder name.
// Pure (no phone APIs) so it can be tested on a PC.
import { strFromU8, unzipSync } from 'fflate';
import { parseShare } from './instagram';
import type { ImportEntry } from './db';

type Json = unknown;

const POST_RE = /instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:reels?|p|tv)\/[A-Za-z0-9_-]+/i;

export type ParsedExport = { entries: ImportEntry[]; files: string[]; warnings: string[] };

export function parseExport(files: { name: string; bytes: Uint8Array }[]): ParsedExport {
  const jsonDocs: { name: string; data: Json }[] = [];
  const warnings: string[] = [];
  const seenFiles: string[] = [];

  for (const f of files) {
    const isZip = f.bytes[0] === 0x50 && f.bytes[1] === 0x4b;
    if (isZip) {
      let unzipped: Record<string, Uint8Array> = {};
      try {
        unzipped = unzipSync(f.bytes, { filter: (z) => /saved[^/]*\.json$/i.test(z.name) });
      } catch (e) {
        warnings.push(`Couldn't open ${f.name}: ${String(e)}`);
        continue;
      }
      for (const [name, data] of Object.entries(unzipped)) {
        seenFiles.push(name);
        try {
          jsonDocs.push({ name, data: JSON.parse(strFromU8(data)) });
        } catch {
          warnings.push(`${name} isn't valid JSON (was the export made as HTML?)`);
        }
      }
      if (!Object.keys(unzipped).length) {
        warnings.push(`${f.name} has no saved_posts.json or saved_collections.json. Make sure "Saved" was ticked and the format was JSON.`);
      }
    } else {
      seenFiles.push(f.name);
      try {
        jsonDocs.push({ name: f.name, data: JSON.parse(strFromU8(f.bytes)) });
      } catch {
        warnings.push(`${f.name} isn't a zip or JSON file.`);
      }
    }
  }

  const byKey = new Map<string, ImportEntry>();
  /** dated = ts is the real save time (saved_posts), not a folder's creation time. */
  const add = (href: string, creator: string, ts: number, folder: string | null, caption = '', dated = false) => {
    const p = parseShare(href);
    if (!p || p.kind === 'link') return;
    const cur = byKey.get(p.key);
    const at = ts > 0 ? (ts < 1e12 ? ts * 1000 : ts) : 0;
    const cap = caption ? fixMojibake(caption).trim() : '';
    if (!cur) {
      byKey.set(p.key, {
        key: p.key,
        kind: p.kind,
        url: p.url,
        shortcode: p.shortcode,
        creator: cleanCreator(creator) || p.creator || '',
        savedAt: at,
        dated: dated && at > 0,
        caption: cap,
        folders: folder ? [folder] : [],
      });
      return;
    }
    if (!cur.creator && creator) cur.creator = cleanCreator(creator);
    if (!cur.caption && cap) cur.caption = cap;
    if (at) {
      if (dated && !cur.dated) {
        cur.savedAt = at;
        cur.dated = true;
      } else if (dated === cur.dated && (!cur.savedAt || at < cur.savedAt)) cur.savedAt = at;
    }
    if (folder && !cur.folders.includes(folder)) cur.folders.push(folder);
  };

  // Current layout first; docs it understands are skipped by the generic walk.
  const handled = new Set<Json>();
  for (const doc of jsonDocs) {
    const list = topList(doc.data);
    if (!list || !list.some((e) => labelValues(e))) continue;
    handled.add(doc.data);
    for (const e of list) {
      const lv = labelValues(e);
      if (!lv) continue;
      const ts = isObj(e) && typeof e.timestamp === 'number' ? e.timestamp : 0;
      const media = group(lv, 'Media');
      const name = field(lv, 'Name');
      if (media && name !== null) {
        // A folder: its posts sit inside. The entry's timestamp is when the folder was made.
        const folder = fixMojibake(name.trim()) || null;
        for (const m of media) {
          const rec = isObj(m) && Array.isArray(m.dict) ? (m.dict as Json[]) : null;
          if (!rec) continue;
          const post = postFields(rec);
          if (post) add(post.url, post.creator, ts, folder, post.caption, false);
        }
        continue;
      }
      const post = postFields(lv);
      if (post) add(post.url, post.creator, ts, null, post.caption, true);
    }
  }

  // Collections first is not required: entries merge by reel.
  for (const doc of jsonDocs) {
    if (handled.has(doc.data)) continue;
    const isCollections = /collection/i.test(doc.name) || hasKey(doc.data, 'saved_saved_collections');
    const list = topList(doc.data);
    if (!list) continue;

    let folder: string | null = null;
    const headerSeen = list.some((e) => collectionHeaderName(e) !== null);

    for (const e of list) {
      const header = collectionHeaderName(e);
      if (header !== null) {
        folder = header;
        // Some layouts put the folder's items inside the header entry.
      }
      const links = findLinks(e);
      if (!links.length) continue;
      const ts = findTimestamp(e);
      let creator = creatorOf(e);
      let f: string | null = isCollections ? folder : null;
      // Layout without header rows: each entry is { title: <folder>, ...links } — the title is the folder, not a creator.
      if (isCollections && !headerSeen) {
        f = titleOf(e);
        if (creator === f) creator = '';
      }
      for (const href of links) add(href, header !== null ? '' : creator, ts, f, '', !isCollections);
    }
  }

  const entries = [...byKey.values()].sort((a, b) => b.savedAt - a.savedAt);
  if (!entries.length && !warnings.length) warnings.push('No saved posts were found in that file.');
  return { entries, files: seenFiles, warnings };
}

/* ---------- JSON helpers ---------- */

type LV = Json[];

function labelValues(e: Json): LV | null {
  return isObj(e) && Array.isArray(e.label_values) ? (e.label_values as LV) : null;
}

/** { label: "Caption", value: "..." } → value */
function field(lv: LV, label: string): string | null {
  for (const x of lv) {
    if (isObj(x) && x.label === label) {
      if (typeof x.value === 'string') return x.value;
      if (typeof x.href === 'string') return x.href;
    }
  }
  return null;
}

/** { title: "Owner", dict: [...] } → dict */
function group(lv: LV, title: string): Json[] | null {
  for (const x of lv) if (isObj(x) && x.title === title && Array.isArray(x.dict)) return x.dict as Json[];
  return null;
}

function postFields(lv: LV): { url: string; caption: string; creator: string } | null {
  const url = field(lv, 'URL');
  if (!url || !POST_RE.test(url)) return null;
  const owner = group(lv, 'Owner')?.find((o) => isObj(o) && Array.isArray(o.dict));
  const creator = owner && isObj(owner) ? field(owner.dict as LV, 'Username') ?? '' : '';
  return { url, caption: field(lv, 'Caption') ?? '', creator };
}

function isObj(v: Json): v is Record<string, Json> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function hasKey(v: Json, k: string): boolean {
  return isObj(v) && k in v;
}

/** The main array of entries: either the root array or the first array-valued property. */
function topList(v: Json): Json[] | null {
  if (Array.isArray(v)) return v;
  if (!isObj(v)) return null;
  const arrays = Object.values(v).filter(Array.isArray) as Json[][];
  arrays.sort((a, b) => b.length - a.length);
  return arrays[0] ?? null;
}

function findLinks(v: Json, out: string[] = [], depth = 0): string[] {
  if (depth > 8) return out;
  if (typeof v === 'string') {
    if (POST_RE.test(v)) out.push(v);
  } else if (Array.isArray(v)) {
    v.forEach((x) => findLinks(x, out, depth + 1));
  } else if (isObj(v)) {
    Object.values(v).forEach((x) => findLinks(x, out, depth + 1));
  }
  return [...new Set(out)];
}

function findTimestamp(v: Json, depth = 0): number {
  if (depth > 8) return 0;
  if (isObj(v)) {
    for (const [k, x] of Object.entries(v)) {
      if (/timestamp/i.test(k) && typeof x === 'number' && x > 0) return x;
    }
    for (const x of Object.values(v)) {
      const t = findTimestamp(x, depth + 1);
      if (t) return t;
    }
  } else if (Array.isArray(v)) {
    for (const x of v) {
      const t = findTimestamp(x, depth + 1);
      if (t) return t;
    }
  }
  return 0;
}

function titleOf(e: Json): string | null {
  if (!isObj(e)) return null;
  const t = e.title;
  return typeof t === 'string' && t.trim() ? fixMojibake(t.trim()) : null;
}

/** A header row looks like { title: "Collection", string_map_data: { Name: { value: "Gym" }, "Creation Time": ... } } */
function collectionHeaderName(e: Json): string | null {
  if (!isObj(e)) return null;
  const smd = isObj(e.string_map_data) ? e.string_map_data : null;
  const name = smd && isObj(smd.Name) && typeof smd.Name.value === 'string' ? smd.Name.value : null;
  const isHeader = e.title === 'Collection' || (smd && ('Creation Time' in smd || 'Created' in smd) && !findLinks(e).length);
  if (!isHeader) return null;
  return name ? fixMojibake(name.trim()) : titleOf(e) !== 'Collection' ? titleOf(e) : null;
}

function creatorOf(e: Json): string {
  if (!isObj(e)) return '';
  const smd = isObj(e.string_map_data) ? e.string_map_data : null;
  if (smd && isObj(smd.Name) && typeof smd.Name.value === 'string') return smd.Name.value;
  return titleOf(e) ?? '';
}

function cleanCreator(s: string): string {
  const c = fixMojibake(s).trim().replace(/^@/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(c) ? c : '';
}

/** Instagram exports encode non-ASCII text as Latin-1 escaped UTF-8 bytes ("CafÃ©" for "Café"). */
function fixMojibake(s: string): string {
  if (!/[Â-ô][\u0080-¿]/.test(s)) return s;
  try {
    const bytes = new Uint8Array([...s].map((ch) => ch.charCodeAt(0) & 0xff));
    const decoded = strFromU8(bytes);
    return decoded.includes('�') ? s : decoded;
  } catch {
    return s;
  }
}
