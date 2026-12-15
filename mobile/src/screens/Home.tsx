// Home, bold dark editorial: a full-bleed "Did you know?" hero, search, colourful topic tiles,
// then shelves of poster cards (on this day, learning, loved, pick up again). Discover lives in
// the tab bar, with a quiet link at the end.
import { useMemo, useState } from 'react';
import { FlatList, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useStore } from '../store';
import { F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Btn, Cover, GradientFill, IconBtn, Press, Scrim, SearchBox, Section, Shelf, Title } from '../ui';
import { agoTxt, dayKey, shuffled } from '../logic';
import { factPool, factText } from '../facts';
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

/** Rich colour pairs for topic tiles, picked by position so neighbours differ. */
const TILE_COLOURS: [string, string][] = [
  ['#6d4dff', '#b06bff'],
  ['#ff4d79', '#ff9a5c'],
  ['#0fb39a', '#38d6f5'],
  ['#ff8a1f', '#ffd04d'],
  ['#2e6bff', '#5ec8ff'],
  ['#d6336c', '#8b5cf6'],
];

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

  const facts = useMemo(() => shuffled(factPool(items, 60), dayKey()).slice(0, 10), [items.length]); // eslint-disable-line react-hooks/exhaustive-deps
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

  const heroW = width;
  const heroH = Math.round(Math.min(520, width * 1.18));

  return (
    <View style={{ gap: 30 }}>
      {/* Header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 12.5, letterSpacing: 1.2, color: t.muted }}>{greeting().toUpperCase()}</Text>
          <Text style={{ fontFamily: F.heavy, fontSize: 30, lineHeight: 34, letterSpacing: -0.8, color: t.ink }}>Recollect</Text>
        </View>
        <IconBtn icon="gear" label="Settings and import" onPress={() => setImportOpen(true)} />
      </View>

      <SearchBox onPress={() => setTab('search')} />

      {/* Hero: today's "Did you know?" reels, full width, cover behind the words */}
      {facts.length ? (
        <View style={{ gap: 12, marginHorizontal: -18 }}>
          <FlatList
            data={facts}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(f) => String(f.id)}
            onMomentumScrollEnd={(e) => setFactIdx(Math.round(e.nativeEvent.contentOffset.x / heroW))}
            renderItem={({ item: f }) => (
              <View style={{ width: heroW, paddingHorizontal: 18 }}>
                <Press onPress={() => playReels(facts.map((x) => x.id), f.id, 'Did you know?')} scaleTo={0.985} style={{ height: heroH, borderRadius: 28, overflow: 'hidden', backgroundColor: t.surface }}>
                  <Cover item={f} badge={false} rounded={0} style={{ width: '100%', height: '100%', aspectRatio: undefined }} />
                  <Scrim id={`hero${f.id}`} from={0.15} strength={0.96} />
                  <View style={{ position: 'absolute', left: 20, right: 20, bottom: 20, gap: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: t.warmInk, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
                        <Icon name="bulb" size={13} color="#1a1205" stroke={2.4} />
                        <Text style={{ fontFamily: F.bold, fontSize: 11, letterSpacing: 0.8, color: '#1a1205' }}>DID YOU KNOW</Text>
                      </View>
                      <Text style={{ fontFamily: F.semi, fontSize: 12.5, color: 'rgba(255,255,255,0.75)' }}>
                        {topicById(f.cats[0] ?? 'other').emoji} {topicById(f.cats[0] ?? 'other').name}
                      </Text>
                    </View>
                    <Text numberOfLines={4} style={{ fontFamily: F.heavy, fontSize: 22, lineHeight: 28, letterSpacing: -0.4, color: '#fff' }}>
                      {factText(f.caption, 220)}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.medium, fontSize: 13, color: 'rgba(255,255,255,0.7)' }}>
                        {f.creator ? `@${f.creator}` : 'From the caption'}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 16, minHeight: 40 }}>
                        <Icon name="play" size={14} color="#0b0b0d" fill />
                        <Text style={{ fontFamily: F.bold, fontSize: 14, color: '#0b0b0d' }}>Watch</Text>
                      </View>
                    </View>
                  </View>
                </Press>
              </View>
            )}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
            {facts.map((f, i) => (
              <View key={f.id} style={{ width: i === factIdx ? 20 : 6, height: 6, borderRadius: 3, backgroundColor: i === factIdx ? '#fff' : t.line }} />
            ))}
          </View>
        </View>
      ) : null}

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
          subFor={(it) => `${explored(it) ? '' : 'New · '}${watchedAgo(it.addedAt)}`}
        />
      ) : null}

      {/* Topics: colourful tiles */}
      <View style={{ gap: 12 }}>
        <Section title="Your topics" action="All" onAction={() => setTab('topics')} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 18 }} style={{ marginHorizontal: -18 }}>
          {topTopics.map((x, i) => {
            const s = topicStats.get(x.id)!;
            const [c1, c2] = TILE_COLOURS[i % TILE_COLOURS.length];
            return (
              <Press
                key={x.id}
                onPress={() => {
                  setTab('topics');
                  openTopic(x.id);
                }}
                scaleTo={0.95}
                style={{ width: 148, height: 168, borderRadius: 22, overflow: 'hidden', padding: 14, justifyContent: 'space-between' }}
              >
                <GradientFill id={`tile-${x.id}`} from={c1} to={c2} />
                <Text style={{ fontSize: 28 }}>{x.emoji}</Text>
                <View style={{ gap: 2 }}>
                  <Text numberOfLines={2} style={{ fontFamily: F.heavy, fontSize: 16, lineHeight: 20, letterSpacing: -0.2, color: '#fff' }}>
                    {x.name}
                  </Text>
                  <Text style={{ fontFamily: F.semi, fontSize: 11.5, color: 'rgba(255,255,255,0.8)' }}>
                    {s.done}/{s.n} seen
                  </Text>
                </View>
              </Press>
            );
          })}
        </ScrollView>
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
        <Press label="What I've learned" onPress={() => setJournalOpen(true)} scaleTo={0.98} style={{ borderRadius: 24, overflow: 'hidden', padding: 20, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <GradientFill id="journal" from="#2a1d63" to="#5b1f4a" />
          <Text style={{ fontSize: 34 }}>📓</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.heavy, fontSize: 20, color: '#fff', letterSpacing: -0.3 }}>What I've learned</Text>
            <Text style={{ fontFamily: F.medium, fontSize: 13, color: 'rgba(255,255,255,0.75)', marginTop: 2 }}>
              {notes.length} note{notes.length === 1 ? '' : 's'} from {noteReels} reel{noteReels === 1 ? '' : 's'}
            </Text>
          </View>
          <Icon name="right" size={22} color="#fff" stroke={2.2} />
        </Press>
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
      <Press
        label="Discover"
        onPress={() => {
          setDiscoverTopic(null);
          setTab('discover');
        }}
        scaleTo={0.98}
        style={{ borderRadius: 24, backgroundColor: t.surface, padding: 20, gap: 14 }}
      >
        <Text style={{ fontFamily: F.heavy, fontSize: 22, lineHeight: 27, letterSpacing: -0.5, color: t.ink }}>
          {fresh ? `${fresh.toLocaleString('en-IN')} saves you haven't seen here yet` : 'Swipe through everything you saved'}
        </Text>
        <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 16, minHeight: 44 }}>
          <Icon name="compass" size={16} color="#0b0b0d" stroke={2.2} />
          <Text style={{ fontFamily: F.bold, fontSize: 14, color: '#0b0b0d' }}>Keep exploring</Text>
        </View>
      </Press>
    </View>
  );
}
