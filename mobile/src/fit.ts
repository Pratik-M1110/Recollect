// A small classifier learned from reels that already have a topic: each topic is described by
// the words, hashtags and creators of its reels (naive Bayes over binary features, with words
// used everywhere weighted down). topics.ts uses it for reels its keyword rules can't place.
// Pure (no phone APIs) so it can be tested on a PC.
import type { Item } from './db';

type Feats = Map<string, number>; // feature → weight

const STOP = new Set(
  (
    'the and for you your are this that with have has had was were will what when where which who why how all any can could ' +
    'from into out our ours they them their there then than but not just only also very more most much many some such ' +
    'its it’s it\'s i’m i\'m im you’re youre dont don’t doesnt does did doing done get got make made one two three new now ' +
    'here like follow comment share save link bio dm me my we us he she his her him been being about over under after before ' +
    'every each other same own off too yes yet let lets via per etc use used using want need know see way day today ' +
    'hai hain ka ki ke ko se ye yeh aur bhi kya kar karo nahi par ho mein main tum aap apne apni ' +
    'reels reel instagram instagood viral trending explore explorepage fyp foryou foryoupage reelsinstagram instadaily love india'
  ).split(/\s+/),
);

/** Words, hashtags (#x) and the creator (@x) of a reel. */
export function features(it: Pick<Item, 'caption' | 'creator' | 'title' | 'note'>): Feats {
  const f: Feats = new Map();
  const text = `${it.title} ${it.note} ${it.caption}`.toLowerCase();
  for (const h of text.match(/#[\p{L}\p{N}_]+/gu) ?? []) {
    const t = h.slice(1);
    if (t.length >= 2 && !STOP.has(t)) f.set('#' + t, 1.5);
  }
  for (const w of text.replace(/#[\p{L}\p{N}_]+/gu, ' ').match(/[\p{L}][\p{L}\p{N}+]{2,23}/gu) ?? []) {
    if (!STOP.has(w) && !f.has(w)) f.set(w, 1);
  }
  if (it.creator) f.set('@' + it.creator.toLowerCase(), 3);
  return f;
}

export type Model = {
  cats: string[];
  docs: Map<string, number>; // reels per section
  counts: Map<string, Map<string, number>>; // section → feature → weight sum
  totals: Map<string, number>; // section → weight sum
  df: Map<string, number>; // feature → reels containing it (all sections)
  feats: Map<number, Feats>; // item id → its features (for leave-one-out)
  info: Map<string, number>; // feature → 0..1, how much it points at particular sections
  n: number;
};

type Labelled = Pick<Item, 'id' | 'cats' | 'caption' | 'creator' | 'title' | 'note'>;

export function train(items: Labelled[], catIds: string[]): Model {
  const valid = new Set(catIds);
  const m: Model = { cats: catIds, docs: new Map(), counts: new Map(), totals: new Map(), df: new Map(), feats: new Map(), info: new Map(), n: 0 };
  for (const it of items) {
    const cs = it.cats.filter((c) => valid.has(c));
    if (!cs.length) continue;
    const f = features(it);
    m.feats.set(it.id, f);
    m.n++;
    for (const k of f.keys()) m.df.set(k, (m.df.get(k) ?? 0) + 1);
    for (const c of cs) {
      m.docs.set(c, (m.docs.get(c) ?? 0) + 1);
      const cc = m.counts.get(c) ?? new Map<string, number>();
      let tot = m.totals.get(c) ?? 0;
      for (const [k, w] of f) {
        cc.set(k, (cc.get(k) ?? 0) + w);
        tot += w;
      }
      m.counts.set(c, cc);
      m.totals.set(c, tot);
    }
  }
  // Informativeness: 1 − normalised entropy of the feature's spread over sections (size-adjusted).
  // Words used everywhere ("free", "these") get ~0; "#leetcode" in one section gets ~1.
  const present = m.cats.filter((c) => (m.docs.get(c) ?? 0) > 0);
  const hMax = Math.log(Math.max(2, present.length));
  for (const [k, df] of m.df) {
    if (df < 2) continue;
    const rates = present.map((c) => (m.counts.get(c)?.get(k) ?? 0) / m.docs.get(c)!);
    const z = rates.reduce((a, b) => a + b, 0);
    if (!z) continue;
    let h = 0;
    for (const r of rates) if (r > 0) h -= (r / z) * Math.log(r / z);
    const info = 1 - h / hMax;
    if (info > 0.05) m.info.set(k, info);
  }
  return m;
}

export type Score = { cat: string; p: number; top: string[] };

/**
 * Probability of each section for a reel. When the reel itself taught the model
 * (it.id in model), its own contribution is left out so it can't vouch for itself.
 */
export function classify(m: Model, it: Labelled): Score[] {
  const own = m.feats.get(it.id);
  const f = own ?? features(it);
  // Only features seen in at least two reels carry signal.
  const usable = [...f]
    .filter(([k]) => (m.df.get(k) ?? 0) >= (own ? 3 : 2) && m.info.has(k))
    .map(([k, w]) => [k, w * m.info.get(k)! * 2] as [string, number]);
  if (!usable.length || m.n < 10) return [];
  const V = m.df.size;
  const alpha = 0.5;
  const raw: { cat: string; s: number; top: [string, number][] }[] = [];
  for (const c of m.cats) {
    const mine = own && it.cats.includes(c);
    const docs = (m.docs.get(c) ?? 0) - (mine ? 1 : 0);
    if (docs <= 0) continue;
    const cc = m.counts.get(c)!;
    const tot = (m.totals.get(c) ?? 0) - (mine ? sum(f) : 0);
    let s = 0.5 * Math.log(docs / m.n);
    const contrib: [string, number][] = [];
    for (const [k, w] of usable) {
      const n = Math.max(0, (cc.get(k) ?? 0) - (mine ? f.get(k)! : 0));
      const l = w * Math.log((n + alpha) / (tot + alpha * V));
      s += l;
      if (n > 0) contrib.push([k, (n / docs) * m.info.get(k)!]);
    }
    raw.push({ cat: c, s, top: contrib });
  }
  if (!raw.length) return [];
  // NB is overconfident on long captions: temper by the number of features.
  const temp = Math.max(1, Math.sqrt(usable.length) / 2);
  const max = Math.max(...raw.map((r) => r.s));
  const ex = raw.map((r) => Math.exp((r.s - max) / temp));
  const z = ex.reduce((a, b) => a + b, 0);
  return raw
    .map((r, i) => ({
      cat: r.cat,
      p: ex[i] / z,
      top: r.top
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k]) => k),
    }))
    .sort((a, b) => b.p - a.p);
}

function sum(f: Feats): number {
  let t = 0;
  for (const w of f.values()) t += w;
  return t;
}

/** Plain words for "why": "@creator", "#hashtag", "word". */
export function explain(top: string[]): string {
  return top.map((k) => (k.startsWith('@') ? k : k.startsWith('#') ? k : `“${k}”`)).join(', ');
}
