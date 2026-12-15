// Local, on-phone storage (SQLite). Single user, so everything is loaded into
// memory and filtered in JS; SQLite is just the durable copy.
import * as SQLite from 'expo-sqlite';
import type { Kind } from './instagram';

export type Item = {
  id: number;
  key: string;
  kind: Kind;
  url: string;
  shortcode: string | null;
  title: string;
  creator: string;
  note: string;
  caption: string; // from the Instagram export or the public embed page
  enriched: number; // caption/creator read: 0 = not yet, 1 = done, 2 = failed
  cats: string[]; // topic ids (topics.ts)
  filedBy: string; // 'you' when you picked the topic, otherwise the reason it was picked
  folders: string[]; // the Instagram folders it was saved in (search hint only)
  thumb: string; // local file uri of the cover image, '' if none yet
  thumbState: number; // 0 = not tried, 1 = saved, 2 = failed
  savedAt: number; // ms
  addedAt: number; // when you shared or pasted it into Recollect (ms); 0 = came only from an import
  opened: number; // times opened inside Recollect
  lastOpened: number | null;
  source: string; // 'share' | 'manual' | 'import'
  play: number; // plays inside the app: 0 = not known yet, 1 = yes, 2 = Instagram only plays it in its own app (licensed music), 3 = deleted from Instagram
  fav: number; // hearted at (ms), 0 = not a favourite
  learn: number; // 0 = just a save, 1 = learning it, 2 = absorbed
  learnAt: number; // when the learning status last changed (ms)
  listen: number; // 1 = "AI listens": record what's said when it plays here
  transcript: string; // what's said in the reel (speech-to-text), '' if not heard yet or no speech
  heardCov: number; // share of the reel the transcript covers, 0..1 (0 = not heard)
  heardAt: number; // when it was transcribed (ms)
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
  folders: string;
  thumb: string;
  thumb_state: number;
  saved_at: number;
  opened: number;
  last_opened: number | null;
  source: string;
  play: number;
  fav: number;
  learn: number;
  learn_at: number;
  listen: number;
  transcript: string;
  heard_cov: number;
  heard_at: number;
  added_at: number;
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
    CREATE TABLE IF NOT EXISTS kv (
      k TEXT PRIMARY KEY,
      v TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS removed (
      key TEXT PRIMARY KEY,
      at INTEGER NOT NULL
    );
    -- Ask Claude: the conversation about one reel (deleted with the reel).
    CREATE TABLE IF NOT EXISTS chats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_key TEXT NOT NULL,
      role TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'chat',
      text TEXT NOT NULL,
      model TEXT NOT NULL DEFAULT '',
      cost REAL NOT NULL DEFAULT 0,
      at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS chats_key ON chats (item_key);
    -- What you learned. Kept with a copy of the reel's title and creator, so notes outlive
    -- the reel itself ("What I've learned").
    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_key TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      creator TEXT NOT NULL DEFAULT '',
      topic TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'me',
      at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS notes_key ON notes (item_key);
  `);
  // Migrations for databases created by earlier builds.
  const cols = new Set((await db.getAllAsync<{ name: string }>('PRAGMA table_info(items)')).map((c) => c.name));
  if (!cols.has('filed_by')) await db.execAsync(`ALTER TABLE items ADD COLUMN filed_by TEXT NOT NULL DEFAULT ''`);
  if (!cols.has('folders')) await db.execAsync(`ALTER TABLE items ADD COLUMN folders TEXT NOT NULL DEFAULT '[]'`);
  if (!cols.has('thumb')) await db.execAsync(`ALTER TABLE items ADD COLUMN thumb TEXT NOT NULL DEFAULT ''`);
  if (!cols.has('thumb_state')) await db.execAsync(`ALTER TABLE items ADD COLUMN thumb_state INTEGER NOT NULL DEFAULT 0`);
  if (!cols.has('play')) await db.execAsync(`ALTER TABLE items ADD COLUMN play INTEGER NOT NULL DEFAULT 0`);
  if (!cols.has('fav')) await db.execAsync(`ALTER TABLE items ADD COLUMN fav INTEGER NOT NULL DEFAULT 0`);
  if (!cols.has('learn')) await db.execAsync(`ALTER TABLE items ADD COLUMN learn INTEGER NOT NULL DEFAULT 0`);
  if (!cols.has('learn_at')) await db.execAsync(`ALTER TABLE items ADD COLUMN learn_at INTEGER NOT NULL DEFAULT 0`);
  if (!cols.has('listen')) await db.execAsync(`ALTER TABLE items ADD COLUMN listen INTEGER NOT NULL DEFAULT 0`);
  if (!cols.has('transcript')) await db.execAsync(`ALTER TABLE items ADD COLUMN transcript TEXT NOT NULL DEFAULT ''`);
  if (!cols.has('heard_cov')) await db.execAsync(`ALTER TABLE items ADD COLUMN heard_cov REAL NOT NULL DEFAULT 0`);
  if (!cols.has('heard_at')) await db.execAsync(`ALTER TABLE items ADD COLUMN heard_at INTEGER NOT NULL DEFAULT 0`);
  if (!cols.has('added_at')) {
    // "Newly added": reels you shared or pasted in. Earlier ones count from their save time; imports don't count.
    await db.execAsync(`ALTER TABLE items ADD COLUMN added_at INTEGER NOT NULL DEFAULT 0`);
    await db.execAsync(`UPDATE items SET added_at = saved_at WHERE source <> 'import'`);
  }
  // Notes used to be one text field per reel: move them into the notes list once.
  if (!(await kvGet<boolean>('notes-v1', false))) {
    await db.execAsync(
      `INSERT INTO notes (item_key, title, creator, url, body, source, at)
       SELECT key, title, creator, url, note, 'me', COALESCE(last_opened, saved_at) FROM items WHERE TRIM(note) <> ''`,
    );
    await kvSet('notes-v1', true);
  }

  // Topics replace folder categories: remember each reel's Instagram folders by name (for search),
  // then the topics are assigned by the store (topics.ts).
  if (!(await kvGet<boolean>('topics-v1', false))) {
    const hasCats = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'categories'");
    if (hasCats?.n) {
      const names = new Map((await db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM categories')).map((c) => [c.id, c.name]));
      const rows = await db.getAllAsync<{ id: number; cats: string; filed_by: string }>('SELECT id, cats, filed_by FROM items');
      await db.withTransactionAsync(async () => {
        for (const r of rows) {
          let ids: string[] = [];
          if (r.filed_by.startsWith('folder:')) ids = safeList(r.cats);
          else if (r.filed_by.startsWith('moved:')) ids = r.filed_by.slice(6).split('|')[0].split(',');
          const folders = ids.map((i) => names.get(i)).filter((n): n is string => !!n);
          await db.runAsync("UPDATE items SET folders = ?, cats = '[]', filed_by = '' WHERE id = ?", JSON.stringify(folders), r.id);
        }
      });
    }
    await kvSet('topics-v1', true);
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
  cats: safeList(r.cats),
  folders: safeList(r.folders ?? '[]'),
  thumb: r.thumb ?? '',
  thumbState: r.thumb_state ?? 0,
  savedAt: r.saved_at,
  addedAt: r.added_at ?? 0,
  opened: r.opened,
  lastOpened: r.last_opened,
  source: r.source,
  play: r.play ?? 0,
  fav: r.fav ?? 0,
  learn: r.learn ?? 0,
  learnAt: r.learn_at ?? 0,
  listen: r.listen ?? 0,
  transcript: r.transcript ?? '',
  heardCov: r.heard_cov ?? 0,
  heardAt: r.heard_at ?? 0,
});

function safeList(s: string): string[] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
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

export async function insertItem(p: { key: string; kind: Kind; url: string; shortcode: string | null; creator?: string | null; source: string }): Promise<Item> {
  // Sharing a reel on purpose brings it back even if it was deleted before.
  await db.runAsync('DELETE FROM removed WHERE key = ?', p.key);
  const now = Date.now();
  const res = await db.runAsync(
    'INSERT INTO items (key, kind, url, shortcode, creator, saved_at, added_at, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    p.key,
    p.kind,
    p.url,
    p.shortcode,
    p.creator ?? '',
    now,
    now,
    p.source,
  );
  const r = await db.getFirstAsync<Row>('SELECT * FROM items WHERE id = ?', res.lastInsertRowId);
  return toItem(r!);
}

export type ItemPatch = Partial<Pick<Item, 'title' | 'creator' | 'note' | 'caption' | 'enriched' | 'filedBy' | 'cats' | 'thumb' | 'thumbState' | 'play' | 'fav' | 'learn' | 'learnAt' | 'listen' | 'transcript' | 'heardCov' | 'heardAt'>>;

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
  if (patch.thumb !== undefined) (sets.push('thumb = ?'), vals.push(patch.thumb));
  if (patch.thumbState !== undefined) (sets.push('thumb_state = ?'), vals.push(patch.thumbState));
  if (patch.play !== undefined) (sets.push('play = ?'), vals.push(patch.play));
  if (patch.fav !== undefined) (sets.push('fav = ?'), vals.push(patch.fav));
  if (patch.learn !== undefined) (sets.push('learn = ?'), vals.push(patch.learn));
  if (patch.learnAt !== undefined) (sets.push('learn_at = ?'), vals.push(patch.learnAt));
  if (patch.listen !== undefined) (sets.push('listen = ?'), vals.push(patch.listen));
  if (patch.transcript !== undefined) (sets.push('transcript = ?'), vals.push(patch.transcript));
  if (patch.heardCov !== undefined) (sets.push('heard_cov = ?'), vals.push(patch.heardCov));
  if (patch.heardAt !== undefined) (sets.push('heard_at = ?'), vals.push(patch.heardAt));
  if (!sets.length) return;
  vals.push(id);
  await db.runAsync(`UPDATE items SET ${sets.join(', ')} WHERE id = ?`, vals);
}

/** Topic assignments for many reels in one transaction. */
export async function setTopicsMany(updates: { id: number; cats: string[]; filedBy: string }[]): Promise<void> {
  if (!updates.length) return;
  await db.withTransactionAsync(async () => {
    for (const u of updates) await db.runAsync('UPDATE items SET cats = ?, filed_by = ? WHERE id = ?', JSON.stringify(u.cats), u.filedBy, u.id);
  });
}

/** Deletes a save and remembers its link, so a later re-import doesn't bring it back. */
/**
 * A reel saved as an Instagram short link, now resolved: give it its real identity. If that reel
 * is already saved, the short-link copy goes (keeping your notes and topic choice on the other one
 * only if it has none) and the existing reel moves to the front of "Newly added".
 */
export async function resolveLinkItem(id: number, p: { key: string; kind: Kind; url: string; shortcode: string | null; creator: string | null }): Promise<'updated' | 'merged'> {
  const other = await db.getFirstAsync<{ id: number }>('SELECT id FROM items WHERE key = ? AND id <> ?', p.key, id);
  if (other) {
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE items SET added_at = MAX(added_at, (SELECT added_at FROM items WHERE id = ?)),
           note = CASE WHEN note = '' THEN (SELECT note FROM items WHERE id = ?) ELSE note END
         WHERE id = ?`,
        id,
        id,
        other.id,
      );
      await db.runAsync('UPDATE notes SET item_key = ? WHERE item_key = (SELECT key FROM items WHERE id = ?)', p.key, id);
      await db.runAsync('DELETE FROM chats WHERE item_key = (SELECT key FROM items WHERE id = ?)', id);
      await db.runAsync('DELETE FROM items WHERE id = ?', id);
    });
    return 'merged';
  }
  await db.runAsync(
    `UPDATE items SET key = ?, kind = ?, url = ?, shortcode = ?, creator = CASE WHEN creator = '' THEN ? ELSE creator END,
       enriched = 0, thumb_state = 0, play = 0 WHERE id = ?`,
    p.key,
    p.kind,
    p.url,
    p.shortcode,
    p.creator ?? '',
    id,
  );
  return 'updated';
}

