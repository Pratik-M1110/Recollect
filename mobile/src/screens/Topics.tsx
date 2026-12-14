// Topics: Recollect's own sorting by what each reel is about. Tap one to browse it.
import { useMemo, useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { useStore } from '../store';
import { F, useTheme } from '../theme';
import { Btn, Chip, Cover, Grid, IconBtn, Press, Scrim, Title } from '../ui';
import { shuffled, topicCounts } from '../logic';
import { ALL_TOPICS, topicById } from '../topics';

type SortBy = 'new' | 'old' | 'random';
const PAGE = 60;

export function Topics() {
  const { topicOpen } = useStore();
  return topicOpen ? <TopicView id={topicOpen} /> : <TopicList />;
}

function TopicList() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { items, openTopic, explored } = useStore();
  const counts = useMemo(() => topicCounts(items), [items]);
  const done = useMemo(() => {
    const m: Record<string, number> = {};
    for (const it of items) if (explored(it)) for (const c of it.cats) m[c] = (m[c] ?? 0) + 1;
    return m;
  }, [items, explored]);
  const topics = ALL_TOPICS.filter((x) => counts[x.id]).sort((a, b) => Number(a.id === 'other') - Number(b.id === 'other') || (counts[b.id] ?? 0) - (counts[a.id] ?? 0));
  const preview = useMemo(() => {
    const m = new Map<string, typeof items>();
    for (const it of items) {
      const c = it.cats[0];
      if (!c) continue;
      const arr = m.get(c) ?? [];
      if (arr.length < 3) arr.push(it);
      m.set(c, arr);
    }
    return m;
  }, [items]);

  const tileW = (width - 36 - 12) / 2;
  return (
    <View style={{ gap: 18 }}>
      <View>
        <Title size={32}>Topics</Title>
        <Text style={{ fontFamily: F.regular, fontSize: 14, color: t.muted, marginTop: 4 }}>Sorted by what each reel is about.</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {topics.map((x) => {
          const cover = (preview.get(x.id) ?? []).find((it) => it.thumb);
          const pct = Math.round(((done[x.id] ?? 0) / counts[x.id]) * 100);
          return (
            <Press key={x.id} label={x.name} onPress={() => openTopic(x.id)} scaleTo={0.96} style={{ width: tileW, height: tileW * 1.25, borderRadius: 22, overflow: 'hidden', backgroundColor: t.surface }}>
              {cover ? <Cover item={cover} badge={false} rounded={0} style={{ width: '100%', height: '100%', aspectRatio: undefined, opacity: 0.85 }} /> : null}
              <Scrim id={`tp-${x.id}`} from={0.1} strength={0.95} />
              <View style={{ position: 'absolute', left: 12, right: 12, bottom: 12, gap: 6 }}>
                <Text style={{ fontSize: 26 }}>{x.emoji}</Text>
                <Text numberOfLines={2} style={{ fontFamily: F.heavy, fontSize: 16, lineHeight: 20, letterSpacing: -0.2, color: '#fff' }}>
                  {x.name}
                </Text>
                <Text style={{ fontFamily: F.semi, fontSize: 12, color: 'rgba(255,255,255,0.75)' }}>
                  {counts[x.id]} reels · {done[x.id] ?? 0} seen
                </Text>
                <View style={{ height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
                  <View style={{ width: `${pct}%`, height: '100%', backgroundColor: '#fff' }} />
                </View>
              </View>
            </Press>
          );
        })}
      </View>
    </View>
  );
}

function TopicView({ id }: { id: string }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { items, openTopic, openDetail, setTab, setDiscoverTopic } = useStore();
  const topic = topicById(id);
  const [sortBy, setSortBy] = useState<SortBy>('new');
  const [limit, setLimit] = useState(PAGE);
  const [seed, setSeed] = useState('1');
  const list = useMemo(() => {
    const inTopic = items.filter((i) => i.cats.includes(id));
    if (sortBy === 'old') return inTopic.slice().sort((a, b) => a.savedAt - b.savedAt);
    if (sortBy === 'random') return shuffled(inTopic, seed);
    return inTopic;
  }, [items, id, sortBy, seed]);

  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconBtn icon="back" label="All topics" onPress={() => openTopic(null)} />
        <View style={{ flex: 1 }}>
          <Title size={24}>
            {topic.emoji} {topic.name}
          </Title>
          <Text style={{ fontFamily: F.medium, fontSize: 13, color: t.muted }}>{list.length} reels</Text>
        </View>
      </View>
      <Btn
        label={`Swipe through ${topic.name}`}
        icon="compass"
        onPress={() => {
          setDiscoverTopic(id);
          setTab('discover');
        }}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Newest" on={sortBy === 'new'} onPress={() => setSortBy('new')} />
        <Chip label="Oldest" on={sortBy === 'old'} onPress={() => setSortBy('old')} />
        <Chip
          label="Surprise me"
          on={sortBy === 'random'}
          onPress={() => {
            setSortBy('random');
            setSeed(String(Math.random()));
          }}
        />
      </View>
      <Grid items={list.slice(0, limit)} width={width - 36} onOpen={openDetail} />
      {list.length > limit ? <Btn kind="ghost" label={`Show more (${list.length - limit} left)`} onPress={() => setLimit((l) => l + PAGE)} /> : null}
    </View>
  );
}
