// Home, bold dark editorial: search, newly added, compact "Did you know?" cards, colourful topic tiles,
// then shelves of poster cards (on this day, learning, loved, pick up again). Discover lives in
// the tab bar, with a quiet link at the end.
import { useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useStore } from '../store';
import { F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Btn, CountUp, Deck, GlowCard, IconBtn, NewDot, Press, SearchBox, Section, Shelf, Stagger, Title, TopicTile } from '../ui';
import { agoTxt, dayKey, shuffled } from '../logic';
import { factText } from '../facts';
import { TOPICS, topicById } from '../topics';
import type { Item } from '../db';

/** Saves from this calendar day in earlier years; if none, from this week in earlier years. */
function onThisDay(items: Item[]): { list: Item[]; label: string } {
  const now = new Date();
  const y = now.getFullYear();
  const dayOfYear = (d: Date) => Math.floor((Date.UTC(2001, d.getMonth(), d.getDate()) - Date.UTC(2001, 0, 1)) / 86400000);
  const today = dayOfYear(now);
  const past = items.filter((i) => new Date(i.savedAt).getFullYear() < y);
  const near = (n: number) => past.filter((i) => Math.abs(dayOfYear(new Date(i.savedAt)) - today) <= n);
  let list = near(0);
  let label = 'On this day';
  if (!list.length) {
    list = near(3);
    label = 'This week, years ago';
  }
  list.sort((a, b) => b.savedAt - a.savedAt);
  return { list: list.slice(0, 12), label };
}

