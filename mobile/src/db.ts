// Local, on-phone storage (SQLite). Single user, so everything is loaded into
// memory and filtered in JS; SQLite is just the durable copy.
import * as SQLite from 'expo-sqlite';
import { DEFAULT_CATS, type Cat } from './theme';
import type { Kind } from './instagram';

export type Item = {
  id: number; // doubles as the frame number: № 0012
  key: string;
  kind: Kind;
  url: string;
  shortcode: string | null;
  title: string;
  creator: string;
  note: string;
  caption: string; // read from the public embed page
  enriched: number; // 0 = not read yet, 1 = read, 2 = failed
  filedBy: string; // why it has its category: 'you' or e.g. 'Caption mentions gym'
  cats: string[]; // category ids
  sorted: boolean; // false = waiting in the Quick sort inbox
  savedAt: number; // ms
  opened: number; // times revisited inside Recollect
  lastOpened: number | null;
  done: boolean;
  source: string; // 'share' | 'manual' | 'import'
};

type Row = {
  id: number;
  key: string;
  kind: string;
  url: string;
  shortcode: string | null;
  title: string;
  creator: string;
  note: string;
  caption: string;
  enriched: number;
  filed_by: string;
  cats: string;
  sorted: number;
  saved_at: number;
  opened: number;
  last_opened: number | null;
  done: number;
  source: string;
};

const db = SQLite.openDatabaseSync('recollect.db');

