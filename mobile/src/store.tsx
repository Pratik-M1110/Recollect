// App state: items + activity in memory, persisted through db.ts.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as Haptics from 'expo-haptics';
import * as db from './db';
import type { ImportEntry, ImportStats, Item, ItemPatch } from './db';
import type { Cat } from './theme';
import type { ParsedShare } from './instagram';
import { catName, DRAWS_PER_DAY, guessFor, isAutoFiled, pickDraw, streakInfo, type DrawState, type StreakInfo } from './logic';

export type Tab = 'today' | 'library' | 'search' | 'sort' | 'you';

export type SaveSheet = { itemId: number; existed: boolean; fromShare: boolean };

type Toast = { msg: string; icon: 'check' | 'flame' | 'clock' | 'ext'; at: number } | null;

type Store = {
  ready: boolean;
  items: Item[];
  byId: (id: number) => Item | undefined;
  streak: StreakInfo;
  draw: DrawState | null;
  tab: Tab;
  setTab: (t: Tab) => void;
  detailId: number | null;
  openDetail: (id: number) => void;
  closeDetail: () => void;
  sheet: SaveSheet | null;
  setSheet: (s: SaveSheet | null) => void;
  toast: Toast;
  showToast: (msg: string, icon?: NonNullable<Toast>['icon']) => void;
  save: (p: ParsedShare, source: string) => Promise<{ item: Item; existed: boolean }>;
  update: (id: number, patch: ItemPatch) => Promise<void>;
  remove: (id: number) => Promise<void>;
  revisit: (id: number) => Promise<void>;
  revealDraw: () => Promise<void>;
  advanceDraw: () => Promise<void>;
  searchQ: string;
  setSearchQ: (q: string) => void;
  cats: Cat[];
  catById: (id: string | undefined) => Cat | undefined;
  catLabel: (id: string | undefined) => string;
  addCategory: (name: string) => Promise<string>;
  renameCategory: (id: string, name: string) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  importSaves: (entries: ImportEntry[]) => Promise<ImportStats>;
  importOpen: boolean;
  setImportOpen: (v: boolean) => void;
};

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside provider');
  return s;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [activity, setActivity] = useState<Record<string, number>>({});
  const [draw, setDraw] = useState<DrawState | null>(null);
  const [tab, setTab] = useState<Tab>('today');
  const [detailId, setDetailId] = useState<number | null>(null);
  const [sheet, setSheet] = useState<SaveSheet | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [searchQ, setSearchQ] = useState('');
  const [cats, setCats] = useState<Cat[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const reload = useCallback(async () => {
    const [it, act, cs] = await Promise.all([db.loadItems(), db.loadActivity(), db.loadCategories()]);
    setItems(it);
    setActivity(act);
    setCats(cs);
    return it;
  }, []);

  const ensureDraw = useCallback(async (all: Item[]) => {
    const day = db.dayKey();
    let d = await db.kvGet<DrawState | null>('draw', null);
    if (!d || d.day !== day) {
      d = { day, ids: pickDraw(all, day), used: 0, revealed: false };
      await db.kvSet('draw', d);
    }
    setDraw(d);
  }, []);

  useEffect(() => {
    (async () => {
      await db.initDb();
      let it = await reload();
      // Re-check auto-filed saves with the current rules; never touch your own or Instagram-folder filings.
      const cs = await db.loadCategories();
      let changed = false;
      for (const item of it) {
        if (!isAutoFiled(item.filedBy)) continue;
        const g = guessFor({ ...item, cats: [], filedBy: '' }, it, cs);
        if (g && (g.cat !== item.cats[0] || g.why !== item.filedBy)) {
          await db.updateItem(item.id, { cats: [g.cat], filedBy: g.why, sorted: true });
          changed = true;
        }
      }
      if (changed) it = await reload();
      await ensureDraw(it);
      setReady(true);
    })().catch((e) => console.error('init failed', e));
  }, [reload, ensureDraw]);

  const showToast = useCallback((msg: string, icon: NonNullable<Toast>['icon'] = 'check') => {
    setToast({ msg, icon, at: Date.now() });
  }, []);

  const save = useCallback(
    async (p: ParsedShare, source: string) => {
      const existing = await db.findByKey(p.key);
      if (existing) return { item: existing, existed: true };
      const item = await db.insertItem({ ...p, source });
      await reload();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return { item, existed: false };
    },
    [reload],
  );

  const update = useCallback(
    async (id: number, patch: ItemPatch) => {
      // optimistic
      setItems((cur) => cur.map((i) => (i.id === id ? { ...i, ...patch, creator: patch.creator !== undefined ? patch.creator.replace(/^@/, '') : i.creator } : i)));
      await db.updateItem(id, patch);
    },
    [],
  );

  const remove = useCallback(
    async (id: number) => {
      await db.deleteItem(id);
      setItems((cur) => cur.filter((i) => i.id !== id));
    },
    [],
  );

  const revisit = useCallback(
    async (id: number) => {
      const wasDoneToday = streakInfo(activity).doneToday;
      await db.markOpened(id);
      const act = await db.loadActivity();
      setActivity(act);
      setItems((cur) => cur.map((i) => (i.id === id ? { ...i, opened: i.opened + 1, lastOpened: Date.now() } : i)));
      if (!wasDoneToday) {
        const st = streakInfo(act);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showToast(st.current > 1 ? `Day ${st.current}. Streak safe until midnight.` : 'Day 1. Your streak starts now.', 'flame');
      }
    },
    [activity, showToast],
  );

  const revealDraw = useCallback(async () => {
    if (!draw) return;
    const d = { ...draw, revealed: true };
    setDraw(d);
    await db.kvSet('draw', d);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }, [draw]);

  const advanceDraw = useCallback(async () => {
    if (!draw) return;
    const d = { ...draw, used: Math.min(DRAWS_PER_DAY, draw.used + 1), revealed: false };
    setDraw(d);
    await db.kvSet('draw', d);
  }, [draw]);

  const addCategory = useCallback(async (name: string) => {
    const id = await db.ensureCategory(name);
    setCats(await db.loadCategories());
    return id;
  }, []);

  const renameCategory = useCallback(async (id: string, name: string) => {
    await db.renameCategory(id, name);
    setCats(await db.loadCategories());
  }, []);

  const deleteCategory = useCallback(
    async (id: string) => {
      await db.deleteCategory(id);
      await reload();
    },
    [reload],
  );

  const importSaves = useCallback(
    async (entries: ImportEntry[]) => {
      const stats = await db.importEntries(entries);
      const it = await reload();
      // New draw so imported forgotten reels show up today.
      const day = db.dayKey();
      const d = { day, ids: pickDraw(it, day), used: 0, revealed: false };
      await db.kvSet('draw', d);
      setDraw(d);
      return stats;
    },
    [reload],
  );

  const openDetail = useCallback(
    (id: number) => {
      setDetailId(id);
      revisit(id).catch(() => {});
    },
    [revisit],
  );

  const value = useMemo<Store>(
    () => ({
      ready,
      items,
      byId: (id) => items.find((i) => i.id === id),
      streak: streakInfo(activity),
      draw,
      tab,
      setTab: (t) => {
        setDetailId(null);
        setTab(t);
      },
      detailId,
      openDetail,
      closeDetail: () => setDetailId(null),
      sheet,
      setSheet,
      toast,
      showToast,
      save,
      update,
      remove,
      revisit,
      revealDraw,
      advanceDraw,
      searchQ,
      setSearchQ,
      cats,
      catById: (id) => cats.find((c) => c.id === id),
      catLabel: (id) => catName(cats, id),
      addCategory,
      renameCategory,
      deleteCategory,
      importSaves,
      importOpen,
      setImportOpen,
    }),
    [ready, items, activity, draw, tab, detailId, openDetail, sheet, toast, showToast, save, update, remove, revisit, revealDraw, advanceDraw, searchQ, cats, addCategory, renameCategory, deleteCategory, importSaves, importOpen],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
