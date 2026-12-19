// Pure helpers: titles, dates, search by memory, related reels.
import type { Item } from './db';
import { TOPICS, topicById } from './topics';

const clip = (s: string, n = 80) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

/** First meaningful line of a caption, without hashtags/mentions-only lines. */
export function captionLine(caption: string): string {
  for (const raw of caption.split('\n')) {
    const line = raw.replace(/#[^\s#]+/g, '').replace(/\s+/g, ' ').trim();
    if (line.replace(/[\s\W_]/g, '').length >= 4) return line;
  }
  return '';
}

const EMOJI = /[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}]/gu;
const CTA = /\b(comment|dm|follow|link in (my )?bio|save (this|it)|share (this|it)|tag (a|your)|like (this|the post)|read the caption|before we start)\b/i;
const CTA_LEAD = /^.*?\b(?:comment|dm)\b\s*["“'‘]?[\w-]*["”'’]?\s*(?:(?:and|&|aur)\s*)?(?:(?:i['’]?ll|i will|we['’]?ll|to)\s*)?(?:(?:send|dm|get|receive)\s*)?(?:(?:you|u)\s*)?(?:the\s+)?(?:link\s+(?:to|for)\s+)?/i;
const LIGHT = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'for', 'in', 'on', 'with', 'is', 'are', 'by', 'at', 'from', 'your', 'my', 'this', 'that', 'pe', 'ka', 'ki', 'ke', 'se', 'aur', 'hai', 'me']);

/**
 * A short, calm headline for a card: the first real sentence of the caption without emojis,
 * hashtags, mentions or calls to action, cut to a few words. Falls back to the full title.
 */
