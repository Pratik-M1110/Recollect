// Ask Claude about a reel. Runs only when you tap Summarise or send a question; your API key
// lives in the phone's secure storage and goes only to Anthropic.
import type Anthropic from '@anthropic-ai/sdk';
import * as SecureStore from 'expo-secure-store';
import { File } from 'expo-file-system';
import type { ChatMsg, Item, Note } from './db';
import { displayTitle } from './logic';
import { AI_FILED, OTHER, TOPICS, topicById } from './topics';

// The SDK loads on first use, not at app start: it is large, and in dev builds React Refresh
// trips over an import cycle inside it when it loads with everything else.
let sdk: typeof Anthropic | null = null;
function SDK(): typeof Anthropic {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  if (!sdk) sdk = (require('@anthropic-ai/sdk') as { default: typeof Anthropic }).default;
  return sdk;
}

export type ModelInfo = { id: string; name: string; blurb: string; inUsd: number; outUsd: number; fallback: boolean };

// Prices in US$ per million tokens (input / output).
export const MODELS: ModelInfo[] = [
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', blurb: 'Fastest, cheapest', inUsd: 0.1, outUsd: 0.5, fallback: false },
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', blurb: 'Balanced', inUsd: 2, outUsd: 10, fallback: true },
  { id: 'claude-opus-5-5', name: 'Opus 5.5', blurb: 'Best explanations', inUsd: 4, outUsd: 20, fallback: true },
  { id: 'claude-fable-5-2', name: 'Fable 5.2', blurb: 'Most capable, priciest', inUsd: 8, outUsd: 40, fallback: true },
];
export const DEFAULT_MODEL = 'claude-sonnet-5-5';
export const modelInfo = (id: string): ModelInfo => MODELS.find((m) => id === m.id || id.startsWith(m.id + '-')) ?? MODELS[1];

/** Rough rupee figure for showing what an answer cost. */
const INR_PER_USD = 88;
export function costText(usd: number): string {
  const inr = usd * INR_PER_USD;
  if (inr < 0.01) return '< ₹0.01';
  return `≈ ₹${inr < 1 ? inr.toFixed(2) : inr.toFixed(1)}`;
}

/* ---------- API key ---------- */

const KEY = 'anthropic-api-key';
export const getApiKey = () => SecureStore.getItemAsync(KEY);
export const setApiKey = (k: string) => SecureStore.setItemAsync(KEY, k.trim());
export const clearApiKey = () => SecureStore.deleteItemAsync(KEY);

/* ---------- Asking ---------- */

const SYSTEM = `You help one person understand and learn from Instagram reels they saved, inside their personal app, Recollect.

You can't watch the video. All you know about the reel is in the <reel> block: its caption, title, creator, topic, the person's own notes, sometimes the cover image, and sometimes "What's said in the reel": a speech-to-text transcript of the video's audio, made when they played it with "AI listens" on. A transcript can have small recognition mistakes (names, technical terms, Hindi words); read through them sensibly. If it covers only part of the reel, it says so. The transcript may have been added after earlier answers in this conversation: if you said before that you couldn't hear the reel, that has changed, so use the transcript now.

When asked to summarise:
- Use only the transcript, the caption, the cover image and the notes. Begin with a short line naming what you used, e.g. "From what's said in the reel and the caption:" or "From the caption and cover:".
- When there's a transcript, it is usually the real content: build the summary mainly from it.
- If there's no transcript and the rest says too little to know what the creator actually taught (only hashtags, a hook like "follow for part 2", "read the caption" with nothing after it, or no caption at all), say plainly that this reel seems to be mostly spoken, name the topic if you can tell it, and suggest they turn on "AI listens" and play the reel here, so you can hear what's said. Never invent what the creator said.

When answering questions, you can draw on general knowledge to explain the idea, but keep it clear which parts come from the reel and which are your own explanation. If something is uncertain, say so.

Write for a phone screen: plain language, short paragraphs, "•" for lists. No markdown symbols (no **, #, or tables). Keep answers brief unless asked to go deeper.`;

