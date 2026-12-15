// "AI listens": when a reel with the toggle on plays inside Recollect, record just its sound
// (Android playback capture: this app's own audio, never the mic or other apps), have OpenAI
// turn the speech into text once, save only that text on the reel, and delete the audio.
// Claude and search then use the text. Nothing is ever downloaded from Instagram.
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { File } from 'expo-file-system';
import type { Item, ItemPatch } from './db';

type Native = {
  isSupported(): boolean;
  isReady(): boolean;
  prepare(): Promise<boolean>;
  start(name: string, ownOnly: boolean): Promise<string>;
  setPaused(p: boolean): void;
  stop(): Promise<{ path: string; secs: number; peak: number }>;
  release(): void;
  deleteFile(path: string): boolean;
};
const N = requireOptionalNativeModule<Native>('RcListen');
export const listenSupported = Platform.OS === 'android' && !!N && N.isSupported();

/* ---------- OpenAI key + transcription ---------- */

const KEY = 'openai-api-key';
export const getOpenAIKey = () => SecureStore.getItemAsync(KEY);
export const setOpenAIKey = (k: string) => SecureStore.setItemAsync(KEY, k.trim());
export const clearOpenAIKey = () => SecureStore.deleteItemAsync(KEY);

const USD_PER_MIN = 0.006; // gpt-4o-transcribe
export const INR = 88;

