// Pure helpers: titles, dates, streaks, daily draw, memory search, creator learning.
import type { Cat } from './theme';
import { dayKey, type Item } from './db';

export const no4 = (n: number) => String(n).padStart(4, '0');

const clip = (s: string, n = 70) => (s.length > n ? s.slice(0, n - 3).trimEnd() + '…' : s);

/** First meaningful line of a caption, without hashtags/mentions-only lines. */
export function captionLine(caption: string): string {
  for (const raw of caption.split('\n')) {
    const line = raw.replace(/#[^\s#]+/g, '').replace(/\s+/g, ' ').trim();
    if (line.replace(/[\s\W_]/g, '').length >= 4) return line;
  }
  return '';
}

export function displayTitle(it: Item, cats: Cat[] = []): string {
  if (it.title.trim()) return it.title.trim();
  const fromCaption = captionLine(it.caption);
  if (fromCaption) return clip(fromCaption);
  const firstNote = it.note.trim().split('\n')[0];
  if (firstNote) return clip(firstNote, 60);
  const cat = it.cats[0] && cats.length ? catName(cats, it.cats[0]) + ' ' : '';
  const kind = it.kind === 'post' ? 'post' : it.kind === 'link' ? 'link' : 'reel';
  return `${cat}${cat ? kind : kind[0].toUpperCase() + kind.slice(1)}${it.creator ? ' by @' + it.creator : ''}`;
}

export function hashtags(caption: string): string[] {
  return [...new Set((caption.match(/#[^\s#.,!?]+/g) ?? []).map((h) => h.slice(1).toLowerCase()))];
}

export function daysAgo(ms: number, now = Date.now()): number {
  const a = new Date(ms);
  const b = new Date(now);
  a.setHours(0, 0, 0, 0);
  b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function agoTxt(ms: number): string {
  const d = daysAgo(ms);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 7) return `${d} days ago`;
  if (d < 45) return `${Math.round(d / 7)} week${Math.round(d / 7) > 1 ? 's' : ''} ago`;
  if (d < 350) return `${Math.round(d / 30)} months ago`;
  const y = Math.round(d / 365);
  return y <= 1 ? 'a year ago' : `${y} years ago`;
}

/* ---------- streak ---------- */

export type StreakInfo = {
  current: number;
  best: number;
  doneToday: boolean;
  week: number[]; // revisits Mon..Sun of this week
  todayIdx: number; // 0 = Monday
};

export function streakInfo(activity: Record<string, number>): StreakInfo {
  const today = new Date();
  const doneToday = (activity[dayKey(today)] ?? 0) > 0;

  // current: consecutive days ending today (or yesterday if today not yet done)
  let current = 0;
  const cursor = new Date(today);
  if (!doneToday) cursor.setDate(cursor.getDate() - 1);
  while ((activity[dayKey(cursor)] ?? 0) > 0) {
    current++;
    cursor.setDate(cursor.getDate() - 1);
  }

  // best run ever
  const days = Object.keys(activity)
    .filter((k) => activity[k] > 0)
    .sort();
  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const k of days) {
    const [y, m, d] = k.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    run = prev && Math.round((dt.getTime() - prev.getTime()) / 86400000) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = dt;
  }

  const todayIdx = (today.getDay() + 6) % 7;
  const monday = new Date(today);
  monday.setDate(today.getDate() - todayIdx);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return activity[dayKey(d)] ?? 0;
  });

  return { current, best: Math.max(best, current), doneToday, week, todayIdx };
}

/* ---------- daily draw: three sealed, never-opened reels a day ---------- */

export const DRAWS_PER_DAY = 3;

export type DrawState = { day: string; ids: number[]; used: number; revealed: boolean };

function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Prefer reels never opened and saved a while ago; stable for the whole day. */
export function pickDraw(items: Item[], day: string): number[] {
  const pool = items.filter((i) => i.opened === 0 && !i.done && daysAgo(i.savedAt) >= 1);
  const fallback = items.filter((i) => !i.done && daysAgo(i.savedAt) >= 1);
  const src = pool.length >= DRAWS_PER_DAY ? pool : pool.concat(fallback.filter((f) => !pool.includes(f)));
  const rnd = seeded(day);
  // weight older saves higher
  return src
    .map((i) => ({ i, w: rnd() * (1 + Math.min(daysAgo(i.savedAt), 365) / 30) }))
    .sort((a, b) => b.w - a.w)
    .slice(0, DRAWS_PER_DAY)
    .map((x) => x.i.id);
}

/* ---------- auto-filing: creator learning, then caption words ---------- */

// Word buckets for common topics. A category uses a bucket when its name
// sounds like that topic ("Gym", "Workouts" → fitness words), so your own
// Instagram folder names get sensible keywords for free.
const BUCKETS: { names: string[]; words: string[] }[] = [
  { names: ['fitness', 'fit', 'gym', 'workout', 'workouts', 'exercise', 'health', 'yoga', 'training', 'abs'], words: ['workout', 'gym', 'fitness', 'abs', 'core', 'exercise', 'stretch', 'yoga', 'mobility', 'protein', 'muscle', 'cardio', 'squat', 'pushup', 'weightloss', 'fatloss', 'running', 'calisthenics', 'reps', 'sets'] },
  { names: ['food', 'foods', 'recipe', 'recipes', 'cooking', 'cook', 'eat', 'eats', 'cafe', 'cafes', 'restaurants', 'snacks', 'drinks', 'baking'], words: ['recipe', 'food', 'cook', 'cooking', 'breakfast', 'lunch', 'dinner', 'cafe', 'restaurant', 'biryani', 'chai', 'coffee', 'dessert', 'streetfood', 'foodie', 'snack', 'paneer', 'masala', 'eat', 'bake', 'baking'] },
  { names: ['coding', 'code', 'tech', 'programming', 'dev', 'developer', 'ai', 'software', 'cs', 'engineering'], words: ['code', 'coding', 'programming', 'developer', 'react', 'javascript', 'python', 'java', 'spring', 'ai', 'tech', 'software', 'frontend', 'backend', 'dsa', 'leetcode', 'sql', 'api', 'chatgpt', 'llm'] },
  { names: ['places', 'place', 'travel', 'trips', 'trip', 'trek', 'treks', 'visit', 'destinations', 'explore'], words: ['travel', 'trip', 'trek', 'hike', 'beach', 'mountain', 'waterfall', 'places', 'visit', 'explore', 'goa', 'manali', 'ladakh', 'himachal', 'kerala', 'resort', 'hotel', 'wanderlust', 'roadtrip'] },
  { names: ['money', 'finance', 'invest', 'investing', 'stocks', 'career', 'jobs', 'business', 'wealth'], words: ['money', 'finance', 'invest', 'investing', 'sip', 'stock', 'stocks', 'mutualfund', 'tax', 'savings', 'budget', 'crypto', 'trading', 'credit', 'loan', 'salary', 'wealth', 'personalfinance', 'job', 'jobs', 'career', 'remote', 'freelance', 'freelancing', 'workfromhome', 'wfh', 'income', 'earn', 'earning', 'interview', 'resume', 'hiring', 'sidehustle', 'business'] },
  { names: ['ideas', 'idea', 'inspiration', 'productivity', 'learn', 'learning', 'motivation', 'tips', 'diy'], words: ['idea', 'ideas', 'design', 'productivity', 'startup', 'tips', 'hack', 'diy', 'learn', 'book', 'books', 'motivation', 'mindset', 'habit', 'habits', 'life', 'lesson', 'skills', 'growth'] },
  { names: ['fashion', 'style', 'outfits', 'outfit', 'clothes', 'beauty', 'makeup', 'skincare', 'hair'], words: ['outfit', 'outfits', 'fashion', 'style', 'ootd', 'makeup', 'skincare', 'hair', 'hairstyle', 'beauty', 'grwm', 'skin'] },
  { names: ['music', 'songs', 'song', 'guitar', 'piano', 'dance'], words: ['music', 'song', 'songs', 'guitar', 'piano', 'cover', 'singing', 'dance', 'choreography', 'beat'] },
  { names: ['home', 'decor', 'interior', 'interiors', 'room', 'house', 'plants'], words: ['home', 'decor', 'interior', 'room', 'bedroom', 'kitchen', 'apartment', 'plants', 'organization', 'makeover'] },
  { names: ['funny', 'memes', 'meme', 'comedy', 'fun', 'lol'], words: ['funny', 'meme', 'memes', 'comedy', 'lol', 'relatable', 'joke'] },
];

const HASHTAG_NOISE = new Set(['reels', 'reel', 'instagram', 'instagood', 'viral', 'trending', 'explore', 'explorepage', 'fyp', 'foryou', 'love', 'india', 'reelsinstagram', 'instadaily']);

export type Guess = { cat: string; why: string; strong: boolean };

/** Keywords for each category: bucket words + words of its name + hashtags you keep filing there. */
let wordsCache: { cats: Cat[]; items: Item[]; out: Map<string, Set<string>> } | null = null;

function categoryWords(cats: Cat[], items: Item[]): Map<string, Set<string>> {
  if (wordsCache && wordsCache.cats === cats && wordsCache.items === items) return wordsCache.out;
  const out = new Map<string, Set<string>>();
  wordsCache = { cats, items, out };
  const tagCount = new Map<string, Map<string, number>>();
  for (const it of items) {
    if (!it.sorted || !it.cats.length || !it.caption) continue;
    for (const h of hashtags(it.caption)) {
      if (HASHTAG_NOISE.has(h)) continue;
      for (const c of it.cats) {
        const m = tagCount.get(c) ?? new Map<string, number>();
        m.set(h, (m.get(h) ?? 0) + 1);
        tagCount.set(c, m);
      }
    }
  }
  for (const c of cats) {
    const nameToks = toks(c.name).filter((w) => w.length >= 3);
    const words = new Set<string>(nameToks);
    for (const b of BUCKETS) if (nameToks.some((n) => b.names.includes(n))) b.words.forEach((w) => words.add(w));
    for (const [h, n] of tagCount.get(c.id) ?? []) if (n >= 2) words.add(h);
    out.set(c.id, words);
  }
  return out;
}

/**
 * Best guess, cheapest signal first:
 * 1. creator learning: "@x's saves are mostly Gym" (strong once seen twice)
 * 2. words and hashtags in the caption
 */
export function guessFor(item: Item, items: Item[], cats: Cat[]): Guess | null {
  return creatorGuess(item, items, cats) ?? captionGuess(item, items, cats);
}

function captionGuess(item: Item, items: Item[], cats: Cat[]): Guess | null {
  if (!item.caption || !cats.length) return null;
  const words = new Set([...toks(item.caption), ...hashtags(item.caption)]);
  const kw = categoryWords(cats, items);
  const size = (id: string) => items.filter((i) => i.cats.includes(id)).length;
  let best: { cat: string; hits: string[] } | null = null;
  for (const c of cats) {
    const hits = [...(kw.get(c.id) ?? [])].filter((w) => words.has(w));
    if (!hits.length) continue;
    if (!best || hits.length > best.hits.length || (hits.length === best.hits.length && size(c.id) > size(best.cat))) best = { cat: c.id, hits };
  }
  if (!best) return null;
  return { cat: best.cat, why: `Caption mentions ${best.hits.slice(0, 3).join(', ')}`, strong: false };
}

function creatorGuess(item: Item, items: Item[], cats: Cat[]): Guess | null {
  if (!item.creator) return null;
  const valid = new Set(cats.map((c) => c.id));
  const counts: Record<string, number> = {};
  let total = 0;
  for (const o of items) {
    if (o.id === item.id || !o.sorted || o.creator.toLowerCase() !== item.creator.toLowerCase()) continue;
    for (const c of o.cats) {
      if (!valid.has(c)) continue;
      counts[c] = (counts[c] ?? 0) + 1;
      total++;
    }
  }
  if (!total) return null;
  const [cat, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return { cat, why: `${n} of @${item.creator}'s saves are in ${catName(cats, cat)}`, strong: n >= 2 };
}

export function catName(cats: Cat[], id: string | undefined): string {
  if (!id) return 'Unsorted';
  return cats.find((c) => c.id === id)?.name ?? 'Unsorted';
}

/** filedBy values: 'you' · 'folder:<Instagram folder names>' · an auto reason. */
export function isAutoFiled(filedBy: string): boolean {
  return !!filedBy && filedBy !== 'you' && !filedBy.startsWith('folder:');
}

export function learnedCreators(items: Item[]): number {

  const s = new Set(items.filter((i) => i.sorted && i.creator && i.cats.length).map((i) => i.creator.toLowerCase()));
  return s.size;
}

/* ---------- memory search ---------- */

const STOP = new Set(
  'that the a an of in on for and to i remember something reel reels video post about with some was were saw my one this it is at by from'.split(
    ' ',
  ),
);
const SYN: Record<string, string[]> = {
  cafe: ['coffee', 'cafes'],
  cafes: ['cafe', 'coffee'],
  coffee: ['cafe'],
  workout: ['exercise', 'gym', 'fitness'],
  gym: ['workout', 'fitness'],
  exercise: ['workout'],
  recipe: ['food', 'cook'],
  cook: ['recipe', 'food'],
  invest: ['money', 'sip', 'fund'],
  investing: ['money', 'sip', 'fund'],
  trek: ['hike', 'places'],
  hike: ['trek'],
  travel: ['places', 'trip'],
  trip: ['travel', 'places'],
  code: ['coding', 'programming'],
  programming: ['coding'],
};

export const toks = (q: string) =>
  q
    .toLowerCase()
    .split(/[^a-z0-9@]+/)
    .map((w) => w.replace(/^@/, ''))
    .filter((w) => w && !STOP.has(w));

type DateFilter = { label: string; from: number; to: number } | null;

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

function parseDate(q: string): { filter: DateFilter; rest: string } {
  const s = q.toLowerCase();
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const now = new Date();
  const day = 86400000;
  const rules: [RegExp, () => DateFilter][] = [
    [/\btoday\b/, () => ({ label: 'today', from: startOf(now), to: Infinity })],
    [/\byesterday\b/, () => ({ label: 'yesterday', from: startOf(now) - day, to: startOf(now) })],
    [/\b(this|past|last) week\b/, () => ({ label: 'in the last week', from: startOf(now) - 7 * day, to: Infinity })],
    [/\b(this|past|last) month\b/, () => ({ label: 'in the last month', from: startOf(now) - 31 * day, to: Infinity })],
    [/\b(this|past|last) year\b/, () => ({ label: 'in the last year', from: startOf(now) - 366 * day, to: Infinity })],
  ];
  for (const [re, f] of rules) if (re.test(s)) return { filter: f(), rest: s.replace(re, ' ') };
  const mi = MONTHS.findIndex((m) => new RegExp(`\\b${m}\\b|\\b${m.slice(0, 3)}\\b`).test(s));
  if (mi >= 0) {
    let y = now.getFullYear();
    if (mi > now.getMonth()) y--;
    const from = new Date(y, mi, 1).getTime();
    const to = new Date(y, mi + 1, 1).getTime();
    return {
      filter: { label: `in ${MONTHS[mi][0].toUpperCase() + MONTHS[mi].slice(1)}`, from, to },
      rest: s.replace(new RegExp(`\\b${MONTHS[mi]}\\b|\\b${MONTHS[mi].slice(0, 3)}\\b`), ' '),
    };
  }
  return { filter: null, rest: s };
}

export type Hit = { item: Item; score: number; words: string[]; fields: string[] };
export type SearchResult = { hits: Hit[]; dateLabel: string | null };

export function search(items: Item[], q: string, cats: Cat[] = []): SearchResult {
  const { filter, rest } = parseDate(q);
  const qt = toks(rest);
  const pool = filter ? items.filter((i) => i.savedAt >= filter.from && i.savedAt < filter.to) : items;
  if (!qt.length) {
    return {
      hits: filter ? pool.map((item) => ({ item, score: 1, words: [], fields: ['date'] })) : [],
      dateLabel: filter?.label ?? null,
    };
  }
  const hits: Hit[] = [];
  for (const it of pool) {
    const fields: [string, string, number][] = [
      ['title', it.title, 3],
      ['note', it.note, 3],
      ['creator', it.creator, 3],
      ['caption', it.caption, 2],
      ['category', it.cats.map((c) => catName(cats, c)).join(' '), 2],
      ['type', it.kind, 1],
    ];
    let score = 0;
    const words = new Set<string>();
    const where = new Set<string>();
    for (const q1 of qt) {
      const alts: [string, number][] = [[q1, 1], ...(SYN[q1] ?? []).map((x) => [x, 0.5] as [string, number])];
      for (const [a, w] of alts) {
        for (const [name, text, fw] of fields) {
          for (const t of toks(text || '')) {
            if (t === a || (a.length >= 3 && t.startsWith(a))) {
              score += fw * w;
              words.add(t);
              where.add(name);
            }
          }
        }
      }
    }
    if (score > 0) hits.push({ item: it, score, words: [...words], fields: [...where] });
  }
  hits.sort((a, b) => b.score - a.score || b.item.savedAt - a.item.savedAt);
  return { hits, dateLabel: filter?.label ?? null };
}

export function catCounts(items: Item[]): Record<string, number> {
  const out: Record<string, number> = {};
  items.forEach((i) => i.cats.forEach((c) => (out[c] = (out[c] ?? 0) + 1)));
  return out;
}
