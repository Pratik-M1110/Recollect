// Search the way you remember: "I want to learn dsa", "inheritance", "@creator", "aws last year".
// On top, Claude can read the matching reels and answer from them, so you don't have to watch each one.
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { useStore } from '../store';
import { F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Body, Btn, Chip, glass, Highlight, Press, Row, SearchBox, Title } from '../ui';
import { captionLine, displayTitle, search } from '../logic';
import { topicById } from '../topics';
import { askLibrary, ClaudeError, costText, getApiKey, libraryEstimate, LIBRARY_DIRECT, modelInfo, type LibraryAnswer } from '../claude';
import * as db from '../db';
import type { Item } from '../db';

const IDEAS = ['I want to learn DSA', 'system design', 'money tips', 'useful websites', 'AI tools', 'interview tips', 'government schemes', 'saved last month'];
const PAGE = 40;
const CACHE_MAX = 1000; // every answer is kept (they're small); only a very old surplus is dropped

type Saved = LibraryAnswer & { at: number; q?: string };
const norm = (q: string) => q.trim().toLowerCase().replace(/\s+/g, ' ');

export function Search() {
  const t = useTheme();
  const { items, openDetail, searchQ, setSearchQ, tab } = useStore();
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (tab === 'search' && !searchQ) {
      const id = setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  const q = useDeferredValue(searchQ);
  const res = useMemo(() => search(items, q), [items, q]);
  const [limit, setLimit] = useState(PAGE);
  const matched = useMemo(() => res.hits.map((h) => h.item), [res]);
  const ai = useAsk(q, matched);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [q]);
  const listOpen = !ai.answer || showAll;

  return (
    <View style={{ gap: 16 }}>
      <Title>Search</Title>
      <SearchBox>
        <TextInput
          value={searchQ}
          onChangeText={(v) => {
            setSearchQ(v);
            setLimit(PAGE);
          }}
          onSubmitEditing={() => res.hits.length && ai.run()}
          placeholder="I want to learn…"
          placeholderTextColor={t.muted}
          ref={inputRef}
          returnKeyType="search"
          style={{ flex: 1, fontFamily: F.medium, fontSize: 16, color: t.ink, paddingVertical: 12 }}
        />
        {searchQ ? (
          <Pressable onPress={() => setSearchQ('')} hitSlop={10} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="x" size={16} color={t.ink} />
          </Pressable>
        ) : null}
      </SearchBox>

      {!searchQ.trim() ? (
        <View style={{ gap: 12 }}>
          <Body muted>Type what it was about, in your own words. Topics, captions, creators, your old Instagram folders and dates all count. Then Claude can read the matching reels and give you the answer straight away.</Body>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {IDEAS.map((s) => (
              <Chip key={s} label={s} onPress={() => setSearchQ(s)} />
            ))}
          </View>
          <SavedAnswers onOpen={setSearchQ} />
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {res.hits.length ? <AnswerCard ai={ai} n={res.hits.length} onOpen={openDetail} /> : null}
          <Pressable disabled={!ai.answer} onPress={() => setShowAll((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: ai.answer ? 44 : undefined }}>
            <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14, color: t.muted }}>
              {res.hits.length ? `${ai.answer ? 'All ' : ''}${res.hits.length} matching reel${res.hits.length === 1 ? '' : 's'}` : 'Nothing yet'}
              {res.topics.length ? ` · ${res.topics.map((x) => `${topicById(x).emoji} ${topicById(x).name}`).join(', ')}` : ''}
              {res.dateLabel ? ` · saved ${res.dateLabel}` : ''}
            </Text>
            {ai.answer ? <Text style={{ fontFamily: F.semi, fontSize: 14, color: t.accent }}>{showAll ? 'Hide' : 'Show'}</Text> : null}
          </Pressable>
          {listOpen
            ? res.hits.slice(0, limit).map((h) => {
                const cap = captionLine(h.item.caption);
                const line = h.item.title || !cap ? cap : captionLine(h.item.caption.slice(h.item.caption.indexOf(cap) + cap.length));
                return (
                  <Row
                    key={h.item.id}
                    item={h.item}
                    onPress={() => openDetail(h.item.id)}
                    extra={
                      <>
                        {line && h.words.length ? (
                          <Highlight text={line.length > 90 ? line.slice(0, 89) + '…' : line} words={h.words} style={{ fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: t.ink2 }} />
                        ) : null}
                        <Text style={{ fontFamily: F.medium, fontSize: 12, color: t.accent }}>Matched: {h.why.join(', ')}</Text>
                      </>
                    }
                  />
                );
              })
            : null}
          {listOpen && res.hits.length > limit ? <Btn kind="ghost" label={`Show more (${res.hits.length - limit} left)`} onPress={() => setLimit((l) => l + PAGE)} /> : null}
          {!res.hits.length ? <Body muted>Try fewer or different words: a topic ("dsa"), something from the caption, or a creator.</Body> : null}
        </View>
      )}
    </View>
  );
}

