// Ask Claude about a reel. Runs only when you tap Summarise or send a question; your API key
// lives in the phone's secure storage and goes only to Anthropic.
import type Anthropic from '@anthropic-ai/sdk';
import * as SecureStore from 'expo-secure-store';
import { File } from 'expo-file-system';
import type { ChatMsg, Item, Note } from './db';
import { displayTitle } from './logic';
import { topicById } from './topics';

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
