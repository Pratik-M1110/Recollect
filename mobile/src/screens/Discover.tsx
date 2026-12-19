// Discover: a feed of your own saves that scrolls freely, like Instagram's home feed. The reel
// most in view plays right here; full screen locks one reel to the screen at a time. Reels you haven't seen come first, and "More like this" slots related reels in right after the one you're watching.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Pressable, ScrollView, Text, useWindowDimensions, View, type ListViewToken } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store';
import { alpha, F, useTheme } from '../theme';
import { Icon, type IconName } from '../icons';
import { Btn, Chip, Cover, Press } from '../ui';
import { Embed, useZooming } from '../embed';
import { DeleteSheet } from './DeleteSheet';
import { AskSheet } from './AskSheet';
import { agoTxt, displayTitle, related, shuffled, topicCounts } from '../logic';
import { factText } from '../facts';
import { ALL_TOPICS, topicById } from '../topics';
import type { Item } from '../db';

type Page = { key: string; id: number; why?: string };

const HEADER = 84; // topic chips + counter, floating over the feed
const INFO = 132; // title block under each player
const GAP = 18; // space between cards

export function Discover() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { items, byId, seen, explored, markSeen, openDetail, discoverTopic, setDiscoverTopic, playlist, setTab, openTopic, toggleFav, showToast, detailId, remove, igSignedIn, tab, watched } = useStore();
  const [del, setDel] = useState<Item | null>(null);
  const [askId, setAskId] = useState<number | null>(null);
  const [pageH, setPageH] = useState(0);
  const [seed, setSeed] = useState(() => String(Date.now()));
  const [index, setIndex] = useState(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const seenRef = useRef(seen);
  seenRef.current = seen;
  const listRef = useRef<FlatList<Page>>(null);
  const placed = useRef('');
  const zoomLock = useZooming();
  // Card size: a 4:5 player like Instagram's feed, never taller than the screen allows.
  const top = insets.top + HEADER;
  const playerH = pageH ? Math.max(240, Math.min(Math.round((width - 24) * 1.25), pageH - top - INFO - 10)) : 0;
  const cardH = playerH + INFO + GAP;

  // The order is fixed per topic/session so covers arriving don't reshuffle what you're swiping.
  // Reels that play here come before ones Instagram only plays in its app.
  const initial = useMemo<Page[]>(() => {
    const all = itemsRef.current;
    // A Home shelf (or any list) opened full screen: its reels in its order, starting at the one you tapped.
    if (discoverTopic === 'list') {
      const have = new Set(all.map((i) => i.id));
      return (playlist?.ids ?? []).filter((id) => have.has(id)).map((id) => ({ key: `r${id}`, id }));
    }
    // "Loved": everything you hearted, newest heart first, no shuffling.
    if (discoverTopic === 'loved') {
      return all
        .filter((i) => i.fav)
        .sort((a, b) => b.fav - a.fav)
        .map((it) => ({ key: `r${it.id}`, id: it.id }));
    }
    // "Newly added": what you shared or pasted in, newest first, no shuffling.
    if (discoverTopic === 'new') {
      return all
        .filter((i) => i.addedAt)
        .sort((a, b) => b.addedAt - a.addedAt)
        .map((it) => ({ key: `r${it.id}`, id: it.id }));
    }
    const base = discoverTopic ? all.filter((i) => i.cats.includes(discoverTopic)) : all;
    const isNew = (i: Item) => i.opened === 0 && !seenRef.current.has(i.id);
    const rank = (arr: Item[]) => {
      const s = shuffled(arr, seed);
      if (igSignedIn) return [...s.filter((i) => i.play !== 3), ...s.filter((i) => i.play === 3)];
      return [...s.filter((i) => i.play < 2), ...s.filter((i) => i.play === 2), ...s.filter((i) => i.play === 3)];
    };
    const fresh = rank(base.filter(isNew));
    const old = rank(base.filter((i) => !isNew(i)));
    // "Did you know?" lives on Home only; the feed is just reels.
    return [...fresh, ...old].map((it) => ({ key: `r${it.id}`, id: it.id }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discoverTopic, seed, igSignedIn, playlist]);
  // Where a list starts: the reel you tapped (deleted reels before it are skipped).
  const startAt = useMemo(() => {
    if (discoverTopic !== 'list' || !playlist) return 0;
    const want = playlist.ids[playlist.start];
    return Math.max(0, initial.findIndex((p) => p.id === want));
  }, [discoverTopic, playlist, initial]);
  useEffect(() => setIndex(startAt), [startAt, playlist?.at]);
  // The feed's pages: the list above, plus any "More like this" reels slotted in. When the list
  // itself changes (another topic, a Home shelf), use the new one straight away, in the same
  // render, so the feed never mounts on the old reels and opens at the wrong one.
  const [own, setOwn] = useState({ from: initial, pages: initial });
  const pages = own.from === initial ? own.pages : initial;
  const setPages = useCallback(
    (f: (ps: Page[]) => Page[]) => setOwn((o) => ({ from: initial, pages: f(o.from === initial ? o.pages : initial) })),
    [initial],
  );
  // Deleted reels drop out, so the next one slides straight into place (no blank page).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const live = useMemo(() => pages.filter((p) => byId(p.id)), [pages, items]);
  // The reel now on screen counts as seen even if it slid in without a swipe.
  useEffect(() => {
    const p = live[index];
    if (p) markSeen(p.id);
  }, [live, index, markSeen]);
  // Into Recently watched once it has been on screen (and playing) for a few seconds.
  const curId = live[index]?.id;
  useEffect(() => {
    if (curId == null || tab !== 'discover' || detailId != null) return;
    const tm = setTimeout(() => watched(curId), 3000);
    return () => clearTimeout(tm);
  }, [curId, tab, detailId, watched]);

  const counts = useMemo(() => topicCounts(items), [items]);
  const topics = useMemo(() => ALL_TOPICS.filter((x) => counts[x.id] && x.id !== 'other').sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0)), [counts]);
  const lovedN = useMemo(() => items.filter((i) => i.fav).length, [items]);
  const addedN = useMemo(() => items.filter((i) => i.addedAt).length, [items]);
  const left = useMemo(
    () =>
      (discoverTopic === 'list' ? [] : discoverTopic === 'new' ? items.filter((i) => i.addedAt) : discoverTopic && discoverTopic !== 'loved' ? items.filter((i) => i.cats.includes(discoverTopic)) : items).filter((i) => !explored(i)).length,
    [items, discoverTopic, explored],
  );

  const onViewable = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const v = viewableItems[0] as (ListViewToken & { item?: Page }) | undefined;
    if (!v?.item) return;
    markSeen(v.item.id);
    setIndex(v.index ?? 0);
  }).current;

  const pick = (id: string | null) => {
    setDiscoverTopic(id);
    setSeed(String(Date.now()));
    setIndex(0);
  };

  // Follow your curiosity: put up to 5 related reels right after this one.
  const moreLike = useCallback(
    (it: Item, at: number, key: string) => {
      const upcoming = new Set(live.slice(at + 1, at + 30).map((p) => p.id));
      const rel = related(it, itemsRef.current, 12)
        .filter((r) => !upcoming.has(r.id))
        .slice(0, 5);
      if (!rel.length) return showToast('Nothing else quite like this one');
      const stamp = Date.now();
      const add = rel.map((r) => ({ key: `m${r.id}-${stamp}`, id: r.id, why: displayTitle(it) }));
      setPages((ps) => {
        const k = ps.findIndex((p) => p.key === key);
        return [...ps.slice(0, k + 1), ...add, ...ps.slice(k + 1)];
      });
      showToast(`${rel.length} more like this, up next ↓`);
      setTimeout(() => listRef.current?.scrollToIndex({ index: at + 1, animated: true, viewOffset: top }), 450);
    },
    [live, showToast, setPages, top],
  );

  // Full screen swipes through this same feed; coming back, the feed is at the reel you ended on.
  const queue = useMemo(() => live.map((p) => p.id), [live]);
  const backFromFull = useCallback(
    (id: number) => {
      const i = live.findIndex((p) => p.id === id);
      if (i < 0) return;
      setIndex(i);
      setTimeout(() => listRef.current?.scrollToIndex({ index: i, animated: false, viewOffset: top }), 50);
    },
    [live, top],
  );

  const render = useCallback(
    ({ item: p, index: i }: { item: Page; index: number }) => {
      const it = byId(p.id);
      if (!it || !cardH) return <View style={{ height: cardH }} />;
      return (
        <ReelPage
          it={it}
          playerH={playerH}
          cardH={cardH}
          queue={queue}
          onExitFull={backFromFull}
          active={i === index && detailId == null && tab === 'discover'}
          // The reels just above and below load too, paused and silent, so they start the moment you scroll to them.
          near={i === index + 1 && detailId == null && tab === 'discover'}
          signedIn={igSignedIn}
          first={i === 0}
          why={p.why}
          onDetails={() => openDetail(it.id)}
          onFav={() => toggleFav(it.id)}
          onMore={() => moreLike(it, i, p.key)}
          onDelete={() => setDel(it)}
          onAsk={() => setAskId(it.id)}
          onTopic={() => {
            setTab('topics');
            openTopic(it.cats[0] ?? 'other');
          }}
        />
      );
    },
    // items in deps: re-render pages when a cover or heart changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cardH, playerH, queue, backFromFull, items, index, moreLike, detailId, igSignedIn, tab],
  );

  return (
    <View style={{ flex: 1 }} onLayout={(e) => {
        // A hidden tab reports zero height; keep the last real one so the feed isn't rebuilt.
        const h = Math.round(e.nativeEvent.layout.height);
        if (h > 0) setPageH(h);
      }}>
      {pageH ? (
        <FlatList
          ref={listRef}
          key={`${discoverTopic}-${seed}-${discoverTopic === 'list' ? playlist?.at : 0}`}
          initialScrollIndex={startAt < live.length ? startAt : 0}
          onLayout={() => {
            // A list opened at a reel: put that reel just under the floating chips (once).
            const k = `${discoverTopic}-${seed}-${playlist?.at ?? 0}`;
            if (placed.current === k) return;
            placed.current = k;
            if (startAt > 0 && startAt < live.length) listRef.current?.scrollToOffset({ offset: cardH * startAt, animated: false });
          }}
          data={live}
          keyExtractor={(p) => p.key}
          renderItem={render}
          extraData={[items, index]}
          scrollEnabled={!zoomLock}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={<View style={{ height: top }} />}
          ListFooterComponent={<View style={{ height: Math.max(0, pageH - top - cardH) }} />}
          getItemLayout={(_, i) => ({ length: cardH, offset: top + cardH * i, index: i })}
          windowSize={5}
          initialNumToRender={3}
          maxToRenderPerBatch={3}
          removeClippedSubviews={false} // off-screen cards stay attached, so the next reel really loads
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 75 }}
          ListEmptyComponent={
            <View style={{ height: pageH - top, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
              <Text style={{ fontFamily: F.semi, fontSize: 16, color: t.muted, textAlign: 'center' }}>
                {discoverTopic === 'loved'
                  ? 'Nothing loved yet.\nTap the ❤️ on any reel and it lands here.'
                  : discoverTopic === 'new'
                    ? 'Nothing added yet.\nShare a reel to Recollect and it lands here.'
                    : 'Nothing here yet.'}
              </Text>
            </View>
          }
        />
      ) : null}

      {/* Topic picker + progress, floating over the feed */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: insets.top + 8, paddingBottom: 8, backgroundColor: alpha(t.bg, 0.96), borderBottomWidth: 1, borderBottomColor: t.glassEdge }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 18 }}>
          <Chip label="Everything" on={!discoverTopic} onPress={() => pick(null)} />
          {discoverTopic === 'list' && playlist ? <Chip emoji="▶️" label={playlist.title} count={live.length} on onPress={() => {}} /> : null}
          {addedN ? <Chip emoji="🆕" label="Newly added" count={addedN} on={discoverTopic === 'new'} onPress={() => pick('new')} /> : null}
          {lovedN ? <Chip emoji="❤️" label="Loved" count={lovedN} on={discoverTopic === 'loved'} onPress={() => pick('loved')} /> : null}
          {topics.map((x) => (
            <Chip key={x.id} emoji={x.emoji} label={x.name} on={discoverTopic === x.id} onPress={() => pick(x.id)} />
          ))}
        </ScrollView>
        <Text style={{ fontFamily: F.semi, fontSize: 12, color: t.muted, paddingHorizontal: 20, paddingTop: 6 }}>
          {discoverTopic === 'list'
            ? `${index + 1} of ${live.length} · scroll for more`
            : discoverTopic === 'loved'
            ? `${lovedN} reel${lovedN === 1 ? '' : 's'} you loved, newest first`
            : discoverTopic === 'new'
              ? `${addedN} reel${addedN === 1 ? '' : 's'} you added, newest first${left ? ` · ${left} not watched yet` : ''}`
              : left
              ? `${left.toLocaleString('en-IN')} still new${discoverTopic ? ` in ${topicById(discoverTopic).name}` : ''}`
              : 'You have seen them all'}
        </Text>
      </View>

      <AskSheet item={askId != null ? (byId(askId) ?? null) : null} onClose={() => setAskId(null)} />

      {del ? (
        <DeleteSheet
          item={del}
          visible
          onCancel={() => setDel(null)}
          onConfirm={() => {
            const id = del.id;
            setDel(null);
            remove(id).catch(() => {});
            showToast('Gone. Here comes the next one 👋');
          }}
        />
      ) : null}
    </View>
  );
}