export async function deleteItem(id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('INSERT OR REPLACE INTO removed (key, at) SELECT key, ? FROM items WHERE id = ?', Date.now(), id);
    // The Claude conversation goes with the reel; your notes stay ("What I've learned").
    await db.runAsync('DELETE FROM chats WHERE item_key = (SELECT key FROM items WHERE id = ?)', id);
    await db.runAsync('DELETE FROM items WHERE id = ?', id);
  });
}

/* ---------- Ask Claude + notes ---------- */

export type ChatMsg = { id: number; itemKey: string; role: 'user' | 'assistant'; kind: 'summary' | 'chat'; text: string; model: string; cost: number; at: number };

export async function loadChat(itemKey: string): Promise<ChatMsg[]> {
  const rows = await db.getAllAsync<{ id: number; item_key: string; role: string; kind: string; text: string; model: string; cost: number; at: number }>(
    'SELECT * FROM chats WHERE item_key = ? ORDER BY id',
    itemKey,
  );
  return rows.map((r) => ({ id: r.id, itemKey: r.item_key, role: r.role === 'user' ? 'user' : 'assistant', kind: r.kind === 'summary' ? 'summary' : 'chat', text: r.text, model: r.model, cost: r.cost, at: r.at }));
}

export async function addChat(m: Omit<ChatMsg, 'id'>): Promise<ChatMsg> {
  const res = await db.runAsync('INSERT INTO chats (item_key, role, kind, text, model, cost, at) VALUES (?, ?, ?, ?, ?, ?, ?)', m.itemKey, m.role, m.kind, m.text, m.model, m.cost, m.at);
  return { ...m, id: res.lastInsertRowId };
}

