// Shared building blocks: bold dark editorial, big covers, white type, touch targets ≥ 44px.
import { memo, useEffect, useRef, type ReactNode } from 'react';
import { Animated, Image, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Icon, type IconName } from './icons';
import { alpha, F, softFor, useTheme } from './theme';
import type { Item } from './db';
import { agoTxt, displayTitle } from './logic';
import { topicById } from './topics';
import { wantThumb } from './thumbs';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A tappable surface that gives a quick spring "squeeze" on touch (runs on the native thread). */
export function Press({ children, onPress, onLongPress, style, scaleTo = 0.96, disabled, hitSlop, label }: { children: ReactNode; onPress?: () => void; onLongPress?: () => void; style?: StyleProp<ViewStyle>; scaleTo?: number; disabled?: boolean; hitSlop?: number; label?: string }) {
  const v = useRef(new Animated.Value(1)).current;
  // Quick squeeze in (80 ms), springy release: feels instant, never sluggish.
  const to = (x: number) =>
    (x === 1 ? Animated.spring(v, { toValue: 1, useNativeDriver: true, speed: 50, bounciness: 6 }) : Animated.timing(v, { toValue: x, duration: 80, useNativeDriver: true })).start();
  return (
    <AnimatedPressable
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={hitSlop}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => to(scaleTo)}
      onPressOut={() => to(1)}
      style={[style, { transform: [{ scale: v }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Old colour-glow background; the dark editorial look uses a plain near-black page. */
export const Aurora = memo(function Aurora() {
  return null;
});

/** Dark fade from transparent to black over the lower part of an image, so white text reads on it. */
export function Scrim({ from = 0.35, strength = 0.92, id }: { from?: number; strength?: number; id: string }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000" stopOpacity={0} />
            <Stop offset={String(from)} stopColor="#000" stopOpacity={0} />
            <Stop offset="1" stopColor="#000" stopOpacity={strength} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** Diagonal gradient that fills its parent (for accent buttons and hero cards). */
export function GradientFill({ from, to, radius = 0, id }: { from: string; to: string; radius?: number; id: string }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** Frosted-glass surface style: see-through fill, bright top edge, soft shadow. */
export function glass(t: ReturnType<typeof useTheme>, radius = 18): ViewStyle {
  return {
    backgroundColor: t.glass,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: t.glassLine,
    borderBottomColor: t.glassEdge,
    // No shadow: on Android a shadow under a see-through fill washes the fill out.
  };
}

export function Title({ children, size = 28, style }: { children: ReactNode; size?: number; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  return <Text style={[{ fontFamily: F.heavy, fontSize: size, lineHeight: size * 1.15, letterSpacing: -0.6, color: t.ink }, style]}>{children}</Text>;
}

export function Section({ title, sub, action, onAction, style }: { title: string; sub?: string; action?: string; onAction?: () => void; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', minHeight: 44, gap: 12 }, style]}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.heavy, fontSize: 22, lineHeight: 26, color: t.ink, letterSpacing: -0.5 }}>{title}</Text>
        {sub ? <Text style={{ fontFamily: F.medium, fontSize: 13, color: t.muted, marginTop: 2 }}>{sub}</Text> : null}
      </View>
      {action ? (
        <Pressable onPress={onAction} hitSlop={10} style={{ minHeight: 44, justifyContent: 'flex-end', paddingBottom: 2, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 14, color: t.muted }}>{action}</Text>
          <Icon name="right" size={16} color={t.muted} stroke={2.2} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Body({ children, style, muted, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; muted?: boolean; numberOfLines?: number }) {
  const t = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[{ fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: muted ? t.muted : t.ink2 }, style]}>
      {children}
    </Text>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const t = useTheme();
  const base = [glass(t), { padding: 16 }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Press onPress={onPress} style={base} scaleTo={0.98}>
      {children}
    </Press>
  );
}

export function Chip({ label, count, on, onPress, emoji }: { label: string; count?: number; on?: boolean; onPress?: () => void; emoji?: string }) {
  const t = useTheme();
  return (
    <Press onPress={onPress} scaleTo={0.94} style={[s.chip, on ? { backgroundColor: '#ffffff', borderColor: '#ffffff' } : { backgroundColor: t.surface, borderColor: t.glassLine }]}>
      {emoji ? <Text style={{ fontSize: 14 }}>{emoji}</Text> : null}
      <Text style={{ fontFamily: F.semi, fontSize: 14, color: on ? '#0b0b0d' : t.ink }}>{label}</Text>
      {count !== undefined ? <Text style={{ fontFamily: F.medium, fontSize: 12, color: on ? 'rgba(0,0,0,0.55)' : t.muted }}>{count}</Text> : null}
    </Press>
  );
}

type BtnKind = 'pri' | 'soft' | 'ghost';
export function Btn({ label, icon, kind = 'pri', onPress, style, disabled }: { label: string; icon?: IconName; kind?: BtnKind; onPress?: () => void; style?: StyleProp<ViewStyle>; disabled?: boolean }) {
  const t = useTheme();
  const bg = kind === 'pri' ? t.accent : kind === 'soft' ? t.accentSoft : t.glass;
  const fg = kind === 'pri' ? t.onAccent : kind === 'soft' ? t.accent : t.ink;
  return (
    <Press disabled={disabled} onPress={onPress} scaleTo={0.97} style={[s.btn, { backgroundColor: bg, borderColor: kind === 'ghost' ? t.glassLine : bg, opacity: disabled ? 0.4 : 1, overflow: 'hidden' }, style]}>
      {kind === 'pri' ? <GradientFill id="btnpri" from={t.accent} to={t.accent2} /> : null}
      {icon ? <Icon name={icon} size={18} color={fg} stroke={2.1} /> : null}
      <Text style={{ fontFamily: F.bold, fontSize: 15, color: fg }}>{label}</Text>
    </Press>
  );
}

export function IconBtn({ icon, onPress, label, tint }: { icon: IconName; onPress?: () => void; label: string; tint?: string }) {
  const t = useTheme();
  return (
    <Press label={label} onPress={onPress} hitSlop={6} scaleTo={0.88} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} color={tint ?? t.ink} />
    </Press>
  );
}

/** The search box. On Home it's a button that opens Search. */
export function SearchBox({ onPress, children }: { onPress?: () => void; children?: ReactNode }) {
  const t = useTheme();
  const inner = (
    <>
      <Icon name="search" size={20} color={t.muted} stroke={2} />
      {children ?? <Text style={{ flex: 1, fontFamily: F.medium, fontSize: 16, color: t.muted }}>I want to learn…</Text>}
    </>
  );
  if (!onPress) return <View style={[s.search, glass(t, 999)]}>{inner}</View>;
  return (
    <Press onPress={onPress} scaleTo={0.98} style={[s.search, glass(t, 999)]}>
      {inner}
    </Press>
  );
}

/** Cover image of a reel; a soft tile with its topic emoji until the cover is saved. */
export function Cover({ item, style, rounded = 14, badge = true }: { item: Item; style?: StyleProp<ViewStyle>; rounded?: number; badge?: boolean }) {
  const t = useTheme();
  const topic = topicById(item.cats[0] ?? 'other');
  useEffect(() => {
    if (!item.thumb && item.thumbState === 0 && item.shortcode && item.kind !== 'link') wantThumb(item.id);
  }, [item.id, item.thumb, item.thumbState, item.shortcode, item.kind]);
  return (
    <View style={[{ aspectRatio: 3 / 4, borderRadius: rounded, overflow: 'hidden', backgroundColor: softFor(t, topic.id) }, style]}>
      {item.thumb ? (
        <Image source={{ uri: item.thumb }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Text style={{ fontSize: 30 }}>{topic.emoji}</Text>
        </View>
      )}
      {badge && item.thumb && item.kind === 'reel' ? (
        <View style={s.play}>
          <Icon name="play" size={12} color="#fff" fill />
        </View>
      ) : null}
    </View>
  );
}

/** Grid tile: cover with the title over a dark fade at the bottom. */
// Lists re-render whenever any reel changes (covers arrive in the background); a tile only
// needs to redraw when its own reel or size changed.
export const Tile = memo(
  function Tile({ item, onPress, width }: { item: Item; onPress: () => void; width: number }) {
    const t = useTheme();
    return (
      <Press onPress={onPress} scaleTo={0.95} style={{ width }}>
        <View style={{ borderRadius: 14, overflow: 'hidden', backgroundColor: t.surface }}>
          <Cover item={item} rounded={0} badge={false} />
          <Scrim id={`tl${item.id}`} from={0.4} strength={0.95} />
          <Text numberOfLines={3} style={{ position: 'absolute', left: 8, right: 8, bottom: 8, fontFamily: F.bold, fontSize: 12.5, lineHeight: 16, color: '#fff' }}>
            {displayTitle(item)}
          </Text>
        </View>
      </Press>
    );
  },
  (a, b) => a.item === b.item && a.width === b.width,
);

/** List row: small cover, title, creator · topic · when. */
export function Row({ item, onPress, extra }: { item: Item; onPress: () => void; extra?: ReactNode }) {
  const t = useTheme();
  const topic = topicById(item.cats[0] ?? 'other');
  return (
    <Press onPress={onPress} scaleTo={0.98} style={[s.row, glass(t, 16)]}>
      <Cover item={item} style={{ width: 64 }} rounded={10} />
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text numberOfLines={2} style={{ fontFamily: F.semi, fontSize: 15, lineHeight: 20, color: t.ink }}>
          {displayTitle(item)}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: F.regular, fontSize: 13, color: t.muted }}>
          {item.creator ? `@${item.creator} · ` : ''}
          {topic.name} · {agoTxt(item.savedAt)}
        </Text>
        {extra}
      </View>
    </Press>
  );
}

/** Three-column grid that fits any phone width. */
export function Grid({ items, width, onOpen }: { items: Item[]; width: number; onOpen: (id: number) => void }) {
  const gap = 8;
  const w = Math.floor((width - gap * 2) / 3);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: gap, rowGap: gap }}>
      {items.map((it) => (
        <Tile key={it.id} item={it} width={w} onPress={() => onOpen(it.id)} />
      ))}
    </View>
  );
}

/** Tall poster card: full cover image with the title on a dark fade, like a film poster. */
export const Poster = memo(
  function Poster({ item, onPress, width, badge, sub }: { item: Item; onPress: () => void; width: number; badge?: ReactNode; sub?: string }) {
    const t = useTheme();
    return (
      <Press onPress={onPress} scaleTo={0.96} style={{ width }}>
        <View style={{ width, aspectRatio: 2 / 3, borderRadius: 16, overflow: 'hidden', backgroundColor: t.surface }}>
          <Cover item={item} badge={false} rounded={0} style={{ width: '100%', height: '100%', aspectRatio: undefined }} />
          <Scrim id={`ps${item.id}`} from={0.3} strength={0.97} />
          {badge ? <View style={{ position: 'absolute', top: 8, right: 8 }}>{badge}</View> : null}
          <View style={{ position: 'absolute', left: 10, right: 10, bottom: 10, gap: 2 }}>
            <Text numberOfLines={3} style={{ fontFamily: F.bold, fontSize: 13.5, lineHeight: 17, color: '#fff' }}>
              {displayTitle(item)}
            </Text>
            {sub ? (
              <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 11.5, color: 'rgba(255,255,255,0.7)' }}>
                {sub}
              </Text>
            ) : null}
          </View>
        </View>
      </Press>
    );
  },
  (a, b) => a.item === b.item && a.width === b.width && a.sub === b.sub && !!a.badge === !!b.badge,
);

/** A titled, sideways-scrolling row of posters that runs to the screen edge. */
export function Shelf({ title, sub, action, onAction, items, onOpen, width = 132, badge, subFor }: { title: string; sub?: string; action?: string; onAction?: () => void; items: Item[]; onOpen: (id: number) => void; width?: number; badge?: ReactNode; subFor?: (it: Item) => string }) {
  return (
    <View style={{ gap: 12 }}>
      <Section title={title} sub={sub} action={action} onAction={onAction} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 18 }} style={{ marginHorizontal: -18 }}>
        {items.map((it) => (
          <Poster key={it.id} item={it} width={width} badge={badge} sub={subFor?.(it)} onPress={() => onOpen(it.id)} />
        ))}
      </ScrollView>
    </View>
  );
}

export function Highlight({ text, words, style }: { text: string; words: string[]; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  const ws = words.filter((w) => w.length >= 2);
  if (!ws.length) return <Text style={style}>{text}</Text>;
  const re = new RegExp(`(${ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
  const parts = text.split(re);
  return (
    <Text style={style}>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <Text key={i} style={{ backgroundColor: alpha(t.accent, 0.16), color: t.ink }}>
            {p}
          </Text>
        ) : (
          p
        ),
      )}
    </Text>
  );
}

const s = StyleSheet.create({
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  btn: { minHeight: 50, borderRadius: 999, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 18 },
  search: { minHeight: 52, borderRadius: 999, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18 },
  play: { position: 'absolute', right: 6, top: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 10 },
});
