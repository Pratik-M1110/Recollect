// App state in one React context: reels in memory, SQLite as the durable copy.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as db from './db';
import type { ImportEntry, ImportStats, Item, ItemPatch, Note } from './db';
import { DEFAULT_MODEL, getApiKey, sortCandidates, sortLeftovers } from './claude';
import { isShareLink, resolveShareLink, type ParsedShare } from './instagram';
import { assignTopics, TOPIC_RULES_VERSION } from './topics';
import { factPoolIds } from './facts';
import type { ThemeMode } from './theme';

export type Tab = 'home' | 'discover' | 'search' | 'topics';

export type SaveSheet = { itemId: number; existed: boolean; fromShare: boolean };

type Toast = { msg: string; at: number } | null;
export type Watch = { id: number; at: number };
export type Playlist = { ids: number[]; start: number; title: string; at: number };
const HISTORY_MAX = 500;

type Store = {
  ready: boolean;
  /** The database is open: a shared reel can be saved even before everything else has loaded. */
  dbOpen: boolean;
  items: Item[];
  byId: (id: number) => Item | undefined;
  /** "Did you know?" candidates (ids, best first). Saved, so Home shows them at once; null until known. */
  factIds: number[] | null;
  tab: Tab;
  setTab: (t: Tab) => void;
  detailId: number | null;
  /** queue: the list it was opened from (e.g. a topic), so full screen on its page swipes through that list. */
  openDetail: (id: number, queue?: number[]) => void;
  detailQueue: number[] | null;
  closeDetail: () => void;
  topicOpen: string | null;
  openTopic: (id: string | null) => void;
  sheet: SaveSheet | null;
  setSheet: (s: SaveSheet | null) => void;
  toast: Toast;
  showToast: (msg: string) => void;
  save: (p: ParsedShare, source: string) => Promise<{ item: Item; existed: boolean }>;
  update: (id: number, patch: ItemPatch) => Promise<void>;
  setTopics: (id: number, cats: string[]) => Promise<void>;
  /** stay: removed while swiping in full screen: the reel page moves to the next reel instead of closing. */
  remove: (id: number, opts?: { stay?: boolean }) => Promise<void>;
  /** Heart / un-heart a reel. Returns true when it became a favourite. */
  toggleFav: (id: number) => boolean;
  searchQ: string;
  setSearchQ: (q: string) => void;
  importSaves: (entries: ImportEntry[]) => Promise<ImportStats>;
  importOpen: boolean;
  setImportOpen: (v: boolean) => void;
  themeMode: ThemeMode;
  setThemeMode: (m: ThemeMode) => void;
  /** Reels you've come across in Discover (or opened). */
  seen: Set<number>;
  markSeen: (id: number) => void;
  explored: (it: Item) => boolean;
  discoverTopic: string | null;
  setDiscoverTopic: (id: string | null) => void;
  /** A list of reels to swipe through in Discover (discoverTopic 'list'), e.g. a Home shelf. */
  playlist: Playlist | null;
  /** Opens Discover full screen at `startId`, swiping through `ids` like Instagram's reels. */
  playReels: (ids: number[], startId: number, title: string) => void;
  addOpen: boolean;
  setAddOpen: (v: boolean) => void;
  /** You signed in to Instagram inside Recollect, so licensed-music reels can play here. */
  igSignedIn: boolean;
  setIgSignedIn: (v: boolean) => void;
  igLoginOpen: boolean;
  setIgLoginOpen: (v: boolean) => void;
  /** What you learned, newest first. Notes stay after their reel is deleted. */
  notes: Note[];
  addNote: (it: Item, body: string, source: 'me' | 'claude') => Promise<void>;
  removeNote: (id: number) => Promise<void>;
  /** 0 = just a save, 1 = learning it, 2 = absorbed. */
  setLearn: (id: number, learn: number) => void;
  claudeModel: string;
  setClaudeModel: (m: string) => void;
  /** Opt-in: reels the rules leave in Everything else are sorted by Claude Haiku (claude.ts). */
  aiSort: boolean;
  setAiSort: (on: boolean) => void;
  /** What the last AI sort did, for Settings. */
  aiSortNote: string;
  journalOpen: boolean;
  setJournalOpen: (v: boolean) => void;
  /** Recently watched, newest first (one entry per reel). Kept on the phone only. */
  history: Watch[];
  watched: (id: number) => void;
  forgetWatched: (id: number) => void;
  clearHistory: () => void;
  historyOpen: boolean;
  setHistoryOpen: (v: boolean) => void;
};

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside provider');
  return s;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [dbOpen, setDbOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [tab, setTabState] = useState<Tab>('home');
  const [detailId, setDetailId] = useState<number | null>(null);
  const [detailQueue, setDetailQueue] = useState<number[] | null>(null);
  const [topicOpen, setTopicOpen] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SaveSheet | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [searchQ, setSearchQ] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');
  const [seen, setSeen] = useState<Set<number>>(new Set());
  const [discoverTopic, setDiscoverTopic] = useState<string | null>(null);
  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [igSignedIn, setIgSignedInState] = useState(false);
  const [igLoginOpen, setIgLoginOpen] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [claudeModel, setClaudeModelState] = useState(DEFAULT_MODEL);
  const [aiSort, setAiSortState] = useState(false);
  const [aiSortNote, setAiSortNote] = useState('');
  const aiTried = useRef<Set<number>>(new Set());
  const aiBusy = useRef(false);
  const aiFailedAt = useRef(0);
  const [journalOpen, setJournalOpen] = useState(false);
  const [history, setHistory] = useState<Watch[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [factIds, setFactIds] = useState<number[] | null>(null);
  const factFor = useRef(-1);
  const histSave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenSave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const reload = useCallback(async () => {
    const it = await db.loadItems();
    setItems(it);
    return it;
  }, []);

  /** Gives every reel you haven't sorted yourself a topic (topics.ts). Only changed reels are written. */
  const retopic = useCallback(
    async (all: Item[]) => {
      const changes = assignTopics(all);
      if (!changes.length) return all;
      await db.setTopicsMany(changes);
      return reload();
    },
    [reload],
  );

  useEffect(() => {
    (async () => {
      await db.initDb();
      setDbOpen(true);
      let it = await reload();
      setThemeModeState(await db.kvGet<ThemeMode>('theme', 'system'));
      setSeen(new Set(await db.kvGet<number[]>('seen', [])));
      setIgSignedInState(await db.kvGet<boolean>('ig-signed-in', false));
      setNotes(await db.loadNotes());
      // First run with history: start it from the reels you've already opened.
      let h = await db.kvGet<Watch[] | null>('history', null);
      if (!h) h = it.filter((i) => i.lastOpened).sort((a, b) => (b.lastOpened ?? 0) - (a.lastOpened ?? 0)).slice(0, HISTORY_MAX).map((i) => ({ id: i.id, at: i.lastOpened ?? 0 }));
      setHistory(h);
      setClaudeModelState(await db.kvGet<string>('claude-model', DEFAULT_MODEL));
      aiTried.current = new Set(await db.kvGet<number[]>('ai-sort-tried', []));
      setAiSortNote(await db.kvGet<string>('ai-sort-note', ''));
      setAiSortState(await db.kvGet<boolean>('ai-sort', false));
      const fp = await db.kvGet<{ n: number; ids: number[] } | null>('fact-pool', null);
      if (fp) {
        factFor.current = fp.n;
        setFactIds(fp.ids);
      }
      const version = await db.kvGet<number>('topic-rules', 0);
      if (version !== TOPIC_RULES_VERSION || it.some((i) => !i.cats.length)) {
        it = await retopic(it);
        await db.kvSet('topic-rules', TOPIC_RULES_VERSION);
      }
      setReady(true);
      // Reels saved as short "/share/<id>" links (offline, or by an older build): resolve them now.
      const stuck = it.filter((i) => i.kind === 'link' && isShareLink(i.url));
      let fixed = 0;
      for (const s of stuck) {
        const p = await resolveShareLink(s.url);
        console.log(`RECOLLECT_RESOLVE #${s.id} ${s.url} -> ${p ? p.url : 'failed'}`);
        if (p) (await db.resolveLinkItem(s.id, p), fixed++);
      }
      if (fixed) await reload();
    })().catch((e) => console.error('init failed', e));
  }, [reload, retopic]);

  const showToast = useCallback((msg: string) => setToast({ msg, at: Date.now() }), []);

  const playReels = useCallback((ids: number[], startId: number, title: string) => {
    setPlaylist({ ids, start: Math.max(0, ids.indexOf(startId)), title, at: Date.now() });
    setDiscoverTopic('list');
    setTabState('discover');
    setTopicOpen(null);
  }, []);

  const setTab = useCallback((t: Tab) => {
    setTabState(t);
    if (t !== 'topics') setTopicOpen(null);
  }, []);

  // Saving is written to the phone first, in a few milliseconds, with nothing else in the way
  // (no network, no reloading the whole library), so leaving right after sharing never loses it.
  // Caption, cover and topic are filled in afterwards, now or the next time the app is open.
  const save = useCallback(
    async (p: ParsedShare, source: string) => {
      const existing = await db.findByKey(p.key);
      if (existing) {
        const at = Date.now();
        await db.markAdded(existing.id, at);
        setItems((prev) => prev.map((i) => (i.id === existing.id ? { ...i, addedAt: at } : i)));
        return { item: { ...existing, addedAt: at }, existed: true };
      }
      const inserted = await db.insertItem({ ...p, source });
      await db.setTopicsMany([{ id: inserted.id, cats: ['other'], filedBy: '' }]);
      const item = { ...inserted, cats: ['other'] };
      setItems((prev) => (prev.some((i) => i.id === item.id) ? prev : [item, ...prev]));
      reload().catch(() => {});
      // Instagram's short "/share/<id>" links: find the real reel now that it's safely saved.
      if (p.kind === 'link' && isShareLink(p.url)) {
        (async () => {
          const r = await resolveShareLink(p.url);
          if (!r) return; // offline: tried again at the next start
          if ((await db.resolveLinkItem(item.id, r)) === 'merged') {
            const ex = await db.findByKey(r.key);
            if (ex) setSheet((sh) => (sh && sh.itemId === item.id ? { ...sh, itemId: ex.id, existed: true } : sh));
          }
          await reload();
        })().catch(() => {});
      }
      return { item, existed: false };
    },
    [reload],
  );

  const update = useCallback(async (id: number, patch: ItemPatch) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
    await db.updateItem(id, patch);
  }, []);

  const setTopics = useCallback((id: number, cats: string[]) => update(id, { cats: cats.length ? cats : ['other'], filedBy: 'you' }), [update]);

  const detailRef = useRef<{ id: number | null; queue: number[] | null }>({ id: null, queue: null });
  detailRef.current = { id: detailId, queue: detailQueue };
  const remove = useCallback(async (id: number, opts?: { stay?: boolean }) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    const { id: open, queue } = detailRef.current;
    if (queue?.includes(id)) setDetailQueue(queue.filter((x) => x !== id));
    if (!opts?.stay) setDetailId(null);
    else if (open === id) {
      // The reel page under full screen was this one: move it to its neighbour, so full screen stays open.
      const i = queue?.indexOf(id) ?? -1;
      const next = i >= 0 ? (queue![i + 1] ?? queue![i - 1]) : undefined;
      setDetailId(next ?? null);
    }
    await db.deleteItem(id);
  }, []);

  const keepHistory = useCallback((next: Watch[]) => {
    if (histSave.current) clearTimeout(histSave.current);
    histSave.current = setTimeout(() => db.kvSet('history', next).catch(() => {}), 1200);
    return next;
  }, []);
  const watched = useCallback((id: number) => {
    setHistory((prev) => keepHistory([{ id, at: Date.now() }, ...prev.filter((w) => w.id !== id)].slice(0, HISTORY_MAX)));
  }, [keepHistory]);
  const forgetWatched = useCallback((id: number) => setHistory((prev) => keepHistory(prev.filter((w) => w.id !== id))), [keepHistory]);
  const clearHistory = useCallback(() => setHistory(keepHistory([])), [keepHistory]);

  const openDetail = useCallback((id: number, queue?: number[]) => {
    setDetailId(id);
    setDetailQueue(queue ?? null);
    watched(id);
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, opened: i.opened + 1, lastOpened: Date.now() } : i)));
    db.markOpened(id).catch(() => {});
  }, [watched]);

  const importSaves = useCallback(
    async (entries: ImportEntry[]) => {
      const stats = await db.importEntries(entries);
      await retopic(await reload());
      return stats;
    },
    [reload, retopic],
  );

  const setThemeMode = useCallback((m: ThemeMode) => {
    setThemeModeState(m);
    db.kvSet('theme', m).catch(() => {});
  }, []);

  const setIgSignedIn = useCallback((v: boolean) => {
    setIgSignedInState(v);
    db.kvSet('ig-signed-in', v).catch(() => {});
  }, []);

  // Notes are also copied into the reel's note field, so search finds them.
  const syncNoteField = useCallback(
    (key: string, all: Note[]) => {
      const it = itemsRef.current.find((i) => i.key === key);
      if (!it) return;
      const text = all
        .filter((n) => n.itemKey === key)
        .map((n) => n.body)
        .join('\n');
      if (text !== it.note) update(it.id, { note: text }).catch(() => {});
    },
    [update],
  );

  const addNote = useCallback(
    async (it: Item, body: string, source: 'me' | 'claude') => {
      const n = await db.addNote({ itemKey: it.key, title: it.title || it.caption.slice(0, 80), creator: it.creator, topic: it.cats[0] ?? 'other', url: it.url, body: body.trim(), source, at: Date.now() });
      setNotes((prev) => {
        const next = [n, ...prev];
        syncNoteField(it.key, next);
        return next;
      });
    },
    [syncNoteField],
  );

  const removeNote = useCallback(
    async (id: number) => {
      await db.deleteNote(id);
      setNotes((prev) => {
        const gone = prev.find((n) => n.id === id);
        const next = prev.filter((n) => n.id !== id);
        if (gone) syncNoteField(gone.itemKey, next);
        return next;
      });
    },
    [syncNoteField],
  );

  const setLearn = useCallback(
    (id: number, learn: number) => {
      update(id, { learn, learnAt: Date.now() }).catch(() => {});
    },
    [update],
  );

  const setAiSort = useCallback((on: boolean) => {
    setAiSortState(on);
    aiFailedAt.current = 0;
    db.kvSet('ai-sort', on).catch(() => {});
  }, []);

  // AI sort: a few seconds after the library settles, ask Haiku about reels still in Everything else
  // that it hasn't seen. Each reel is asked about once; failures wait 10 minutes.
  // Changes when a reel becomes worth asking about (a new share, or its caption arriving).
  const aiTodo = useMemo(() => (ready && aiSort ? sortCandidates(items, aiTried.current).length : 0), [ready, aiSort, items]);
  useEffect(() => {
    if (!aiTodo) return;
    const t = setTimeout(async () => {
      if (aiBusy.current || Date.now() - aiFailedAt.current < 600_000) return;
      const todo = sortCandidates(itemsRef.current, aiTried.current);
      if (!todo.length || !(await getApiKey())) return;
      aiBusy.current = true;
      try {
        const r = await sortLeftovers(todo, (done, total) => total > 50 && setAiSortNote(`Sorting with Claude… ${done} of ${total}`));
        // Keep only reels you haven't sorted yourself in the meantime.
        const now = new Map(itemsRef.current.map((i) => [i.id, i]));
        const changes = r.changes.filter((c) => now.get(c.id)?.filedBy !== 'you' && now.get(c.id)?.cats[0] === 'other');
        if (changes.length) {
          await db.setTopicsMany(changes);
          const byChange = new Map(changes.map((c) => [c.id, c]));
          setItems((prev) => prev.map((i) => (byChange.has(i.id) ? { ...i, ...byChange.get(i.id)! } : i)));
        }
        for (const id of r.tried) aiTried.current.add(id);
        await db.kvSet('ai-sort-tried', [...aiTried.current]);
        const prevTotal = await db.kvGet<{ sorted: number; usd: number }>('ai-sort-total', { sorted: 0, usd: 0 });
        const total = { sorted: prevTotal.sorted + changes.length, usd: prevTotal.usd + r.usd };
        await db.kvSet('ai-sort-total', total);
        const note = `Claude has sorted ${total.sorted} reel${total.sorted === 1 ? '' : 's'} so far · ≈ ₹${(total.usd * 88).toFixed(2)} in total`;
        setAiSortNote(note);
        await db.kvSet('ai-sort-note', note);
        if (changes.length) showToast(`Claude sorted ${changes.length} reel${changes.length === 1 ? '' : 's'} ✓`);
      } catch (e) {
        aiFailedAt.current = Date.now();
        setAiSortNote(e instanceof Error ? e.message : String(e));
      } finally {
        aiBusy.current = false;
      }
    }, 4000);
    return () => clearTimeout(t);
  }, [aiTodo, showToast]);

  const setClaudeModel = useCallback((m: string) => {
    setClaudeModelState(m);
    db.kvSet('claude-model', m).catch(() => {});
  }, []);

  const markSeen = useCallback((id: number) => {
    setSeen((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      if (seenSave.current) clearTimeout(seenSave.current);
      seenSave.current = setTimeout(() => db.kvSet('seen', [...next]).catch(() => {}), 1500);
      return next;
    });
  }, []);

  const explored = useCallback((it: Item) => it.opened > 0 || seen.has(it.id), [seen]);

  // Picking "Did you know?" reads every caption, which takes seconds on a big library and a slow
  // phone. So it never runs during start-up: Home shows the saved pick, and a fresh one is made in
  // the background a moment later, only when the number of reels has changed.
  useEffect(() => {
    if (!ready || factFor.current === items.length) return;
    let gone = false;
    const t = setTimeout(async () => {
      const n = itemsRef.current.length;
      const ids = await factPoolIds(itemsRef.current, 60);
      if (gone) return;
      factFor.current = n;
      setFactIds(ids);
      db.kvSet('fact-pool', { n, ids }).catch(() => {});
    }, 1500);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [ready, items.length]);

  // Lookups by id happen on every render of every list: keep an index instead of scanning.
  const indexRef = useRef<{ src: Item[]; map: Map<number, Item> }>({ src: [], map: new Map() });
  const byId = useCallback((id: number) => {
    const cur = itemsRef.current;
    if (indexRef.current.src !== cur) indexRef.current = { src: cur, map: new Map(cur.map((i) => [i.id, i])) };
    return indexRef.current.map.get(id);
  }, []);

  const toggleFav = useCallback(
    (id: number) => {
      const it = itemsRef.current.find((i) => i.id === id);
      const on = !it?.fav;
      update(id, { fav: on ? Date.now() : 0 }).catch(() => {});
      return on;
    },
    [update],
  );

  const value = useMemo<Store>(
    () => ({
      ready,
      dbOpen,
      items,
      byId,
      tab,
      setTab,
      detailId,
      openDetail,
      detailQueue,
      closeDetail: () => setDetailId(null),
      topicOpen,
      openTopic: setTopicOpen,
      sheet,
      setSheet,
      toast,
      showToast,
      save,
      update,
      setTopics,
      remove,
      toggleFav,
      searchQ,
      setSearchQ,
      importSaves,
      importOpen,
      setImportOpen,
      themeMode,
      setThemeMode,
      seen,
      markSeen,
      explored,
      discoverTopic,
      setDiscoverTopic,
      playlist,
      playReels,
      addOpen,
      setAddOpen,
      igSignedIn,
      setIgSignedIn,
      igLoginOpen,
      setIgLoginOpen,
      notes,
      addNote,
      removeNote,
      setLearn,
      claudeModel,
      setClaudeModel,
      aiSort,
      setAiSort,
      aiSortNote,
      journalOpen,
      setJournalOpen,
      history,
      watched,
      forgetWatched,
      clearHistory,
      historyOpen,
      setHistoryOpen,
      factIds,
    }),
    // byId reads a ref; items in deps keeps consumers fresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, dbOpen, items, tab, setTab, detailId, openDetail, detailQueue, topicOpen, sheet, toast, showToast, save, update, setTopics, remove, toggleFav, searchQ, importSaves, importOpen, themeMode, setThemeMode, seen, markSeen, explored, discoverTopic, playlist, playReels, addOpen, igSignedIn, setIgSignedIn, igLoginOpen, notes, addNote, removeNote, setLearn, claudeModel, setClaudeModel, aiSort, setAiSort, aiSortNote, journalOpen, history, watched, forgetWatched, clearHistory, historyOpen, factIds],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