function reelBlock(it: Item, notes: Note[]): string {
  const lines = [
    `Title: ${displayTitle(it)}`,
    it.creator ? `Creator: @${it.creator}` : '',
    `Topic: ${topicById(it.cats[0] ?? 'other').name}`,
    `Saved: ${new Date(it.savedAt).toDateString()}`,
    `Caption: ${it.caption.trim() ? it.caption.trim() : '(no caption)'}`,
    it.heardCov > 0
      ? it.transcript.trim()
        ? `What's said in the reel${it.heardCov < 0.9 ? ` (only about ${Math.round(it.heardCov * 100)}% of it was heard)` : ''}:
${it.transcript.trim().slice(0, 12000)}`
        : "What's said in the reel: (it was played with sound and no speech was found; probably music only)"
      : '',
    notes.length ? `Their notes:\n${notes.map((n) => `• ${n.body}`).join('\n')}` : '',
  ].filter(Boolean);
  return `<reel>\n${lines.join('\n')}\n</reel>`;
}

async function coverImage(it: Item): Promise<Anthropic.ImageBlockParam | null> {
  if (!it.thumb) return null;
  try {
    const data = await new File(it.thumb).base64();
    return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } };
  } catch {
    return null;
  }
}

export type Answer = { text: string; model: string; costUsd: number };

export class ClaudeError extends Error {}

/**
 * One request: the reel (and its cover) go first, then the conversation so far, then `ask`.
 * The chat history passed in should not include `ask`.
 */
