// Reads Instagram's "Download your information" export (JSON, "Saved").
// Files we care about, wherever they sit in the zip:
//   saved_posts.json       – every save (incl. ones not in a folder), creator + date
//   saved_collections.json – folder names and which posts are in each
// The layout has changed over the years, so this walks the JSON generically:
// any object holding an instagram.com post link is a save, and "Collection"
// header entries set the current folder name.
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
  const add = (href: string, creator: string, ts: number, folder: string | null) => {
    const p = parseShare(href);
    if (!p || p.kind === 'link') return;
    const cur = byKey.get(p.key);
    const savedAt = ts > 0 ? (ts < 1e12 ? ts * 1000 : ts) : 0;
    if (!cur) {
      byKey.set(p.key, {
        key: p.key,
        kind: p.kind,
        url: p.url,
        shortcode: p.shortcode,
        creator: cleanCreator(creator) || p.creator || '',
        savedAt,
        folders: folder ? [folder] : [],
      });
      return;
    }
    if (!cur.creator && creator) cur.creator = cleanCreator(creator);
    if (savedAt && (!cur.savedAt || savedAt < cur.savedAt)) cur.savedAt = savedAt;
    if (folder && !cur.folders.includes(folder)) cur.folders.push(folder);
  };

  // Collections first is not required: entries merge by reel.
  for (const doc of jsonDocs) {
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
      for (const href of links) add(href, header !== null ? '' : creator, ts, f);
    }
  }

  const entries = [...byKey.values()].sort((a, b) => b.savedAt - a.savedAt);
  if (!entries.length && !warnings.length) warnings.push('No saved posts were found in that file.');
  return { entries, files: seenFiles, warnings };
}

/* ---------- JSON helpers ---------- */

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