function ReelPage({
  it,
  playerH,
  cardH,
  queue,
  onExitFull,
  active,
  near,
  signedIn,
  first,
  why,
  onDetails,
  onFav,
  onMore,
  onDelete,
  onAsk,
  onTopic,
}: {
  it: Item;
  playerH: number;
  cardH: number;
  queue: number[];
  onExitFull: (id: number) => void;
  active: boolean;
  near: boolean;
  signedIn: boolean;
  first: boolean;
  why?: string;
  onDetails: () => void;
  onFav: () => boolean;
  onMore: () => void;
  onDelete: () => void;
  onAsk: () => void;
  onTopic: () => void;
}) {
  const t = useTheme();
  const topic = topicById(it.cats[0] ?? 'other');
  const canPlay = !!it.shortcode && it.kind !== 'link';
  const isNew = it.opened === 0;
  // Big heart that bursts over the video when you love a reel.
  const burst = useRef(new Animated.Value(0)).current;
  const love = () => {
    if (!onFav()) return;
    burst.setValue(0);
    Animated.sequence([
      Animated.spring(burst, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }),
      Animated.timing(burst, { toValue: 2, duration: 380, delay: 250, useNativeDriver: true }),
    ]).start();
  };
  // Licensed-music reels don't play here: lead with what the caption says instead.
  const licensed = it.play === 2 && !signedIn;
  const excerpt = licensed ? factText(it.caption, 260) : '';

  return (
    <View style={{ height: cardH }}>
      <View style={{ height: playerH, marginHorizontal: 12 }}>
        {(active || near) && canPlay ? (
          <Embed item={it} height={playerH} autoplay compact paused={!active} queue={queue} onExitFull={onExitFull} />
        ) : (
          <Pressable onPress={onDetails} style={{ height: playerH, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
            <Cover item={it} badge={false} rounded={0} style={{ height: playerH, aspectRatio: undefined, width: '100%' }} />
            {licensed && excerpt ? (
              <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 18, paddingTop: 40, backgroundColor: 'rgba(0,0,0,0.6)' }}>
                <Text numberOfLines={6} style={{ fontFamily: F.medium, fontSize: 16, lineHeight: 23, color: '#fff' }}>
                  {excerpt}
                </Text>
              </View>
            ) : null}
          </Pressable>
        )}

        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: playerH / 2 - 70,
            alignItems: 'center',
            opacity: burst.interpolate({ inputRange: [0, 0.2, 1, 2], outputRange: [0, 1, 1, 0] }),
            transform: [{ scale: burst.interpolate({ inputRange: [0, 1, 2], outputRange: [0.3, 1, 1.5] }) }, { translateY: burst.interpolate({ inputRange: [0, 1, 2], outputRange: [20, 0, -40] }) }],
          }}
        >
          <Icon name="heart" size={140} color="#ff3b5c" fill stroke={1.5} />
        </Animated.View>

        {/* Action rail */}
        <View style={{ position: 'absolute', right: 10, bottom: 16, gap: 8, alignItems: 'center' }}>
          <RailBtn icon="heart" label={it.fav ? 'Loved' : 'Love'} on={!!it.fav} onPress={love} />
          <RailBtn icon="sparkles" label="Ask AI" onPress={onAsk} />
          <RailBtn icon="layers" label="More like" onPress={onMore} />
          <RailBtn icon="note" label="Details" onPress={onDetails} />
          <RailBtn icon="trash" label="Delete" onPress={onDelete} />
        </View>
      </View>

      <View style={{ height: INFO, paddingHorizontal: 18, paddingTop: 10, gap: 5 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable onPress={onTopic} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: t.accentSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Text style={{ fontSize: 12 }}>{topic.emoji}</Text>
            <Text style={{ fontFamily: F.semi, fontSize: 12, color: t.accent }}>{topic.name}</Text>
          </Pressable>
          {isNew ? <Text style={{ fontFamily: F.bold, fontSize: 11, letterSpacing: 0.6, color: t.ok }}>NEW TO YOU</Text> : null}
          {licensed ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              <Icon name="music" size={12} color={t.muted} stroke={2.2} />
              <Text style={{ fontFamily: F.semi, fontSize: 11, color: t.muted }}>licensed music</Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={2} style={{ fontFamily: F.heavy, fontSize: 18, lineHeight: 23, color: t.ink }}>
          {displayTitle(it)}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 13, color: t.muted }}>
          {why ? `Because you liked “${why.slice(0, 28)}${why.length > 28 ? '…' : ''}”` : `${it.creator ? `@${it.creator} · ` : ''}saved ${agoTxt(it.savedAt)}`}
        </Text>
        {first ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
            <Icon name="up" size={14} color={t.muted} stroke={2.2} />
            <Text style={{ fontFamily: F.semi, fontSize: 12, color: t.muted }}>Scroll for more · full screen to swipe reel by reel</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Round button on the right edge of the player, with a pop when switched on. */
function RailBtn({ icon, label, on, onPress }: { icon: IconName; label: string; on?: boolean; onPress: () => void }) {
  const pop = useRef(new Animated.Value(1)).current;
  const prev = useRef(on);
  useEffect(() => {
    if (on && !prev.current) {
      pop.setValue(0.6);
      Animated.spring(pop, { toValue: 1, friction: 3, tension: 180, useNativeDriver: true }).start();
    }
    prev.current = on;
  }, [on, pop]);
  return (
    <Press onPress={onPress} scaleTo={0.85} label={label} style={{ alignItems: 'center', gap: 3 }}>
      <Animated.View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(20,20,28,0.42)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)', alignItems: 'center', justifyContent: 'center', transform: [{ scale: pop }] }}>
        <Icon name={icon} size={22} color={on ? '#ff3b5c' : '#fff'} fill={on && icon === 'heart'} stroke={2.1} />
      </Animated.View>
      <Text style={{ fontFamily: F.semi, fontSize: 11, color: '#fff', textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 4 }}>{label}</Text>
    </Press>
  );
}