export async function askClaude(opts: { item: Item; notes: Note[]; history: ChatMsg[]; ask: string; model: string }): Promise<Answer> {
  const key = await getApiKey();
  if (!key) throw new ClaudeError('Add your Claude API key in Settings first.');
  const client = new (SDK())({ apiKey: key, maxRetries: 1 });
  const info = modelInfo(opts.model);

  const img = await coverImage(opts.item);
  const intro: Anthropic.ContentBlockParam[] = [...(img ? [img] : []), { type: 'text', text: reelBlock(opts.item, opts.notes) }];
  const turns: Anthropic.MessageParam[] = opts.history.map((m) => ({ role: m.role, content: m.text }));
  turns.push({ role: 'user', content: opts.ask });
  // The reel context rides at the start of the first user turn.
  const first = turns[0];
  turns[0] = { role: 'user', content: [...intro, { type: 'text', text: typeof first.content === 'string' ? first.content : '' }] };

  let res: Anthropic.Beta.BetaMessage;
  try {
    res = await client.beta.messages.create({
      model: info.id,
      max_tokens: 16000,
      system: SYSTEM,
      messages: turns as Anthropic.Beta.BetaMessageParam[],
      output_config: { effort: 'low' },
      // On a safety decline, let the API retry on a suitable model instead of failing.
      ...(info.fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    });
  } catch (e) {
    throw new ClaudeError(explain(e));
  }

  if (res.stop_reason === 'refusal') throw new ClaudeError("Claude declined to answer that one. Try asking it a different way.");
  const text = res.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();
  const u = res.usage;
  const served = modelInfo(res.model);
  const inTok = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1;
  const costUsd = (inTok * served.inUsd + (u.output_tokens ?? 0) * served.outUsd) / 1e6;
  return { text: text || '(No answer came back. Try again.)', model: res.model, costUsd };
}

/* ---------- Answering from the whole library (Search) ---------- */

const LIBRARY_SYSTEM = `You answer a question for one person using the Instagram reels they saved, inside their personal app, Recollect. The reels in the <reel n="…"> blocks below are the ones from their library that relate to the search (most useful first). The point is to save them from watching each reel: pull the useful information out of the reels and give it to them directly.

What you know about each reel: its title, creator, topic, caption, their own notes, and sometimes "What's said in the reel", a speech-to-text transcript (it can have small recognition mistakes; read through them sensibly). You can't watch the videos.

How to answer:
- Answer what they asked, using the actual content: steps, tips, tool or website names, commands, numbers, examples. Group related points from different reels together instead of going reel by reel.
- After each point, cite the reel(s) it came from as [n], using the reel's number. Cite only reels that really say it.
- Skip reels that don't help with the question; don't list them.
- Many reels only have hashtags or a hook in the caption ("comment X", "part 2", "watch till end"). If the useful reels are like that, say which ones look relevant but are mostly spoken, and that turning on "AI listens" and playing them once lets you read what's said.
- If none of the reels answers it, say so in one line. You may then add a short explanation from general knowledge, starting with "From general knowledge:", kept separate from what the reels say.
- Never invent what a reel says.

Write for a phone screen: plain language, short paragraphs, "•" for lists. No markdown symbols (no **, #, or tables). Be concise.`;

function libraryBlock(n: number, it: Item, notes: Note[]): string {
  const said = it.heardCov > 0 ? it.transcript.trim() : '';
  const lines = [
    `Title: ${displayTitle(it)}`,
    it.creator ? `Creator: @${it.creator}` : '',
    `Topic: ${topicById(it.cats[0] ?? 'other').name}`,
    `Saved: ${new Date(it.savedAt).toDateString()}`,
    `Caption: ${it.caption.trim() ? it.caption.trim().slice(0, 1500) : '(no caption)'}`,
    said ? `What's said in the reel:\n${said.slice(0, 4000)}` : it.heardCov > 0 ? "What's said in the reel: (no speech, music only)" : '',
    notes.length ? `Their notes:\n${notes.map((x) => `• ${x.body.slice(0, 800)}`).join('\n')}` : '',
  ].filter(Boolean);
  return `<reel n="${n}">\n${lines.join('\n')}\n</reel>`;
}

export type LibraryAnswer = Answer & { ids: number[]; cited: number[]; scanned: number };

// Up to this many matches, the chosen model reads them all in full. Past it, Haiku (cheap) first
// reads every match in short form and picks the ones that can answer; the chosen model reads those.
export const LIBRARY_DIRECT = 25;
const LIBRARY_PICK = 40; // most reels the chosen model reads in full
const LIBRARY_SCAN = 800; // most matches Haiku looks through
const SCAN_MODEL = 'claude-haiku-5-5';

const PICK_SYSTEM = `You help find, among someone's saved Instagram reels, the ones that can answer their search. You get many reels in short form (title, creator, start of the caption and of what's said) and their search. Reply with only the numbers of the reels whose content could help answer it, most useful first, at most ${LIBRARY_PICK}, separated by commas. Leave out reels that only share a word with the search but are about something else. If none fit, reply with: none`;

function shortBlock(n: number, it: Item): string {
  const said = it.heardCov > 0 ? it.transcript.trim().slice(0, 500) : '';
  return [`[${n}] ${displayTitle(it)}${it.creator ? ` · @${it.creator}` : ''}`, it.caption.trim() ? `caption: ${it.caption.trim().replace(/\s+/g, ' ').slice(0, 350)}` : '', said ? `said: ${said.replace(/\s+/g, ' ')}` : ''].filter(Boolean).join('\n');
}

function fullChars(it: Item, notes: Note[]): number {
  return 220 + Math.min(1500, it.caption.length) + (it.heardCov > 0 ? Math.min(4000, it.transcript.length) : 0) + notes.filter((x) => x.itemKey === it.key).reduce((m, x) => m + Math.min(800, x.body.length), 0);
}

/** Rough US$ cost of askLibrary before running it (about 3.5 characters a token). */
export function libraryEstimate(items: Item[], notes: Note[], model: string): number {
  const info = modelInfo(model);
  if (!items.length) return 0;
  if (items.length <= LIBRARY_DIRECT) {
    const chars = items.reduce((n, it) => n + fullChars(it, notes), 0);
    return ((chars / 3.5 + 700) * info.inUsd + 900 * info.outUsd) / 1e6;
  }
  const scan = items.slice(0, LIBRARY_SCAN);
  const scanChars = scan.reduce((n, it) => n + 80 + Math.min(350, it.caption.length) + (it.heardCov > 0 ? Math.min(500, it.transcript.length) : 0), 0);
  const haiku = modelInfo(SCAN_MODEL);
  const scanUsd = ((scanChars / 3.5 + 300) * haiku.inUsd + 200 * haiku.outUsd) / 1e6;
  const avg = scan.reduce((n, it) => n + fullChars(it, notes), 0) / scan.length;
  const k = Math.min(LIBRARY_PICK, scan.length) * 0.6; // usually fewer than the most it may pick
  return scanUsd + ((k * avg) / 3.5 + 700) * info.inUsd / 1e6 + (900 * info.outUsd) / 1e6;
}

/** Haiku reads every match in short form and returns the ones that can answer (1-based numbers). */
async function pickRelevant(client: Anthropic, q: string, items: Item[]): Promise<{ picks: number[]; usd: number }> {
  const text = items.map((it, i) => shortBlock(i + 1, it)).join('\n\n');
  const res = await client.beta.messages.create({
    model: SCAN_MODEL,
    max_tokens: 1000,
    system: PICK_SYSTEM,
    messages: [{ role: 'user', content: `${text}\n\nMy search: ${q.trim()}` }],
    output_config: { effort: 'low' },
  });
  const out = res.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join(' ');
  const picks = [...new Set([...out.matchAll(/\d+/g)].map((m) => Number(m[0])))].filter((n) => n >= 1 && n <= items.length).slice(0, LIBRARY_PICK);
  return { picks, usd: costOf(res) };
}

/**
 * Answers a search from the matching reels' content (all of them: in full when there are few,
 * otherwise the ones Haiku picks after reading every match). Reel n in the answer is ids[n - 1].
 */
export async function askLibrary(opts: { q: string; items: Item[]; notes: Note[]; model: string }): Promise<LibraryAnswer> {
  const key = await getApiKey();
  if (!key) throw new ClaudeError('Add your Claude API key in Settings first.');
  const client = new (SDK())({ apiKey: key, maxRetries: 1 });
  const info = modelInfo(opts.model);
  let pool = opts.items;
  let scanUsd = 0;
  const scanned = Math.min(opts.items.length, LIBRARY_SCAN);
  if (pool.length > LIBRARY_DIRECT) {
    const scan = pool.slice(0, LIBRARY_SCAN);
    try {
      const { picks, usd } = await pickRelevant(client, opts.q, scan);
      scanUsd = usd;
      pool = picks.map((n) => scan[n - 1]);
    } catch (e) {
      throw new ClaudeError(explain(e));
    }
    if (!pool.length) pool = scan.slice(0, 8); // nothing looked right: let the answer say so
  }
  const blocks = pool.map((it, i) => libraryBlock(i + 1, it, opts.notes.filter((x) => x.itemKey === it.key)));
  const ask = `${blocks.join('\n\n')}\n\nMy search: ${opts.q.trim()}\n\nUsing these reels, give me the information I'm looking for.`;
  let res: Anthropic.Beta.BetaMessage;
  try {
    res = await client.beta.messages.create({
      model: info.id,
      max_tokens: 16000,
      system: LIBRARY_SYSTEM,
      messages: [{ role: 'user', content: ask }],
      output_config: { effort: 'low' },
      ...(info.fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    });
  } catch (e) {
    throw new ClaudeError(explain(e));
  }
  if (res.stop_reason === 'refusal') throw new ClaudeError('Claude declined to answer that one. Try asking it a different way.');
  const text = res.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();
  const cited = [...new Set([...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])))].filter((n) => n >= 1 && n <= pool.length);
  return { text: text || '(No answer came back. Try again.)', model: res.model, costUsd: costOf(res) + scanUsd, ids: pool.map((it) => it.id), cited, scanned };
}

