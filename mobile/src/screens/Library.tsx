import { useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../store';
import { F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Body, Btn, Card, Chip, Eyebrow, H1, H2, Seg, Thumb, useCats } from '../ui';
import { catCounts, daysAgo, displayTitle } from '../logic';

type Filter = 'all' | 'unsorted' | string;
type SortBy = 'new' | 'unopened' | 'used';
const PAGE = 60;

export function Library() {
  const t = useTheme();
  const C = useCats();
  const { items, setTab, openDetail } = useStore();
  const [filter, setFilter] = useState<Filter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('new');
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => setLimit(PAGE), [filter, sortBy]);
  useEffect(() => {
    if (filter !== 'all' && filter !== 'unsorted' && !C.cats.some((c) => c.id === filter)) setFilter('all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [C.cats]);
  const counts = useMemo(() => catCounts(items), [items]);
  const unsortedCount = items.filter((i) => !i.cats.length).length;

  const list = useMemo(() => {
    let l = items.filter((i) => (filter === 'all' ? true : filter === 'unsorted' ? !i.cats.length : i.cats.includes(filter)));
    if (sortBy === 'new') l = [...l].sort((a, b) => b.savedAt - a.savedAt);
    if (sortBy === 'unopened') l = [...l].sort((a, b) => a.opened - b.opened || a.savedAt - b.savedAt);
    if (sortBy === 'used') l = [...l].sort((a, b) => b.opened - a.opened || b.savedAt - a.savedAt);
    return l;
  }, [items, filter, sortBy]);

  // 20-week heatmap of saves per day
  const heat = useMemo(() => {
    const perDay = new Map<number, number>();
    items.forEach((i) => {
      const d = daysAgo(i.savedAt);
      if (d < 140) perDay.set(d, (perDay.get(d) ?? 0) + 1);
    });
    return Array.from({ length: 140 }, (_, i) => perDay.get(139 - i) ?? 0);
  }, [items]);

  return (
    <View style={{ gap: 18 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View>
          <Eyebrow>Contact sheet</Eyebrow>
          <H1 style={{ marginTop: 8 }}>Library</H1>
        </View>
        <Eyebrow style={{ paddingBottom: 6 }}>{items.length} frames</Eyebrow>
      </View>

      <Pressable
        onPress={() => setTab('search')}
        style={[st.search, { backgroundColor: t.surface, borderColor: t.line }]}
      >
        <Icon name="spark" color={t.muted} />
        <Text style={{ flex: 1, fontFamily: F.body, fontSize: 16, color: t.muted }}>I remember something…</Text>
      </Pressable>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}>
        <Chip label="All" count={items.length} on={filter === 'all'} onPress={() => setFilter('all')} />
        {C.cats.map(({ id: k }) => (
          <Chip key={k} label={C.name(k)} count={counts[k] ?? 0} color={C.color(k)} on={filter === k} onPress={() => setFilter(k)} onLongPress={() => setEditing(k)} />
        ))}
        {unsortedCount ? <Chip label="Unsorted" count={unsortedCount} on={filter === 'unsorted'} onPress={() => setFilter('unsorted')} /> : null}
      </ScrollView>

      <Seg<SortBy>
        value={sortBy}
        onChange={setSortBy}
        options={[
          ['new', 'Newest'],
          ['unopened', 'Unopened first'],
          ['used', 'Most opened'],
        ]}
      />

      {list.length === 0 ? (
        <Card>
          <Body muted>{items.length ? 'Nothing here yet.' : 'Saved reels show up here as a contact sheet.'}</Body>
        </Card>
      ) : (
        <View style={st.grid}>
          {list.slice(0, limit).map((it) => (
            <Pressable key={it.id} onPress={() => openDetail(it.id)} style={({ pressed }) => [st.tile, { opacity: pressed ? 0.8 : 1 }]}>
              <Thumb item={it} />
              <Text numberOfLines={2} style={{ fontFamily: F.bodySemi, fontSize: 12.5, lineHeight: 16, color: t.ink }}>
                {displayTitle(it, C.cats)}
              </Text>
              {it.creator ? <Text numberOfLines={1} style={{ fontFamily: F.mono, fontSize: 10.5, color: t.muted }}>@{it.creator}</Text> : null}
            </Pressable>
          ))}
        </View>
      )}
      {list.length > limit ? <Btn kind="ghost" label={`Show more · ${list.length - limit} left`} onPress={() => setLimit((l) => l + PAGE * 2)} /> : null}
      {C.cats.length ? <Eyebrow style={{ textAlign: 'center' }}>Long-press a category to rename or delete it</Eyebrow> : null}

      {items.length > 0 ? (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <H2>Your saving rhythm</H2>
            <Eyebrow>20 weeks</Eyebrow>
          </View>
          <View style={st.heat}>
            {heat.map((v, i) => (
              <View
                key={i}
                style={[
                  st.cell,
                  { backgroundColor: v === 0 ? t.surface2 : t.accent, opacity: v === 0 ? 1 : Math.min(1, 0.3 + v * 0.2) },
                ]}
              />
            ))}
          </View>
        </Card>
      ) : null}
      <EditCategory id={editing} onClose={() => setEditing(null)} />
    </View>
  );
}

function EditCategory({ id, onClose }: { id: string | null; onClose: () => void }) {
  const t = useTheme();
  const { catById, renameCategory, deleteCategory, items } = useStore();
  const cat = id ? catById(id) : undefined;
  const [name, setName] = useState('');
  useEffect(() => setName(cat?.name ?? ''), [cat?.id, cat?.name]);
  if (!cat) return null;
  const count = items.filter((i) => i.cats.includes(cat.id)).length;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.5)' }]} onPress={onClose} />
      <View style={{ flex: 1, justifyContent: 'center', padding: 18 }} pointerEvents="box-none">
        <View style={{ backgroundColor: t.bg, borderColor: t.line, borderWidth: 1, borderRadius: 24, padding: 18, gap: 12 }}>
          <Eyebrow>Edit category · {count} saves</Eyebrow>
          <TextInput
            value={name}
            onChangeText={setName}
            autoFocus
            style={{ height: 50, borderRadius: 14, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, paddingHorizontal: 14, fontFamily: F.bodySemi, fontSize: 16, color: t.ink }}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn kind="ghost" label="Cancel" style={{ flex: 1 }} onPress={onClose} />
            <Btn
              label="Save"
              style={{ flex: 1 }}
              disabled={!name.trim()}
              onPress={async () => {
                await renameCategory(cat.id, name);
                onClose();
              }}
            />
          </View>
          <Pressable
            onPress={() =>
              Alert.alert(`Delete "${cat.name}"?`, count ? `Its ${count} saves stay in Recollect; ones with no other category go back to Quick sort.` : 'It has no saves.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    onClose();
                    await deleteCategory(cat.id);
                  },
                },
              ])
            }
            style={{ height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ fontFamily: F.bodySemi, fontSize: 14, color: t.accent }}>Delete category</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 14 },
  tile: { width: '31.5%', gap: 6 },
  heat: { height: 7 * 11 + 6 * 3, flexDirection: 'column', flexWrap: 'wrap', alignContent: 'space-between', gap: 3 },
  cell: { width: 11, height: 11, borderRadius: 3 },
});