export async function deleteChatMsg(id: number): Promise<void> {
  await db.runAsync('DELETE FROM chats WHERE id = ?', id);
}

export async function clearChat(itemKey: string): Promise<void> {
  await db.runAsync('DELETE FROM chats WHERE item_key = ?', itemKey);
}

export type Note = { id: number; itemKey: string; title: string; creator: string; topic: string; url: string; body: string; source: 'me' | 'claude'; at: number };

type NoteRow = { id: number; item_key: string; title: string; creator: string; topic: string; url: string; body: string; source: string; at: number };
const toNote = (r: NoteRow): Note => ({ id: r.id, itemKey: r.item_key, title: r.title, creator: r.creator, topic: r.topic, url: r.url, body: r.body, source: r.source === 'claude' ? 'claude' : 'me', at: r.at });

export async function loadNotes(): Promise<Note[]> {
  return (await db.getAllAsync<NoteRow>('SELECT * FROM notes ORDER BY at DESC, id DESC')).map(toNote);
}

export async function addNote(n: Omit<Note, 'id'>): Promise<Note> {
  const res = await db.runAsync('INSERT INTO notes (item_key, title, creator, topic, url, body, source, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', n.itemKey, n.title, n.creator, n.topic, n.url, n.body, n.source, n.at);
  return { ...n, id: res.lastInsertRowId };
}