/* ---------- Asking Claude about the matches ---------- */

let cache: Record<string, Saved> | null = null;
async function loadCache(): Promise<Record<string, Saved>> {
  if (!cache) cache = await db.kvGet<Record<string, Saved>>('askCache', {});
  return cache;
}
const cacheSubs = new Set<() => void>();
function saveCache() {
  db.kvSet('askCache', cache).catch(() => {});
  cacheSubs.forEach((f) => f());
}
function remember(q: string, a: Saved) {
  if (!cache) return;
  cache[q] = a;
  const keys = Object.keys(cache).sort((x, y) => cache![y].at - cache![x].at);
  for (const k of keys.slice(CACHE_MAX)) delete cache[k];
  saveCache();
}
function forget(q: string) {
  if (!cache || !cache[q]) return;
  delete cache[q];
  saveCache();
}

/** Every answer Claude has given here, newest first. Opening one costs nothing. */
function SavedAnswers({ onOpen }: { onOpen: (q: string) => void }) {
  const t = useTheme();
  const [list, setList] = useState<[string, Saved][]>([]);
  const [all, setAll] = useState(false);
  useEffect(() => {
    const load = () => loadCache().then((c) => setList(Object.entries(c).sort((a, b) => b[1].at - a[1].at)));
    load();
    cacheSubs.add(load);
    return () => {
      cacheSubs.delete(load);
    };
  }, []);
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, 6);
  return (
    <View style={{ gap: 8, marginTop: 8 }}>
      <Text style={{ fontFamily: F.bold, fontSize: 16, color: t.ink }}>Your saved answers · {list.length}</Text>
      <Text style={{ fontFamily: F.regular, fontSize: 12.5, color: t.muted, marginTop: -4 }}>Kept on your phone. Opening one again is free.</Text>
      {shown.map(([k, a]) => (
        <Press key={k} onPress={() => onOpen(a.q || k)} scaleTo={0.98} style={[glass(t, 16), { padding: 14, gap: 4, flexDirection: 'row', alignItems: 'center' }]}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 15, color: t.ink }}>
              ✨ {a.q || k}
            </Text>
            <Text numberOfLines={2} style={{ fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: t.ink2 }}>
              {a.text.replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim()}
            </Text>
            <Text style={{ fontFamily: F.regular, fontSize: 11.5, color: t.muted }}>
              {new Date(a.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · {modelInfo(a.model).name}
            </Text>
          </View>
          <Pressable onPress={() => forget(k)} hitSlop={8} accessibilityLabel="Delete this answer" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="x" size={16} color={t.muted} />
          </Pressable>
        </Press>
      ))}
      {list.length > 6 ? <Btn kind="ghost" label={all ? 'Show fewer' : `Show all ${list.length}`} onPress={() => setAll((v) => !v)} /> : null}
    </View>
  );
}

type Ask = ReturnType<typeof useAsk>;

function useAsk(q: string, top: Item[]) {
  const { notes, claudeModel } = useStore();
  const key = norm(q);
  const [answer, setAnswer] = useState<Saved | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [noKey, setNoKey] = useState(false);
  const live = useRef(key);
  live.current = key;
  useEffect(() => {
    setErr('');
    setBusy(false);
    setAnswer(null);
    if (!key) return;
    loadCache().then((c) => live.current === key && setAnswer(c[key] ?? null));
  }, [key]);

  const run = async () => {
    if (!key || !top.length || busy) return;
    setErr('');
    if (!(await getApiKey())) return setNoKey(true);
    setNoKey(false);
    setBusy(true);
    try {
      const a = await askLibrary({ q, items: top, notes, model: claudeModel });
      const saved = { ...a, at: Date.now(), q: q.trim() };
      await loadCache();
      remember(key, saved);
      if (live.current === key) setAnswer(saved);
    } catch (e) {
      if (live.current === key) setErr(e instanceof ClaudeError ? e.message : String(e));
    } finally {
      if (live.current === key) setBusy(false);
    }
  };
  // Rough price before asking.
  const estUsd = useMemo(() => libraryEstimate(top, notes, claudeModel), [top, notes, claudeModel]);
  return { answer, busy, err, noKey, run, model: claudeModel, estUsd };
}