export function headline(it: Item, words = 6): string {
  const picked: string[] = [];
  const pick = (text: string): string => {
    for (const raw of text.split(/\n|(?<=[.!?|•])\s+|\s[-–—:]\s/)) {
      const line = raw.replace(/#[^\s#]+/g, '').replace(/(^|\s)@[A-Za-z0-9._]+/g, '$1').replace(EMOJI, '').replace(/\s+/g, ' ').replace(/^[\s\W_]+|[\s,;:–—-]+$/g, '').trim();
      if (line.replace(/[\s\W_\d]/g, '').length < 6) continue;
      if (CTA.test(line)) {
        // "Comment GIT and I'll send you the free roadmap" → "The free roadmap"
        const rest = line.replace(CTA_LEAD, '').replace(/^[\s\W_]+/, '').trim();
        if (rest.split(' ').length >= 3 && !CTA.test(rest)) {
          picked.push(rest.charAt(0).toUpperCase() + rest.slice(1));
        }
        continue;
      }
      const w = line.split(' ');
      if (w.length <= words + 1) return line.replace(/[.!]$/, '');
      const cut = w.slice(0, words);
      while (cut.length > 3 && LIGHT.has(cut[cut.length - 1].toLowerCase())) cut.pop();
      return cut.join(' ').replace(/[,;:.]$/, '') + '…';
    }
    return '';
  };
  const shorten = (line: string) => {
    const w = line.split(' ');
    if (w.length <= words + 1) return line.replace(/[.!]$/, '');
    const cut = w.slice(0, words);
    while (cut.length > 3 && LIGHT.has(cut[cut.length - 1].toLowerCase())) cut.pop();
    return cut.join(' ').replace(/[,;:.]$/, '') + '…';
  };
  return pick(it.title.trim()) || pick(it.caption) || pick(it.note) || (picked[0] ? shorten(picked[0]) : '') || (it.caption.trim() && it.creator ? `Reel by @${it.creator}` : displayTitle(it));
}

export function displayTitle(it: Item): string {
  if (it.title.trim()) return it.title.trim();
  const fromCaption = captionLine(it.caption);
  if (fromCaption) return clip(fromCaption);
  const firstNote = it.note.trim().split('\n')[0];
  if (firstNote) return clip(firstNote, 60);
  const kind = it.kind === 'post' ? 'Post' : it.kind === 'link' ? 'Link' : 'Reel';
  return `${kind}${it.creator ? ' by @' + it.creator : ''}`;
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

/** Deterministic shuffle (same order for the same seed). */
export function shuffled<T>(arr: T[], seed: string): T[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const rnd = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* ---------- search by memory ---------- */

// Words that describe the wish, not the content: "I want to learn dsa" → "dsa".
const STOP = new Set(
  (
    'i im i\'m me my mine want wanna need to learn learning study studying show find give get see watch some any all every ' +
    'reel reels video videos post posts saved save that the a an of in on for and or with about related regarding ' +
    'how what which who where when why is are was were be it this those these there something anything stuff thing things ' +
    'remember remembered saw seen one from by at please can could you do does did good best useful'
  ).split(/\s+/),
);

const SYN: Record<string, string[]> = {
  dsa: ['leetcode', 'algorithm', 'algorithms', 'datastructures'],
  leetcode: ['dsa'],
  interview: ['interviews', 'interviewtips', 'interviewprep'],
  job: ['jobs', 'hiring'],
  jobs: ['job', 'hiring'],
  ai: ['chatgpt', 'claude', 'llm', 'gpt'],
  money: ['finance', 'invest', 'investing'],
  invest: ['investing', 'investment', 'sip', 'stocks'],
  investing: ['invest', 'investment', 'sip', 'stocks'],
  gym: ['workout', 'fitness', 'exercise'],
  workout: ['gym', 'fitness', 'exercise'],
  website: ['websites'],
  websites: ['website'],
  resume: ['cv', 'ats'],
  govt: ['government'],
  government: ['govt'],
  travel: ['trip', 'places'],
  food: ['recipe', 'cafe', 'restaurant'],
  react: ['reactjs'],
  system: ['systemdesign'],
};

export const toks = (q: string) =>
  q
    .toLowerCase()
    .split(/[^\p{L}\p{N}@+#]+/u)
    .map((w) => w.replace(/^[@#]/, ''))
    .filter((w) => w.length >= 2 && !STOP.has(w));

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
    [/\b(20[12]\d)\b/, () => {
      const y = Number(s.match(/\b(20[12]\d)\b/)![1]);
      return { label: `in ${y}`, from: new Date(y, 0, 1).getTime(), to: new Date(y + 1, 0, 1).getTime() };
    }],
  ];
  for (const [re, f] of rules) if (re.test(s)) return { filter: f(), rest: s.replace(re, ' ') };
  const mi = MONTHS.findIndex((m) => new RegExp(`\\b${m}\\b`).test(s));
  if (mi >= 0) {
    let y = now.getFullYear();
    if (mi > now.getMonth()) y--;
    return {
      filter: { label: `in ${MONTHS[mi][0].toUpperCase() + MONTHS[mi].slice(1)}`, from: new Date(y, mi, 1).getTime(), to: new Date(y, mi + 1, 1).getTime() },
      rest: s.replace(new RegExp(`\\b${MONTHS[mi]}\\b`), ' '),
    };
  }
  return { filter: null, rest: s };
}

/** Pre-tokenised text of each reel, built once per item object. */
type Doc = { title: Set<string>; caption: Set<string>; creator: string; folders: Set<string>; note: Set<string>; said: Set<string> };
const docCache = new WeakMap<Item, Doc>();
function docOf(it: Item): Doc {
  let d = docCache.get(it);
  if (!d) {
    d = {
      title: new Set(toks(it.title)),
      caption: new Set(toks(it.caption)),
      creator: it.creator.toLowerCase(),
      folders: new Set(toks(it.folders.join(' '))),
      note: new Set(toks(it.note)),
      said: new Set(toks(it.transcript)),
    };
    docCache.set(it, d);
  }
  return d;
}

/** Topics the query asks for: "learn dsa" → DSA, "money tips" → Money. */
export function topicsInQuery(q: string): string[] {
  const words = new Set(toks(q));
  const text = ' ' + q.toLowerCase() + ' ';
  const out: string[] = [];
  for (const t of TOPICS) {
    const nameWords = toks(t.name.replace('&', ' ')).filter((w) => w.length >= 3);
    const strong = t.words.filter((w) => w.length >= 3 && (w.includes(' ') ? text.includes(' ' + w + ' ') : words.has(w)));
    if (t.id === 'code' && strong.every((w) => ['code', 'coding', 'project', 'projects', 'college'].includes(w)) && !nameWords.some((w) => words.has(w))) continue;
    if (strong.length || nameWords.some((w) => words.has(w)) || words.has(t.id)) out.push(t.id);
  }
  return out;
}

export type Hit = { item: Item; score: number; words: string[]; why: string[] };
export type SearchResult = { hits: Hit[]; dateLabel: string | null; topics: string[] };

/**
 * Search the way you remember: words from the caption, the creator, a topic, your old folder
 * names, your notes, and dates ("last month", "2024"). Reels in a topic the query names
 * always come back, best matches first.
 */
export function search(items: Item[], q: string): SearchResult {
  const { filter, rest } = parseDate(q);
  const qt = toks(rest);
  const topics = topicsInQuery(rest);
  const pool = filter ? items.filter((i) => i.savedAt >= filter.from && i.savedAt < filter.to) : items;
  if (!qt.length) {
    return { hits: filter ? pool.map((item) => ({ item, score: 1, words: [], why: [filter.label] })) : [], dateLabel: filter?.label ?? null, topics };
  }
  // Rare words count more than common ones.
  const df = new Map<string, number>();
  const alts = qt.map((w) => [w, ...(SYN[w] ?? [])]);
  for (const it of pool) {
    const d = docOf(it);
    for (const group of alts) for (const a of group) if (d.caption.has(a) || d.title.has(a) || d.said.has(a)) df.set(a, (df.get(a) ?? 0) + 1);
  }
  const idf = (w: string) => Math.log(1 + pool.length / (1 + (df.get(w) ?? 0)));

  const hits: Hit[] = [];
  for (const it of pool) {
    const d = docOf(it);
    let score = 0;
    const words = new Set<string>();
    const why = new Set<string>();
    qt.forEach((w, i) => {
      let best = 0;
      for (const [k, a] of alts[i].entries()) {
        const wt = k === 0 ? 1 : 0.6;
        const pref = (set: Set<string>) => {
          if (set.has(a)) return true;
          if (a.length < 4) return false;
          for (const t of set) if (t.startsWith(a)) return true;
          return false;
        };
        let s = 0;
        if (pref(d.title)) (s += 3, why.add('title'));
        if (pref(d.note)) (s += 3, why.add('your note'));
        if (d.creator && (d.creator === a || (a.length >= 4 && d.creator.includes(a)))) (s += 4, why.add('creator'));
        if (pref(d.caption)) (s += 2, why.add('caption'));
        if (pref(d.said)) (s += 2, why.add('what was said'));
        if (pref(d.folders)) (s += 1.5, why.add('your old folder'));
        if (s) words.add(a);
        best = Math.max(best, s * wt * idf(a));
      }
      score += best;
    });
    const inTopic = topics.filter((t) => it.cats.includes(t));
    if (inTopic.length) {
      score += 6 + 2 * inTopic.length;
      why.add(`topic: ${topicById(inTopic[0]).name}`);
    }
    if (score > 0) hits.push({ item: it, score, words: [...words], why: [...why] });
  }
  hits.sort((a, b) => b.score - a.score || b.item.savedAt - a.item.savedAt);
  return { hits, dateLabel: filter?.label ?? null, topics };
}

/** Reels like this one: same topic, shared hashtags or creator. */
export function related(it: Item, items: Item[], n = 6): Item[] {
  const tags = new Set(hashtags(it.caption));
  return items
    .filter((x) => x.id !== it.id)
    .map((x) => {
      let s = 0;
      if (x.cats.some((c) => it.cats.includes(c) && c !== 'other')) s += 2;
      if (it.creator && x.creator.toLowerCase() === it.creator.toLowerCase()) s += 1.5;
      for (const h of hashtags(x.caption)) if (tags.has(h)) s += 0.7;
      return { x, s };
    })
    .filter((r) => r.s >= 2)
    .sort((a, b) => b.s - a.s || b.x.savedAt - a.x.savedAt)
    .slice(0, n)
    .map((r) => r.x);
}

export function topicCounts(items: Item[]): Record<string, number> {
  const out: Record<string, number> = {};
  items.forEach((i) => i.cats.forEach((c) => (out[c] = (out[c] ?? 0) + 1)));
  return out;
}