function costOf(res: Anthropic.Beta.BetaMessage): number {
  const u = res.usage;
  const served = modelInfo(res.model);
  const inTok = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1;
  return (inTok * served.inUsd + (u.output_tokens ?? 0) * served.outUsd) / 1e6;
}

function explain(e: unknown): string {
  const A = SDK();
  if (e instanceof A.AuthenticationError) return 'Your API key was not accepted (wrong, deleted or expired). Add a new one in Settings.';
  if (e instanceof A.PermissionDeniedError) return "This API key isn't allowed to use that model.";
  if (e instanceof A.RateLimitError) return 'Too many requests right now. Wait a moment and try again.';
  if (e instanceof A.BadRequestError) {
    if (/credit balance/i.test(e.message)) return 'Your Claude credit has run out. Add funds in the Claude Console.';
    return `Claude couldn't take that request: ${e.message}`;
  }
  if (e instanceof A.APIConnectionError) return 'No connection to Claude. Check your internet and try again.';
  if (e instanceof A.APIError) return `Claude had a problem (${e.status ?? 'error'}). Try again.`;
  return String(e);
}

/** A cheap call to check a pasted key works. */
export async function testKey(k: string): Promise<string | null> {
  try {
    const client = new (SDK())({ apiKey: k.trim(), maxRetries: 0 });
    await client.models.list({ limit: 1 });
    return null;
  } catch (e) {
    if (e instanceof SDK().AuthenticationError) return "That key wasn't accepted. Copy it again from the Claude Console (all of it, starting with sk-ant-) and paste it here.";
    return explain(e);
  }
}

/* ---------- Sorting leftovers ---------- */