function AnswerCard({ ai, n, onOpen }: { ai: Ask; n: number; onOpen: (id: number) => void }) {
  const t = useTheme();
  const { items, setImportOpen } = useStore();
  const byId = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const head = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name="sparkles" size={18} color={t.accent} />
      <Text style={{ fontFamily: F.bold, fontSize: 16, color: t.ink }}>{ai.answer ? 'From your reels' : 'Get the answer, skip the watching'}</Text>
    </View>
  );
  const box = [glass(t, 18), { padding: 16, gap: 12 }];

  if (ai.busy)
    return (
      <View style={box}>
        {head}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <ActivityIndicator color={t.accent} />
          <Text style={{ fontFamily: F.medium, fontSize: 14, color: t.muted }}>{n > LIBRARY_DIRECT ? `Looking through all ${n} matching reels…` : `${modelInfo(ai.model).name} is reading ${n} reel${n === 1 ? '' : 's'}…`}</Text>
        </View>
      </View>
    );

  if (!ai.answer)
    return (
      <View style={box}>
        {head}
        <Text style={{ fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: t.ink2 }}>
          {n > LIBRARY_DIRECT
            ? `Claude looks through all ${n} matching reels, picks the ones that answer you, then reads those in full (what's said in them, captions and your notes) and pulls out the information, with links to the reels it came from.`
            : `Claude reads all ${n} matching reel${n === 1 ? '' : 's'} (what's said in them, captions and your notes) and pulls out the information for you, with links to the reels it came from.`}
        </Text>
        {ai.noKey ? (
          <View style={{ gap: 8 }}>
            <Text style={{ fontFamily: F.medium, fontSize: 13.5, color: '#ef4444' }}>Add your Claude API key in Settings first.</Text>
            <Btn kind="ghost" label="Open Settings" onPress={() => setImportOpen(true)} />
          </View>
        ) : null}
        {ai.err ? <Text style={{ fontFamily: F.medium, fontSize: 13.5, color: '#ef4444' }}>{ai.err}</Text> : null}
        <Btn icon="sparkles" label={ai.err ? 'Try again' : 'Ask Claude'} onPress={ai.run} />
        <Text style={{ fontFamily: F.regular, fontSize: 12, color: t.muted, marginTop: -4 }}>Uses {modelInfo(ai.model).name}, about {costText(ai.estUsd).replace('≈ ', '')} per answer. Change the model in any reel's Ask Claude.</Text>
      </View>
    );

  const a = ai.answer;
  const reelAt = (k: number): Item | undefined => byId.get(a.ids[k - 1]);
  const parts = a.text.split(/(\[\d+\])/g);
  const used = a.cited.map((k) => [k, reelAt(k)] as const).filter((x): x is readonly [number, Item] => !!x[1]);
  return (
    <View style={box}>
      {head}
      <Text selectable style={{ fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: t.ink }}>
        {parts.map((p, i) => {
          const m = /^\[(\d+)\]$/.exec(p);
          const it = m ? reelAt(Number(m[1])) : undefined;
          if (!m) return p;
          return (
            <Text key={i} onPress={it ? () => onOpen(it.id) : undefined} style={{ fontFamily: F.bold, fontSize: 13, color: it ? t.accent : t.muted }}>
              {p}
            </Text>
          );
        })}
      </Text>
      {used.length ? (
        <View style={{ gap: 6 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 13, color: t.muted }}>Reels it used</Text>
          {used.map(([k, it]) => (
            <Press key={k} onPress={() => onOpen(it.id)} scaleTo={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
              <Text style={{ width: 30, fontFamily: F.bold, fontSize: 13, color: t.accent }}>[{k}]</Text>
              <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.medium, fontSize: 14, color: t.ink2 }}>
                {displayTitle(it)}
                {it.creator ? <Text style={{ color: t.muted }}>{`  @${it.creator}`}</Text> : null}
              </Text>
              <Icon name="right" size={16} color={t.muted} />
            </Press>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ flex: 1, fontFamily: F.regular, fontSize: 12, color: t.muted }}>
          {a.scanned ? `Looked through ${a.scanned} reels · ` : ''}
          {modelInfo(a.model).name} · {costText(a.costUsd)}
          {Date.now() - a.at > 60_000 ? ' · saved answer, free to view' : ''}
        </Text>
        <Pressable onPress={ai.run} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ fontFamily: F.semi, fontSize: 13, color: t.accent }}>Ask again</Text>
        </Pressable>
      </View>
    </View>
  );
}
