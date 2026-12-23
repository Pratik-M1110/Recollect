// One reel: the player, what it's about, the caption text, your note, and more like it.
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useStore } from '../store';
import { F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Card, Chip, Cover, IconBtn, Press, Row } from '../ui';
import { Embed } from '../embed';
import { agoTxt, displayTitle, hashtags, related } from '../logic';
import { AI_FILED, ALL_TOPICS, topicById } from '../topics';
import { DeleteSheet } from './DeleteSheet';
import { LearnPanel } from './LearnPanel';

export function Detail({ id, playerAway }: { id: number; playerAway?: boolean }) {
  const t = useTheme();
  const { height } = useWindowDimensions();
  const { byId, items, detailQueue, closeDetail, setTopics, remove, openDetail, showToast, setSearchQ, setTab, explored, toggleFav } = useStore();
  const it = byId(id);
  const [showCaption, setShowCaption] = useState(false);
  const [changing, setChanging] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    setShowCaption(false);
    setChanging(false);
    setConfirmDelete(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const more = useMemo(() => (it ? related(it, items) : []), [it, items]);
  // The next reel in the same topic you haven't explored yet (newest first).
  const next = useMemo(() => {
    if (!it) return undefined;
    const c = it.cats[0] ?? 'other';
    const same = items.filter((x) => x.id !== it.id && x.cats.includes(c));
    return same.find((x) => !explored(x)) ?? same[0];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, items.length]);

  if (!it) return null;
  const tags = hashtags(it.caption).slice(0, 10);
  const topics = it.cats.length ? it.cats : ['other'];

  return (
    <View style={{ gap: 18 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <IconBtn icon="back" label="Back" onPress={closeDetail} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Press
            label={it.fav ? 'Remove from Loved' : 'Love'}
            onPress={() => {
              const on = toggleFav(it.id);
              showToast(on ? 'Added to Loved ❤️' : 'Removed from Loved');
            }}
            scaleTo={0.85}
            style={[st.open, { backgroundColor: it.fav ? 'rgba(255,59,92,0.14)' : t.glass, borderColor: it.fav ? 'rgba(255,59,92,0.4)' : t.glassLine }]}
          >
            <Icon name="heart" size={19} color={it.fav ? '#ff3b5c' : t.ink} fill={!!it.fav} stroke={2} />
            <Text style={{ fontFamily: F.semi, fontSize: 14, color: it.fav ? '#ff3b5c' : t.ink }}>{it.fav ? 'Loved' : 'Love'}</Text>
          </Press>
          <IconBtn icon="trash" label="Delete from Recollect" onPress={() => setConfirmDelete(true)} />
          <IconBtn icon="ext" label="Open in Instagram" onPress={() => Linking.openURL(it.url)} />
        </View>
      </View>

      {it.shortcode ? <Embed item={it} height={Math.max(380, Math.min(620, height * 0.64))} autoplay paused={playerAway && !it.listen} queue={detailQueue ?? undefined} onExitFull={(id) => openDetail(id, detailQueue ?? undefined)} /> : <Cover item={it} style={{ width: '60%', alignSelf: 'center' }} />}

      <View style={{ gap: 6 }}>
        <Text style={{ fontFamily: F.heavy, fontSize: 24, lineHeight: 30, letterSpacing: -0.4, color: t.ink }}>{displayTitle(it)}</Text>
        <Text style={{ fontFamily: F.medium, fontSize: 14, color: t.muted }}>
          {it.creator ? `@${it.creator} · ` : ''}saved {agoTxt(it.savedAt)}
          {it.folders.length ? ` · was in “${it.folders.join('”, “')}”` : ''}
        </Text>
      </View>

      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {topics.map((c) => (
            <Chip key={c} emoji={topicById(c).emoji} label={topicById(c).name} on onPress={() => setChanging((v) => !v)} />
          ))}
          <Pressable onPress={() => setChanging((v) => !v)} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}>
            <Text style={{ fontFamily: F.semi, fontSize: 14, color: t.accent }}>{changing ? 'Done' : 'Change topic'}</Text>
          </Pressable>
        </View>
        {changing ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {ALL_TOPICS.map((x) => (
              <Chip
                key={x.id}
                emoji={x.emoji}
                label={x.name}
                on={topics.includes(x.id)}
                onPress={() => {
                  const next = topics.includes(x.id) ? topics.filter((c) => c !== x.id) : [...topics.filter((c) => c !== 'other'), x.id];
                  setTopics(it.id, next);
                }}
              />
            ))}
          </View>
        ) : (
          <Text style={{ fontFamily: F.regular, fontSize: 13, color: t.muted }}>
            {it.filedBy === 'you' ? 'You picked this topic.' : it.filedBy.startsWith(AI_FILED) ? `Sorted by Claude · ${it.filedBy.slice(AI_FILED.length)}` : it.filedBy ? `Sorted by Recollect · ${it.filedBy}` : it.enriched === 0 ? 'Reading the caption to sort it…' : 'Sorted by Recollect.'}
          </Text>
        )}
      </View>

      <LearnPanel item={it} />

      {next ? (
        <Pressable
          onPress={() => openDetail(next.id, detailQueue ?? undefined)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: t.accentSoft, opacity: pressed ? 0.85 : 1 })}
        >
          <Cover item={next} style={{ width: 52 }} rounded={10} badge={false} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 12, letterSpacing: 0.5, color: t.accent }}>
              NEXT IN {topicById(it.cats[0] ?? 'other').name.toUpperCase()}
            </Text>
            <Text numberOfLines={2} style={{ fontFamily: F.semi, fontSize: 14.5, lineHeight: 19, color: t.ink, marginTop: 2 }}>
              {displayTitle(next)}
            </Text>
          </View>
          <Icon name="right" size={22} color={t.accent} stroke={2.2} />
        </Pressable>
      ) : null}

      {it.caption ? (
        <Card style={{ gap: 8 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 13, letterSpacing: 0.5, color: t.muted }}>FROM THE CAPTION</Text>
          <Text numberOfLines={showCaption ? undefined : 8} style={{ fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: t.ink }}>
            {it.caption}
          </Text>
          {it.caption.length > 300 ? (
            <Pressable onPress={() => setShowCaption((s) => !s)} hitSlop={8} style={{ minHeight: 32, justifyContent: 'center' }}>
              <Text style={{ fontFamily: F.semi, fontSize: 14, color: t.accent }}>{showCaption ? 'Show less' : 'Read all'}</Text>
            </Pressable>
          ) : null}
        </Card>
      ) : it.enriched === 2 ? (
        <Card>
          <Text style={{ fontFamily: F.regular, fontSize: 14, color: t.muted }}>This reel has no caption. Add a note below so search can find it, or watch it and ask Claude about it.</Text>
        </Card>
      ) : null}

      {tags.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {tags.map((h) => (
            <Pressable
              key={h}
              onPress={() => {
                setSearchQ(h);
                setTab('search');
                closeDetail();
              }}
              style={({ pressed }) => [st.tag, { backgroundColor: t.surface2, opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={{ fontFamily: F.medium, fontSize: 13, color: t.ink2 }}>#{h}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {more.length ? (
        <View style={{ gap: 10 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 18, color: t.ink }}>More like this</Text>
          {more.map((x) => (
            <Row key={x.id} item={x} onPress={() => openDetail(x.id)} />
          ))}
        </View>
      ) : null}

      <DeleteSheet
        item={it}
        visible={confirmDelete}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false);
          await remove(it.id);
          showToast('Gone. Recollect forgot it 👋');
        }}
      />
    </View>
  );
}

const st = StyleSheet.create({
  open: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1 },
  tag: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
});
