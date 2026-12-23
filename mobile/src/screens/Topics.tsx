// Topics: Recollect's own sorting by what each reel is about. Tap one to browse it.
import { useMemo, useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { useStore } from '../store';
import { F, useTheme } from '../theme';
import { Btn, Chip, Grid, IconBtn, Title, TopicTile } from '../ui';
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

  const tileW = (width - 36 - 12) / 2;
  return (
    <View style={{ gap: 18 }}>
      <View>
        <Title size={32}>Topics</Title>
        <Text style={{ fontFamily: F.regular, fontSize: 14, color: t.muted, marginTop: 4 }}>Sorted by what each reel is about.</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {topics.map((x) => {
          return (
            <TopicTile key={x.id} id={x.id} emoji={x.emoji} name={x.name} n={counts[x.id]} done={done[x.id] ?? 0} w={tileW} h={Math.round(tileW * 1.3)} onPress={() => openTopic(x.id)} />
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
      <Grid items={list.slice(0, limit)} width={width - 36} onOpen={(rid) => openDetail(rid, list.map((x) => x.id))} />
      {list.length > limit ? <Btn kind="ghost" label={`Show more (${list.length - limit} left)`} onPress={() => setLimit((l) => l + PAGE)} /> : null}
    </View>
  );
}