function yearsAgo(ms: number): string {
  const n = new Date().getFullYear() - new Date(ms).getFullYear();
  return n === 1 ? '1 year ago' : `${n} years ago`;
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 5 ? 'Up late?' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function watchedAgo(at: number): string {
  const m = Math.round((Date.now() - at) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return agoTxt(at);
}

export function Home() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { items, setTab, playReels, openTopic, setImportOpen, setAddOpen, explored, setDiscoverTopic, notes, setJournalOpen, history, byId, setHistoryOpen } = useStore();

  const { factIds } = useStore();
  const facts = useMemo(() => shuffled((factIds ?? []).map(byId).filter((x): x is Item => !!x), dayKey()).slice(0, 10), [factIds, byId, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [factIdx, setFactIdx] = useState(0);

  const topicStats = useMemo(() => {
    const m = new Map<string, { n: number; done: number }>();
    for (const it of items) {
      for (const c of it.cats) {
        const s = m.get(c) ?? { n: 0, done: 0 };
        s.n++;
        if (explored(it)) s.done++;
        m.set(c, s);
      }
    }
    return m;
  }, [items, explored]);
  const topTopics = TOPICS.filter((x) => (topicStats.get(x.id)?.n ?? 0) > 0)
    .sort((a, b) => (topicStats.get(b.id)?.n ?? 0) - (topicStats.get(a.id)?.n ?? 0))
    .slice(0, 6);
  const fresh = items.filter((i) => !explored(i)).length;
  const memory = useMemo(() => onThisDay(items), [items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const lovedAll = useMemo(() => items.filter((i) => i.fav).sort((a, b) => b.fav - a.fav), [items]);
  const added = useMemo(() => items.filter((i) => i.addedAt).sort((a, b) => b.addedAt - a.addedAt), [items]);
  const addedNew = added.filter((i) => !explored(i)).length;
  const learning = useMemo(() => items.filter((i) => i.learn === 1).sort((a, b) => b.learnAt - a.learnAt), [items]);
  const noteReels = useMemo(() => new Set(notes.map((n) => n.itemKey)).size, [notes]);
  const recent = useMemo(() => history.map((w) => ({ it: byId(w.id), at: w.at })).filter((r) => r.it).slice(0, 12), [history, byId]);
  const watchedAt = useMemo(() => new Map(recent.map((r) => [r.it!.id, r.at])), [recent]);

  if (!items.length) {
    return (
      <View style={{ gap: 18 }}>
        <Title size={34}>Recollect</Title>
        <Text style={{ fontFamily: F.regular, fontSize: 16, lineHeight: 24, color: t.ink2 }}>
          Bring your Instagram saves here once, then find anything by what it was about.
        </Text>
        <Btn label="Import from Instagram" icon="download" onPress={() => setImportOpen(true)} />
        <Btn kind="ghost" label="Paste a reel link" icon="link" onPress={() => setAddOpen(true)} />
      </View>
    );
  }

  const cardW = Math.min(width - 84, 380);

  return (
    <Stagger gap={30}>
      {/* Header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 12.5, letterSpacing: 1.2, color: t.muted }}>{greeting().toUpperCase()}</Text>
          <Text style={{ fontFamily: F.heavy, fontSize: 30, lineHeight: 34, letterSpacing: -0.8, color: t.ink }}>Recollect</Text>
          {items.length ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
              <CountUp to={items.length} style={{ fontFamily: F.bold, fontSize: 13.5, color: t.ink }} />
              <Text style={{ fontFamily: F.medium, fontSize: 13.5, color: t.muted }}> saved</Text>
              {fresh ? (
                <>
                  <Text style={{ fontFamily: F.medium, fontSize: 13.5, color: t.muted }}>{'  ·  '}</Text>
                  <NewDot size={6} />
                  <CountUp to={fresh} style={{ fontFamily: F.bold, fontSize: 13.5, color: '#7cf0c5' }} />
                  <Text style={{ fontFamily: F.medium, fontSize: 13.5, color: t.muted }}> to explore</Text>
                </>
              ) : null}
            </View>
          ) : null}
        </View>
        <IconBtn icon="gear" label="Settings and import" onPress={() => setImportOpen(true)} />
      </View>

      <SearchBox onPress={() => setTab('search')} />

      {added.length ? (
        <Shelf
          title="Newly added"
          sub={addedNew ? `${addedNew} not watched yet` : `Your latest ${added.length === 1 ? 'save' : 'saves'}, all watched`}
          action="Play all"
          onAction={() => {
            setDiscoverTopic('new');
            setTab('discover');
          }}
          items={added.slice(0, 15)}
          onOpen={(id) => playReels(added.map((x) => x.id), id, 'Newly added')}
          subFor={(it) => watchedAgo(it.addedAt)}
          isFresh={(it) => !explored(it)}
        />
      ) : null}

      {/* "Did you know?": cards that show a hook and flip over to reveal the fact */}
      {facts.length ? (
        <View style={{ gap: 12 }}>
          <Section title="Did you know?" sub={`${factIdx + 1} of ${facts.length} · tap a card to reveal`} action="Play all" onAction={() => playReels(facts.map((x) => x.id), facts[factIdx]?.id ?? facts[0].id, 'Did you know?')} />
          <Deck itemW={cardW} onIndex={setFactIdx}>
            {facts.map((f) => (
              <FlipFact key={f.id} item={f} w={cardW} onWatch={() => playReels(facts.map((x) => x.id), f.id, 'Did you know?')} />
            ))}
          </Deck>
        </View>
      ) : null}

      {/* Topics: each a constellation that lights up as you watch */}
      <View style={{ gap: 12 }}>
        <Section title="Your topics" action="All" onAction={() => setTab('topics')} />
        <Deck itemW={160}>
          {topTopics.map((x) => {
            const s = topicStats.get(x.id)!;
            return (
              <TopicTile
                key={x.id}
                id={x.id}
                emoji={x.emoji}
                name={x.name}
                n={s.n}
                done={s.done}
                w={160}
                h={214}
                onPress={() => {
                  setTab('topics');
                  openTopic(x.id);
                }}
              />
            );
          })}
        </Deck>
      </View>

      {recent.length ? (
        <Shelf
          title="Recently watched"
          action="See all"
          onAction={() => setHistoryOpen(true)}
          items={recent.map((r) => r.it!)}
          onOpen={(id) => playReels(recent.map((r) => r.it!.id), id, 'Recently watched')}
          width={130}
          subFor={(it) => watchedAgo(watchedAt.get(it.id) ?? 0)}
        />
      ) : null}

      {learning.length ? (
        <Shelf
          title="Continue learning"
          sub={`${learning.length} reel${learning.length === 1 ? '' : 's'} you're learning`}
          items={learning}
          onOpen={(id) => playReels(learning.map((x) => x.id), id, 'Continue learning')}
          width={150}
          badge={
            <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="bulb" size={14} color={t.warmInk} stroke={2.3} />
            </View>
          }
        />
      ) : null}

      {notes.length ? (
        <GlowCard id="journal" tint="#c084fc" watermark="📓" markSize={86} label="What I've learned" onPress={() => setJournalOpen(true)} scaleTo={0.98} style={{ padding: 20, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(0,0,0,0.28)', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 22 }}>📓</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.heavy, fontSize: 20, color: '#fff', letterSpacing: -0.3 }}>What I've learned</Text>
            <Text style={{ fontFamily: F.medium, fontSize: 13, color: t.muted, marginTop: 2 }}>
              {notes.length} note{notes.length === 1 ? '' : 's'} from {noteReels} reel{noteReels === 1 ? '' : 's'}
            </Text>
          </View>
          <Icon name="right" size={22} color="#fff" stroke={2.2} />
        </GlowCard>
      ) : null}

      {memory.list.length ? (
        <Shelf
          title={memory.label}
          sub={`${memory.list.length === 1 ? 'One save' : `${memory.list.length} saves`} from ${yearsAgo(memory.list[0].savedAt)}${memory.list.some((i) => new Date(i.savedAt).getFullYear() !== new Date(memory.list[0].savedAt).getFullYear()) ? ' and earlier' : ''}`}
          items={memory.list}
          onOpen={(id) => playReels(memory.list.map((x) => x.id), id, memory.label)}
          subFor={(it) => yearsAgo(it.savedAt)}
        />
      ) : null}

      {lovedAll.length ? (
        <Shelf
          title="Loved"
          sub={`${lovedAll.length} reel${lovedAll.length === 1 ? '' : 's'} you hearted`}
          action="Play all"
          onAction={() => {
            setDiscoverTopic('loved');
            setTab('discover');
          }}
          items={lovedAll.slice(0, 15)}
          onOpen={(id) => playReels(lovedAll.map((x) => x.id), id, 'Loved')}
          badge={
            <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="heart" size={13} color="#ff3b5c" fill />
            </View>
          }
        />
      ) : null}


      {/* A quiet way into Discover at the end; the tab bar is the main way in. */}
      <GlowCard
        id="discover"
        tint="#5ec8ff"
        watermark="🧭"
        markSize={110}
        label="Discover"
        onPress={() => {
          setDiscoverTopic(null);
          setTab('discover');
        }}
        scaleTo={0.98}
        style={{ padding: 20, gap: 14 }}
      >
        <Text style={{ fontFamily: F.heavy, fontSize: 22, lineHeight: 27, letterSpacing: -0.5, color: t.ink }}>
          {fresh ? `${fresh.toLocaleString('en-IN')} saves you haven't seen here yet` : 'Swipe through everything you saved'}
        </Text>
        <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 16, minHeight: 44 }}>
          <Icon name="compass" size={16} color="#0b0b0d" stroke={2.2} />
          <Text style={{ fontFamily: F.bold, fontSize: 14, color: '#0b0b0d' }}>Keep exploring</Text>
        </View>
      </GlowCard>
    </Stagger>
  );
}

/** The hook: the first sentence when it's short and something follows, else the first few words. */
function hookOf(text: string): string {
  // Sentence ends, but not after abbreviations like Mr. Dr. e.g.
  const parts = text.split(/(?<!\b(?:Mr|Mrs|Ms|Dr|St|Sr|Jr|vs|etc|e\.g|i\.e|No|Rs))(?<=[.?!])\s+/);
  if (parts.length > 1 && parts[0].length >= 25 && parts[0].length <= 80) return parts[0];
  const w = text.split(' ');
  return w.length <= 8 ? text : w.slice(0, 7).join(' ').replace(/[,;:.]$/, '') + '…';
}

/**
 * A "Did you know?" card that shows only the hook. Tap it and it flips over in 3D to reveal the
 * fact and a Watch button; tap the back to flip it again.
 */
function FlipFact({ item, w, onWatch }: { item: Item; w: number; onWatch: () => void }) {
  const t = useTheme();
  const tp = topicById(item.cats[0] ?? 'other');
  const fact = factText(item.caption, 120);
  const hook = hookOf(fact);
  const v = useRef(new Animated.Value(0)).current;
  const open = useRef(false);
  const flip = () => {
    open.current = !open.current;
    Animated.spring(v, { toValue: open.current ? 1 : 0, friction: 8, tension: 40, useNativeDriver: true }).start();
  };
  const side = (from: number) => ({
    backfaceVisibility: 'hidden' as const,
    opacity: v.interpolate({ inputRange: [0, 0.5, 0.501, 1], outputRange: from === 0 ? [1, 1, 0, 0] : [0, 0, 1, 1] }),
    transform: [
      { perspective: 1000 },
      { rotateY: v.interpolate({ inputRange: [0, 1], outputRange: from === 0 ? ['0deg', '180deg'] : ['-180deg', '0deg'] }) },
    ],
  });
  const top = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Icon name="bulb" size={14} color={t.warmInk} stroke={2.4} />
      <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.semi, fontSize: 12, color: t.muted }}>
        {tp.emoji} {tp.name}
      </Text>
    </View>
  );
  return (
    <View style={{ width: w, height: 172 }}>
      <Animated.View style={[StyleSheet.absoluteFill, side(0)]}>
        <GlowCard id={`ff${item.id}`} tint="" onPress={flip} scaleTo={0.97} style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
          {top}
          <Text numberOfLines={3} style={{ fontFamily: F.heavy, fontSize: 19, lineHeight: 24, letterSpacing: -0.4, color: t.ink }}>
            {hook}
          </Text>
          <Text style={{ fontFamily: F.semi, fontSize: 12, letterSpacing: 0.4, color: t.muted }}>Tap to reveal  ↻</Text>
        </GlowCard>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, side(1)]}>
        <GlowCard id={`fb${item.id}`} tint="" onPress={flip} scaleTo={0.98} style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
          {top}
          <Text numberOfLines={4} style={{ fontFamily: F.bold, fontSize: 15, lineHeight: 20, color: t.ink }}>
            {fact}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.medium, fontSize: 12, color: t.muted }}>
              {item.creator ? `@${item.creator}` : 'From the caption'}
            </Text>
            <Press onPress={onWatch} scaleTo={0.94} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 14, minHeight: 36 }}>
              <Icon name="play" size={11} color="#0b0b0d" fill />
              <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: '#0b0b0d' }}>Watch</Text>
            </Press>
          </View>
        </GlowCard>
      </Animated.View>
    </View>
  );
}