export async function initDb(): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      url TEXT NOT NULL,
      shortcode TEXT,
      title TEXT NOT NULL DEFAULT '',
      creator TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      caption TEXT NOT NULL DEFAULT '',
      enriched INTEGER NOT NULL DEFAULT 0,
      cats TEXT NOT NULL DEFAULT '[]',
      sorted INTEGER NOT NULL DEFAULT 0,
      saved_at INTEGER NOT NULL,
      opened INTEGER NOT NULL DEFAULT 0,
      last_opened INTEGER,
      done INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'share'
    );
    CREATE TABLE IF NOT EXISTS activity (
      day TEXT PRIMARY KEY,
      revisits INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      color INTEGER NOT NULL DEFAULT 0,
      position INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS kv (
      k TEXT PRIMARY KEY,
      v TEXT NOT NULL
    );
  `);
  // Migrations for databases created by earlier builds.
  const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(items)');
  if (!cols.some((c) => c.name === 'filed_by')) {
    await db.execAsync(`ALTER TABLE items ADD COLUMN filed_by TEXT NOT NULL DEFAULT ''`);
  }
  const nCats = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM categories');
  if (!nCats?.n) {
    for (const c of DEFAULT_CATS) {
      await db.runAsync('INSERT OR IGNORE INTO categories (id, name, color, position) VALUES (?, ?, ?, ?)', c.id, c.name, c.color, c.position);
    }
  }
  // v2 reader uses /embed/captioned/: retry saves that came back without a caption.
  if (!(await kvGet<boolean>('reread-captioned', false))) {
    await db.execAsync(`UPDATE items SET enriched = 0 WHERE caption = '' AND shortcode IS NOT NULL`);
    await kvSet('reread-captioned', true);
  }
}

const toItem = (r: Row): Item => ({
  id: r.id,
  key: r.key,
  kind: r.kind as Kind,
  url: r.url,
  shortcode: r.shortcode,
  title: r.title,
  creator: r.creator,
  note: r.note,
  caption: r.caption,
  enriched: r.enriched,
  filedBy: r.filed_by ?? '',
  cats: safeCats(r.cats),
  sorted: !!r.sorted,
  savedAt: r.saved_at,
  opened: r.opened,
  lastOpened: r.last_opened,
  done: !!r.done,
  source: r.source,
});

function safeCats(s: string): string[] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export async function loadItems(): Promise<Item[]> {
  const rows = await db.getAllAsync<Row>('SELECT * FROM items ORDER BY saved_at DESC');
  return rows.map(toItem);
}

export async function findByKey(key: string): Promise<Item | null> {
  const r = await db.getFirstAsync<Row>('SELECT * FROM items WHERE key = ?', key);
  return r ? toItem(r) : null;
}

export async function insertItem(p: {
  key: string;
  kind: Kind;
  url: string;
  shortcode: string | null;
  creator?: string | null;
  source: string;
}): Promise<Item> {
  const res = await db.runAsync(
    'INSERT INTO items (key, kind, url, shortcode, creator, saved_at, source) VALUES (?, ?, ?, ?, ?, ?, ?)',
    p.key,
    p.kind,
    p.url,
    p.shortcode,
    p.creator ?? '',
    Date.now(),
    p.source,
  );
  const r = await db.getFirstAsync<Row>('SELECT * FROM items WHERE id = ?', res.lastInsertRowId);
  return toItem(r!);
}

export type ItemPatch = Partial<Pick<Item, 'title' | 'creator' | 'note' | 'caption' | 'enriched' | 'filedBy' | 'cats' | 'sorted' | 'done'>>;

export async function updateItem(id: number, patch: ItemPatch): Promise<void> {
  const sets: string[] = [];
  const vals: (string | number)[] = [];
  if (patch.title !== undefined) (sets.push('title = ?'), vals.push(patch.title));
  if (patch.creator !== undefined) (sets.push('creator = ?'), vals.push(patch.creator.replace(/^@/, '')));
  if (patch.note !== undefined) (sets.push('note = ?'), vals.push(patch.note));
  if (patch.caption !== undefined) (sets.push('caption = ?'), vals.push(patch.caption));
  if (patch.enriched !== undefined) (sets.push('enriched = ?'), vals.push(patch.enriched));
  if (patch.filedBy !== undefined) (sets.push('filed_by = ?'), vals.push(patch.filedBy));
  if (patch.cats !== undefined) (sets.push('cats = ?'), vals.push(JSON.stringify(patch.cats)));
  if (patch.sorted !== undefined) (sets.push('sorted = ?'), vals.push(patch.sorted ? 1 : 0));
  if (patch.done !== undefined) (sets.push('done = ?'), vals.push(patch.done ? 1 : 0));
  if (!sets.length) return;
  vals.push(id);
  await db.runAsync(`UPDATE items SET ${sets.join(', ')} WHERE id = ?`, vals);
}

export async function deleteItem(id: number): Promise<void> {
  await db.runAsync('DELETE FROM items WHERE id = ?', id);
}

export function dayKey(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** A revisit: opening a saved reel again. Feeds the streak. */
export async function markOpened(id: number): Promise<void> {
  const now = Date.now();
  await db.runAsync('UPDATE items SET opened = opened + 1, last_opened = ? WHERE id = ?', now, id);
  await db.runAsync(
    'INSERT INTO activity (day, revisits) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET revisits = revisits + 1',
    dayKey(),
  );
}

export async function loadActivity(): Promise<Record<string, number>> {
  const rows = await db.getAllAsync<{ day: string; revisits: number }>('SELECT * FROM activity');
  const out: Record<string, number> = {};
  rows.forEach((r) => (out[r.day] = r.revisits));
  return out;
}

export async function kvGet<T>(k: string, fallback: T): Promise<T> {
  const r = await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', k);
  if (!r) return fallback;
  try {
    return JSON.parse(r.v) as T;
  } catch {
    return fallback;
  }
}

export async function kvSet(k: string, v: unknown): Promise<void> {
  await db.runAsync(
    'INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v',
    k,
    JSON.stringify(v),
  );
}

/* ---------- categories ---------- */

export async function loadCategories(): Promise<Cat[]> {
  return db.getAllAsync<Cat>('SELECT id, name, color, position FROM categories ORDER BY position, name');
}

function slug(name: string): string {
  const s = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return s || 'cat';
}

/** Returns the id of the category with this name (case-insensitive), creating it if needed. */
export async function ensureCategory(name: string): Promise<string> {
  const clean = name.trim().slice(0, 40) || 'Untitled';
  const found = await db.getFirstAsync<{ id: string }>('SELECT id FROM categories WHERE lower(name) = lower(?)', clean);
  if (found) return found.id;
  const meta = await db.getFirstAsync<{ n: number; maxPos: number | null }>('SELECT COUNT(*) AS n, MAX(position) AS maxPos FROM categories');
  let id = slug(clean);
  for (let i = 2; await db.getFirstAsync('SELECT 1 FROM categories WHERE id = ?', id); i++) id = `${slug(clean)}-${i}`;
  await db.runAsync('INSERT INTO categories (id, name, color, position) VALUES (?, ?, ?, ?)', id, clean, meta?.n ?? 0, (meta?.maxPos ?? -1) + 1);
  return id;
}

export async function renameCategory(id: string, name: string): Promise<void> {
  await db.runAsync('UPDATE categories SET name = ? WHERE id = ?', name.trim().slice(0, 40), id);
}

/** Deletes the category and removes it from every save (saves left with none go back to Quick sort). */
export async function deleteCategory(id: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    const rows = await db.getAllAsync<{ id: number; cats: string }>("SELECT id, cats FROM items WHERE cats LIKE '%' || ? || '%'", `"${id}"`);
    for (const r of rows) {
      const cats = safeCats(r.cats).filter((c) => c !== id);
      await db.runAsync(
        "UPDATE items SET cats = ?, sorted = CASE WHEN ? = '[]' THEN 0 ELSE sorted END, filed_by = CASE WHEN ? = '[]' THEN '' ELSE filed_by END WHERE id = ?",
        JSON.stringify(cats),
        JSON.stringify(cats),
        JSON.stringify(cats),
        r.id,
      );
    }
    await db.runAsync('DELETE FROM categories WHERE id = ?', id);
  });
}

/* ---------- Instagram export import ---------- */

export type ImportEntry = {
  key: string;
  kind: Kind;
  url: string;
  shortcode: string | null;
  creator: string;
  savedAt: number; // ms
  folders: string[];
};

export type ImportStats = { added: number; updated: number; skipped: number; folders: { name: string; count: number }[] };

export async function importEntries(entries: ImportEntry[]): Promise<ImportStats> {
  const stats: ImportStats = { added: 0, updated: 0, skipped: 0, folders: [] };
  const folderIds = new Map<string, string>();
  const folderCount = new Map<string, number>();
  for (const e of entries) for (const f of e.folders) folderCount.set(f, (folderCount.get(f) ?? 0) + 1);
  for (const f of folderCount.keys()) folderIds.set(f, await ensureCategory(f));

  await db.withTransactionAsync(async () => {
    for (const e of entries) {
      const cats = [...new Set(e.folders.map((f) => folderIds.get(f)!))];
      const filedBy = e.folders.length ? `folder:${e.folders.join(', ')}` : '';
      const existing = await db.getFirstAsync<Row>('SELECT * FROM items WHERE key = ?', e.key);
      if (!existing) {
        await db.runAsync(
          'INSERT INTO items (key, kind, url, shortcode, creator, saved_at, source, cats, sorted, filed_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          e.key,
          e.kind,
          e.url,
          e.shortcode,
          e.creator,
          e.savedAt || Date.now(),
          'import',
          JSON.stringify(cats),
          cats.length ? 1 : 0,
          filedBy,
        );
        stats.added++;
        continue;
      }
      // Already in Recollect: keep your own choices, add the Instagram folders otherwise.
      const cur = toItem(existing);
      const merged = cur.filedBy === 'you' ? cur.cats : [...new Set([...cats, ...cur.cats])];
      const changed = merged.length !== cur.cats.length || (!cur.creator && e.creator) || (e.savedAt && e.savedAt < cur.savedAt);
      if (!changed) {
        stats.skipped++;
        continue;
      }
      await db.runAsync(
        'UPDATE items SET cats = ?, sorted = ?, filed_by = ?, creator = ?, saved_at = ? WHERE id = ?',
        JSON.stringify(merged),
        merged.length ? 1 : 0,
        cur.filedBy === 'you' ? 'you' : cats.length ? filedBy : cur.filedBy,
        cur.creator || e.creator,
        e.savedAt && e.savedAt < cur.savedAt ? e.savedAt : cur.savedAt,
        cur.id,
      );
      stats.updated++;
    }
  });

  // Default categories nobody uses get out of the way once your own folders exist.
  if (folderIds.size) {
    for (const c of DEFAULT_CATS) {
      const used = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM items WHERE cats LIKE '%' || ? || '%'", `"${c.id}"`);
      const isFolder = [...folderIds.values()].includes(c.id);
      if (!used?.n && !isFolder) await db.runAsync('DELETE FROM categories WHERE id = ?', c.id);
    }
  }
  stats.folders = [...folderCount.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  return stats;
}