// Reels the keyword rules leave in "Everything else" get one look from Haiku (cheap): only their
// caption, hashtags, creator handle and old Instagram folder names are sent. Haiku must answer with one of
// the existing topic ids (structured output), and files a reel only when it's sure.
const SORT_MODEL = 'claude-haiku-5-5';
const SORT_BATCH = 50;

const SORT_SYSTEM = `You sort someone's saved Instagram reels into topics. For each numbered reel you get its creator, caption (often with hashtags) and sometimes the name of the Instagram folder it was saved in. Pick the one topic it is mainly about, from this list:
${TOPICS.map((t) => `${t.id}: ${t.name}`).join('\n')}
${OTHER.id}: none of these, or there isn't enough text to tell

Set sure to true only when the text clearly says what the reel is about. A caption that is just a hook ("wait for it", "comment LINK"), emojis, or generic hashtags is not enough: answer ${OTHER.id} with sure false. "why" is at most 6 words naming the clue, e.g. "cookie recipe in microwave".`;

const SORT_SCHEMA = {
  type: 'object',
  properties: {
    results: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer' },
          topic: { type: 'string', enum: [...TOPICS.map((t) => t.id), OTHER.id] },
          sure: { type: 'boolean' },
          why: { type: 'string' },
        },
        required: ['n', 'topic', 'sure', 'why'],
        additionalProperties: false,
      },
    },
  },
  required: ['results'],
  additionalProperties: false,
};

/** Reels worth asking about: still in Everything else, not sorted by you or Claude, with some text. */
export function sortCandidates(items: Item[], tried: Set<number>): Item[] {
  return items.filter((it) => it.cats.length === 1 && it.cats[0] === OTHER.id && it.filedBy !== 'you' && !it.filedBy.startsWith(AI_FILED) && !tried.has(it.id) && it.caption.replace(/\s+/g, '').length >= 3);
}

export type SortResult = { changes: { id: number; cats: string[]; filedBy: string }[]; tried: number[]; usd: number };

/** Asks Haiku about the given reels in batches of 50. Stops early (keeping what's done) if a batch fails. */
export async function sortLeftovers(items: Item[], onBatch?: (done: number, total: number) => void): Promise<SortResult> {
  const key = await getApiKey();
  if (!key) throw new ClaudeError('Add your Claude API key in Settings first.');
  const client = new (SDK())({ apiKey: key, maxRetries: 2 });
  const valid = new Set(TOPICS.map((t) => t.id));
  const out: SortResult = { changes: [], tried: [], usd: 0 };
  for (let i = 0; i < items.length; i += SORT_BATCH) {
    const batch = items.slice(i, i + SORT_BATCH);
    const text = batch
      .map((it, j) => [`[${j + 1}]${it.creator ? ` @${it.creator}` : ''}`, it.folders.length ? `folder: ${it.folders.join(', ')}` : '', it.caption.trim().replace(/\s+/g, ' ').slice(0, 400)].filter(Boolean).join('\n'))
      .join('\n\n');
    let res: Anthropic.Message;
    try {
      res = await client.messages.create({
        model: SORT_MODEL,
        max_tokens: 4000,
        system: SORT_SYSTEM,
        messages: [{ role: 'user', content: text }],
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SORT_SCHEMA } },
      });
    } catch (e) {
      if (out.tried.length) break;
      throw new ClaudeError(explain(e));
    }
    out.usd += costOf(res as unknown as Anthropic.Beta.BetaMessage);
    if (res.stop_reason !== 'end_turn') continue; // cut off or declined: these stay as they are, asked again later
    const raw = res.content.find((b): b is Anthropic.TextBlock => b.type === 'text')?.text ?? '';
    let parsed: { results?: { n?: unknown; topic?: unknown; sure?: unknown; why?: unknown }[] };
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    for (const r of parsed.results ?? []) {
      const n = typeof r.n === 'number' ? r.n : NaN;
      const it = batch[n - 1];
      if (!it || typeof r.topic !== 'string' || !valid.has(r.topic) || r.sure !== true) continue;
      const why = typeof r.why === 'string' ? r.why.trim().slice(0, 60) : '';
      out.changes.push({ id: it.id, cats: [r.topic], filedBy: AI_FILED + (why || topicById(r.topic).name) });
    }
    out.tried.push(...batch.map((it) => it.id));
    onBatch?.(Math.min(i + SORT_BATCH, items.length), items.length);
  }
  return out;
}