export async function deleteNote(id: number): Promise<void> {
  await db.runAsync('DELETE FROM notes WHERE id = ?', id);
}

/** Sharing a reel you already have puts it back at the front of "Newly added". */
export async function markAdded(id: number, at: number): Promise<void> {
  await db.runAsync('UPDATE items SET added_at = ? WHERE id = ?', at, id);
}

export async function markOpened(id: number): Promise<void> {
  await db.runAsync('UPDATE items SET opened = opened + 1, last_opened = ? WHERE id = ?', Date.now(), id);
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
  await db.runAsync('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, JSON.stringify(v));
}

/* ---------- Instagram export import ---------- */

export type ImportEntry = {
  key: string;
  kind: Kind;
  url: string;
  shortcode: string | null;
  creator: string;
  savedAt: number; // ms
  dated: boolean; // savedAt is the real save time (not a folder's creation time)
  caption: string;
  folders: string[];
};

export type ImportStats = { added: number; updated: number; skipped: number; folders: { name: string; count: number }[] };

export async function importEntries(entries: ImportEntry[]): Promise<ImportStats> {
  const stats: ImportStats = { added: 0, updated: 0, skipped: 0, folders: [] };
  const folderCount = new Map<string, number>();
  for (const e of entries) for (const f of e.folders) folderCount.set(f, (folderCount.get(f) ?? 0) + 1);

  const removed = new Set((await db.getAllAsync<{ key: string }>('SELECT key FROM removed')).map((r) => r.key));
  await db.withTransactionAsync(async () => {
    for (const e of entries) {
      if (removed.has(e.key)) {
        stats.skipped++;
        continue;
      }
      const existing = await db.getFirstAsync<Row>('SELECT * FROM items WHERE key = ?', e.key);
      if (!existing) {
        await db.runAsync(
          'INSERT INTO items (key, kind, url, shortcode, creator, caption, enriched, saved_at, source, folders) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          e.key,
          e.kind,
          e.url,
          e.shortcode,
          e.creator,
          e.caption,
          e.caption ? 1 : 0,
          e.savedAt || Date.now(),
          'import',
          JSON.stringify(e.folders),
        );
        stats.added++;
        continue;
      }
      const cur = toItem(existing);
      const folders = [...new Set([...cur.folders, ...e.folders])];
      const at = e.savedAt && ((cur.source === 'import' && e.dated) || e.savedAt < cur.savedAt) ? e.savedAt : cur.savedAt;
      const caption = cur.caption || e.caption;
      const creator = cur.creator || e.creator;
      if (folders.length === cur.folders.length && at === cur.savedAt && caption === cur.caption && creator === cur.creator) {
        stats.skipped++;
        continue;
      }
      await db.runAsync(
        'UPDATE items SET folders = ?, saved_at = ?, caption = ?, creator = ?, enriched = ? WHERE id = ?',
        JSON.stringify(folders),
        at,
        caption,
        creator,
        caption ? 1 : cur.enriched,
        cur.id,
      );
      stats.updated++;
    }
  });
  stats.folders = [...folderCount.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  return stats;
}