/** null when the key works, otherwise a short reason. */
export async function testOpenAIKey(k: string): Promise<string | null> {
  try {
    const r = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${k.trim()}` } });
    if (r.ok) return null;
    if (r.status === 401) return "That key wasn't accepted. Copy it again from platform.openai.com → API keys.";
    return `OpenAI said ${r.status}. Try again in a moment.`;
  } catch {
    return "Couldn't reach OpenAI. Check the internet connection.";
  }
}

async function transcribe(path: string): Promise<string> {
  const key = await getOpenAIKey();
  if (!key) throw new Error('nokey');
  const send = async (model: string) => {
    const fd = new FormData();
    // Expo's fetch takes an expo-file-system File (it reads the bytes itself).
    fd.append('file', new File('file://' + path) as unknown as Blob);
    fd.append('model', model);
    fd.append('response_format', 'json');
    fd.append('prompt', 'Speech from a short Instagram reel. It may mix English and Hindi.');
    return fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: fd });
  };
  let r = await send('gpt-4o-transcribe');
  if (r.status === 404 || r.status === 400) r = await send('whisper-1');
  if (!r.ok) {
    let msg = '';
    try {
      msg = ((await r.json()) as { error?: { message?: string } }).error?.message ?? '';
    } catch {}
    if (r.status === 401) throw new Error('Your OpenAI key stopped working. Add it again in Settings.');
    if (r.status === 429) throw new Error(/quota|billing/i.test(msg) ? 'Your OpenAI account has no credit left. Add credit at platform.openai.com → Billing.' : 'OpenAI is busy. Play the reel again in a minute.');
    throw new Error(msg || `OpenAI said ${r.status}.`);
  }
  const d = (await r.json()) as { text?: string };
  return (d.text ?? '').trim();
}

/* ---------- What the UI shows while listening ---------- */

export type Live =
  | { id: number; phase: 'consent' | 'muted' | 'transcribing' }
  | { id: number; phase: 'recording'; cov: number }
  | { id: number; phase: 'done'; inr: number }
  | { id: number; phase: 'error' | 'nokey' | 'denied'; msg: string };

let live: Live | null = null;
let rate = 1;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const setLive = (l: Live | null) => {
  live = l;
  emit();
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
export const useLive = (id: number) => useSyncExternalStore(subscribe, () => (live && live.id === id ? live : null));
export const useRate = () => useSyncExternalStore(subscribe, () => rate);
export function setRate(r: number) {
  rate = r;
  emit();
}

/* ---------- The one recording in progress ---------- */

type Ctx = { item: Item; update: (id: number, p: ItemPatch) => Promise<void>; toast: (m: string) => void };
type Sess = { id: number; ctx: Ctx; path: string; covered: Set<number>; dur: number; lastT: number; maxT: number };
let sess: Sess | null = null;
let starting = false;
let denied = new Set<number>(); // reels not to retry this session: you said no, or transcribing failed
let idle: ReturnType<typeof setTimeout> | null = null;
// Close the capture session (and Android's red recording chip) after 2 quiet minutes.
function releaseSoon() {
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => {
    idle = null;
    if (!sess && !busy && N?.isReady()) N.release();
  }, 120000);
}
let busy = false;

const covOf = (s: Sess) => (s.dur > 0 ? Math.min(1, s.covered.size / Math.max(1, Math.floor(s.dur))) : 0);

/** Called by the player every half second: [time, duration, playing, rate, muted]. */
export async function onTick(ctx: Ctx, tick: [number, number, number, number, number]) {
  const { item } = ctx;
  if (!listenSupported || !N) return;
  if (!item.listen) {
    if (sess?.id === item.id) await finish(false);
    return;
  }
  if (item.heardCov >= 0.95 || busy || denied.has(item.id)) return;
  const [t, d, playing, , muted] = tick;

  if (!sess || sess.id !== item.id) {
    if (starting) return;
    if (!playing) return;
    starting = true;
    try {
      if (sess) await finish(true);
      if (!(await getOpenAIKey())) return setLive({ id: item.id, phase: 'nokey', msg: 'Add your OpenAI key in Settings first.' });
      if (!N.isReady()) {
        setLive({ id: item.id, phase: 'consent' });
        const mic = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
        if (Number(Platform.Version) >= 33) await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => {});
        const ok = mic === PermissionsAndroid.RESULTS.GRANTED && (await N.prepare());
        if (!ok) {
          denied.add(item.id);
          return setLive({ id: item.id, phase: 'denied', msg: 'Recording wasn\'t allowed, so AI can\'t listen. Turn the switch off and on to try again.' });
        }
      }
      if (idle) clearTimeout(idle);
      const path = await N.start(`listen-${item.id}.wav`, true);
      if (!path) return setLive({ id: item.id, phase: 'error', msg: "Couldn't start listening on this phone." });
      sess = { id: item.id, ctx, path, covered: new Set(), dur: d, lastT: t, maxT: t };
    } finally {
      starting = false;
    }
  }

  const s = sess;
  if (!s) return;
  s.ctx = ctx;
  N.setPaused(!playing || !!muted);
  if (d > 0) s.dur = d;
  if (playing && !muted) {
    // Count the seconds that actually played (skipped parts aren't heard).
    if (t >= s.lastT - 0.3 && t - s.lastT < 3) for (let x = Math.floor(s.lastT); x <= Math.floor(t); x++) s.covered.add(x);
  }
  const looped = s.maxT > s.dur * 0.85 && t < 1.5 && s.dur > 0;
  s.lastT = t;
  s.maxT = Math.max(s.maxT, t);
  if (looped || (s.dur > 0 && t >= s.dur - 0.4 && covOf(s) >= 0.9)) return finish(true);
  setLive(muted && playing ? { id: item.id, phase: 'muted' } : { id: item.id, phase: 'recording', cov: covOf(s) });
}

/** The reel ended (the embed shows "Watch again"). */
export function onEnded(id: number) {
  if (sess?.id === id) finish(true);
}

/** The player went away (closed, swiped on). Keeps what was heard if it's at least half the reel. */
export function onLeave(id: number) {
  if (sess?.id === id) finish(true, 0.5);
}

async function finish(keep: boolean, minCov = 0) {
  const s = sess;
  sess = null;
  if (!s || !N) return;
  releaseSoon();
  const ctx = s.ctx;
  const res = await N.stop().catch(() => null);
  const drop = () => res?.path && N.deleteFile(res.path);
  const cov = covOf(s);
  if (!keep || !res || cov < minCov) {
    drop();
    if (live?.id === s.id && live.phase !== 'done') setLive(null);
    return;
  }
  if (res.secs < 1 || res.peak < 60) {
    drop();
    // Nothing above silence: either no sound at all, or this phone didn't let us hear it.
    if (cov >= 0.5) {
      await ctx.update(s.id, { transcript: '', heardCov: cov, heardAt: Date.now() });
      setLive({ id: s.id, phase: 'done', inr: 0 });
    } else setLive(null);
    return;
  }
  busy = true;
  setLive({ id: s.id, phase: 'transcribing' });
  try {
    const text = await transcribe(res.path);
    if (cov >= ctx.item.heardCov) await ctx.update(s.id, { transcript: text, heardCov: cov, heardAt: Date.now() });
    const inr = (res.secs / 60) * USD_PER_MIN * INR;
    setLive({ id: s.id, phase: 'done', inr });
    ctx.toast(text ? 'AI heard this reel ✓' : 'Listened: no speech in this reel');
  } catch (e) {
    denied.add(s.id); // don't record it again on the next loop; the switch resets this
    setLive({ id: s.id, phase: 'error', msg: e instanceof Error && e.message !== 'nokey' ? e.message : 'Add your OpenAI key in Settings first.' });
  } finally {
    drop();
    busy = false;
  }
}

/** The switch was turned on again: forget an earlier "no". */
export function resetDenied(id: number) {
  denied.delete(id);
  if (live?.id === id) setLive(null);
}

// Leaving the app ends the capture session (and its notice). Next time, Android asks again.
AppState.addEventListener('change', (st) => {
  if (st !== 'background' || !N) return;
  if (sess) finish(true, 0.5).finally(() => N.release());
  else if (N.isReady()) N.release();
  denied = new Set();
});

/** JS the players run: reports progress twice a second and applies the chosen speed. */
export const TICK_JS = `
(function () {
  if (window.__rcTick) return;
  window.__rcTick = true;
  setInterval(function () {
    var v = document.querySelector('video.rc-v') || document.querySelector('video');
    if (!v) return;
    if (window.__rcRate && v.playbackRate !== window.__rcRate) v.playbackRate = window.__rcRate;
    var d = isFinite(v.duration) ? v.duration : 0;
    window.ReactNativeWebView.postMessage(JSON.stringify({ tick: [v.currentTime || 0, d, (!v.paused && !v.ended) ? 1 : 0, v.playbackRate || 1, (v.muted || window.__rcMuted) ? 1 : 0] }));
  }, 500);
})();
true;
`;
export const rateJs = (r: number) => `window.__rcRate = ${r}; document.querySelectorAll('video').forEach(function (v) { v.playbackRate = ${r}; }); true;`;
