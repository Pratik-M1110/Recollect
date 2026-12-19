// Shared building blocks: bold dark editorial, big covers, white type, touch targets ≥ 44px.
import { Children, memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Icon, type IconName } from './icons';
import { alpha, F, softFor, useTheme } from './theme';
import type { Item } from './db';
import { agoTxt, displayTitle, headline } from './logic';
import { tintFor, topicById } from './topics';
import { wantThumb } from './thumbs';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A tappable surface that gives a quick spring "squeeze" on touch (runs on the native thread). */
export function Press({ children, onPress, onLongPress, style, scaleTo = 0.96, disabled, hitSlop, label, tilt = 0 }: { children: ReactNode; onPress?: () => void; onLongPress?: () => void; style?: StyleProp<ViewStyle>; scaleTo?: number; disabled?: boolean; hitSlop?: number; label?: string; tilt?: number }) {
  const v = useRef(new Animated.Value(1)).current;
  // With tilt, the card leans toward where the finger presses, like pressing into a real card.
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const size = useRef({ w: 1, h: 1 });
  const lean = (x: number, y: number) => {
    Animated.spring(tx, { toValue: x, useNativeDriver: true, speed: 30, bounciness: x === 0 ? 8 : 0 }).start();
    Animated.spring(ty, { toValue: y, useNativeDriver: true, speed: 30, bounciness: y === 0 ? 8 : 0 }).start();
  };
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
      onLayout={tilt ? (e) => (size.current = { w: e.nativeEvent.layout.width || 1, h: e.nativeEvent.layout.height || 1 }) : undefined}
      onPressIn={(e) => {
        to(scaleTo);
        if (tilt) {
          const { locationX, locationY } = e.nativeEvent;
          lean(Math.max(-1, Math.min(1, (locationX / size.current.w - 0.5) * 2)), Math.max(-1, Math.min(1, (0.5 - locationY / size.current.h) * 2)));
        }
      }}
      onPressOut={() => {
        to(1);
        if (tilt) lean(0, 0);
      }}
      style={[
        style,
        {
          transform: tilt
            ? [
                { perspective: 800 },
                { scale: v },
                { rotateY: tx.interpolate({ inputRange: [-1, 1], outputRange: [`${-tilt}deg`, `${tilt}deg`] }) },
                { rotateX: ty.interpolate({ inputRange: [-1, 1], outputRange: [`${-tilt}deg`, `${tilt}deg`] }) },
              ]
            : [{ scale: v }],
        },
      ]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Old colour-glow background; the dark editorial look uses a plain near-black page. */
/**
 * One switch for every decorative loop (twinkling stars, shooting star, pulsing dots). The app turns
 * it off when it's in the background, on screens where they can't be seen, and after a while
 * without a touch, so the phone isn't redrawing for nothing and the battery lasts.
 */
let ambientOn = true;
const ambientSubs = new Set<(on: boolean) => void>();
export function setAmbient(on: boolean) {
  if (on === ambientOn) return;
  ambientOn = on;
  ambientSubs.forEach((f) => f(on));
}
/** Runs a looping animation only while the ambient switch is on. */
function useAmbientLoop(make: () => Animated.CompositeAnimation, delay = 0) {
  useEffect(() => {
    let anim: Animated.CompositeAnimation | null = null;
    let t: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      if (anim || t) return;
      t = setTimeout(() => {
        t = undefined;
        anim = make();
        anim.start();
      }, delay);
    };
    const stop = () => {
      if (t) clearTimeout(t);
      t = undefined;
      anim?.stop();
      anim = null;
    };
    const sub = (on: boolean) => (on ? start() : stop());
    ambientSubs.add(sub);
    if (ambientOn) start();
    return () => {
      ambientSubs.delete(sub);
      stop();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

// A fixed pseudo-random sequence, so the sky looks the same every time the app opens.
function seeded(n: number) {
  let x = 20261219;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    out.push(x / 0x7fffffff);
  }
  return out;
}
const R = seeded(400);
type Star = { x: number; y: number; r: number; o: number };
const stars = (from: number, n: number, rMin: number, rMax: number, oMin: number, oMax: number): Star[] =>
  Array.from({ length: n }, (_, i) => {
    const k = from + i * 4;
    return { x: R[k] * 100, y: R[k + 1] * 100, r: rMin + R[k + 2] * (rMax - rMin), o: oMin + R[k + 3] * (oMax - oMin) };
  });
const DUST = stars(0, 70, 0.5, 1.1, 0.18, 0.45);
const TWINKLE_A = stars(280, 14, 1.1, 1.7, 0.6, 0.95);
const TWINKLE_B = stars(336, 14, 1.1, 1.7, 0.6, 0.95);
const BRIGHT = stars(392, 2, 1.8, 2.2, 0.9, 1);

function Sky({ list, w, h, glow }: { list: Star[]; w: number; h: number; glow?: boolean }) {
  return (
    <View style={StyleSheet.absoluteFill}>
      {list.map((p, i) => {
        const cx = (p.x / 100) * w;
        const cy = (p.y / 100) * h;
        return (
          <View key={i} style={{ position: 'absolute', left: cx - p.r * 5, top: cy - p.r * 5, width: p.r * 10, height: p.r * 10, alignItems: 'center', justifyContent: 'center' }}>
            {glow ? <View style={{ position: 'absolute', width: p.r * 7, height: p.r * 7, borderRadius: p.r * 3.5, backgroundColor: 'rgba(207,224,255,0.16)' }} /> : null}
            {glow ? <View style={{ position: 'absolute', width: p.r * 4, height: p.r * 4, borderRadius: p.r * 2, backgroundColor: 'rgba(207,224,255,0.22)' }} /> : null}
            <View style={{ width: p.r * 2, height: p.r * 2, borderRadius: p.r, backgroundColor: glow ? '#ffffff' : '#dfe8ff', opacity: glow ? 1 : p.o }} />
          </View>
        );
      })}
    </View>
  );
}

/** Loops opacity between two values, starting after a delay, for a set of stars. */
function useTwinkle(ms: number, delay: number) {
  const v = useRef(new Animated.Value(0)).current;
  useAmbientLoop(() => {
    const ease = Easing.inOut(Easing.sin);
    return Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: ms, easing: ease, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: ms, easing: ease, useNativeDriver: true }),
      ]),
    );
  }, delay);
  return v;
}

/** Now and then, a thin streak of light crosses the top of the sky. */
function ShootingStar({ w, h }: { w: number; h: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useAmbientLoop(() => {
    v.setValue(0);
    return Animated.loop(
      Animated.sequence([
        Animated.delay(7000),
        Animated.timing(v, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
        Animated.delay(9000),
      ]),
    );
  });
  const len = w * 0.28;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: w * 0.55,
        top: h * 0.06,
        width: len,
        height: 2,
        opacity: v.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 0.8, 0] }),
        transform: [
          { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, -w * 0.45] }) },
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, h * 0.12] }) },
          { rotate: '-28deg' },
        ],
      }}
    >
      <View style={{ flexDirection: 'row', height: 2 }}>
        <View style={{ width: len * 0.25, height: 2, borderRadius: 1, backgroundColor: '#ffffff' }} />
        <View style={{ width: len * 0.35, height: 1.5, marginTop: 0.25, backgroundColor: 'rgba(200,215,255,0.55)' }} />
        <View style={{ width: len * 0.4, height: 1, marginTop: 0.5, backgroundColor: 'rgba(160,185,255,0.2)' }} />
      </View>
    </Animated.View>
  );
}

/** The app's backdrop: a faint night sky. Your saves as stars: a few twinkle, and now and then one shoots past. */
/** How far Home is scrolled: the sky's layers drift with it at different depths. */
export const skyScroll = new Animated.Value(0);
const depth = (h: number, k: number) => ({
  transform: [{ translateY: skyScroll.interpolate({ inputRange: [0, 4000], outputRange: [0, -h * k], extrapolate: 'clamp' }) }],
});

export const Aurora = memo(function Aurora() {
  const { width: w, height: win } = useWindowDimensions();
  const h = win * 1.5;
  const a = useTwinkle(2600, 0);
  const b = useTwinkle(3400, 1300);
  const c = useTwinkle(4200, 600);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, depth(win, 0.12)]}>
        <Sky list={DUST} w={w} h={h} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, depth(win, 0.24), { opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.85] }) }]}>
        <Sky list={TWINKLE_A} w={w} h={h} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, depth(win, 0.24), { opacity: b.interpolate({ inputRange: [0, 1], outputRange: [0.85, 0.15] }) }]}>
        <Sky list={TWINKLE_B} w={w} h={h} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, depth(win, 0.36), { opacity: c.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) }]}>
        <Sky list={BRIGHT} w={w} h={h} glow />
      </Animated.View>
      <ShootingStar w={w} h={win} />
    </View>
  );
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
    borderTopColor: 'rgba(255,255,255,0.14)',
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
  const bg = kind === 'pri' ? '#ffffff' : kind === 'soft' ? t.accentSoft : t.glass;
  const fg = kind === 'pri' ? '#0b0b0d' : kind === 'soft' ? t.accent : t.ink;
  return (
    <Press disabled={disabled} onPress={onPress} scaleTo={0.97} style={[s.btn, { backgroundColor: bg, borderColor: kind === 'ghost' ? t.glassLine : bg, opacity: disabled ? 0.4 : 1, overflow: 'hidden' }, style]}>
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

// A shared heartbeat for the "new" dots: a ring that grows and fades every 1.8 s.
const pulseV = new Animated.Value(0);
let pulseWanted = false;
let pulseLoop: Animated.CompositeAnimation | null = null;
function runPulse(on: boolean) {
  if (on && pulseWanted && !pulseLoop) {
    pulseV.setValue(0);
    pulseLoop = Animated.loop(Animated.timing(pulseV, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    pulseLoop.start();
  } else if (!on && pulseLoop) {
    pulseLoop.stop();
    pulseLoop = null;
  }
}
ambientSubs.add(runPulse);
function startPulse() {
  pulseWanted = true;
  runPulse(ambientOn);
}

/** A small glowing dot with a soft ring that breathes: marks a reel you haven't watched yet. */
export function NewDot({ color = '#7cf0c5', size = 8 }: { color?: string; size?: number }) {
  useEffect(startPulse, []);
  return (
    <View style={{ width: size * 3, height: size * 3, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: size * 3,
          height: size * 3,
          borderRadius: size * 1.5,
          backgroundColor: color,
          opacity: pulseV.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
          transform: [{ scale: pulseV.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) }],
        }}
      />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
}

/**
 * A topic drawn as a constellation: each star is a share of its reels. Stars you've watched light
 * up one by one when it appears, the next one to light pulses, and a finished topic glows blue.
 */
export function Constellation({ id, frac, w, h, n = 8 }: { id: string; frac: number; w: number; h: number; n?: number }) {
  const pts = useMemo(() => {
    let x = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 97) & 0x7fffffff;
    const rnd = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    return Array.from({ length: n }, (_, i) => ({
      x: w * (0.08 + (0.84 * i) / (n - 1)) + (rnd() - 0.5) * w * 0.06,
      y: h * (0.15 + rnd() * 0.7),
    }));
  }, [id, n, w, h]);
  const done = frac >= 1;
  const lit = done ? n : frac > 0 ? Math.max(1, Math.floor(frac * n)) : 0;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    if (!lit) return;
    let k = 0;
    let iv: ReturnType<typeof setInterval> | undefined;
    const t = setTimeout(() => {
      iv = setInterval(() => {
        k++;
        setShown(k);
        if (k >= lit && iv) clearInterval(iv);
      }, 140);
    }, 500);
    return () => {
      clearTimeout(t);
      if (iv) clearInterval(iv);
    };
  }, [lit]);
  useEffect(startPulse, []);
  const lineOn = done ? '#9fc0ff' : '#ffffff';
  const next = shown >= lit && lit < n ? pts[lit] : null;
  return (
    <View style={{ width: w, height: h }}>
      <Svg width={w} height={h}>
        <Defs>
          <RadialGradient id={`cg${id}`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={done ? '#9fc0ff' : '#dfe8ff'} stopOpacity={0.7} />
            <Stop offset="1" stopColor={done ? '#9fc0ff' : '#dfe8ff'} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        {pts.slice(1).map((p, i) => {
          const on = i + 1 < shown;
          return (
            <Line
              key={`l${i}`}
              x1={pts[i].x}
              y1={pts[i].y}
              x2={p.x}
              y2={p.y}
              stroke={on ? lineOn : '#ffffff'}
              strokeOpacity={on ? (done ? 0.8 : 0.5) : 0.12}
              strokeWidth={on ? 1.2 : 1}
              strokeDasharray={on ? undefined : '2 3'}
            />
          );
        })}
        {pts.map((p, i) =>
          i < shown ? (
            <Circle key={`g${i}`} cx={p.x} cy={p.y} r={7} fill={`url(#cg${id})`} />
          ) : null,
        )}
        {pts.map((p, i) => (
          <Circle key={`s${i}`} cx={p.x} cy={p.y} r={i < shown ? 2 : 1.4} fill="#ffffff" opacity={i < shown ? 1 : 0.25} />
        ))}
      </Svg>
      {next ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: next.x - 9,
            top: next.y - 9,
            width: 18,
            height: 18,
            borderRadius: 9,
            borderWidth: 1.2,
            borderColor: '#ffffff',
            opacity: pulseV.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
            transform: [{ scale: pulseV.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.3] }) }],
          }}
        />
      ) : null}
    </View>
  );
}

/** A topic as a glass tile: how many are new, its constellation of progress, its name and count. */
export function TopicTile({ id, emoji, name, n, done, w, h, onPress }: { id: string; emoji: string; name: string; n: number; done: number; w: number; h: number; onPress: () => void }) {
  const t = useTheme();
  return (
    <GlowCard id={`topic-${id}`} tint="" label={name} onPress={onPress} scaleTo={0.95} style={{ width: w, height: h, padding: 14, justifyContent: 'space-between' }}>
      <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.06)' }}>
        <Text style={{ fontSize: 13 }}>{emoji}</Text>
        <Text style={{ fontFamily: F.semi, fontSize: 11.5, color: 'rgba(255,255,255,0.85)' }}>{n - done > 0 ? `${n - done} new` : 'All seen'}</Text>
      </View>
      {/* How much of this topic you have seen, as a constellation that lights up */}
      <Constellation id={id} frac={done / Math.max(1, n)} w={w - 28} h={Math.round(h * 0.3)} />
      <View style={{ gap: 4 }}>
        <Text numberOfLines={2} style={{ fontFamily: F.heavy, fontSize: 16, lineHeight: 20, letterSpacing: -0.2, color: '#fff' }}>
          {name}
        </Text>
        <Text style={{ fontFamily: F.medium, fontSize: 11.5, color: t.muted }}>{done >= n ? 'Complete ✦' : `${done} of ${n} seen`}</Text>
      </View>
    </GlowCard>
  );
}

/** A number that counts up from zero with an ease-out, once, when it first shows. */
export function CountUp({ to, style, ms = 1100 }: { to: number; style?: StyleProp<TextStyle>; ms?: number }) {
  const [n, setN] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = Date.now();
    const a = from.current;
    let raf = 0;
    const step = () => {
      const p = Math.min(1, (Date.now() - start) / ms);
      const v = Math.round(a + (to - a) * (1 - Math.pow(1 - p, 3)));
      setN(v);
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = to;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <Text style={style}>{n}</Text>;
}

/** A thin progress bar that fills from the left when it appears. */
export function Fill({ value, color, delay = 0 }: { value: number; color: string; delay?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: Math.max(0.02, Math.min(1, value)), duration: 900, delay: 300 + delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, value, delay]);
  return (
    <View style={{ height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
      <Animated.View style={{ height: 3, borderRadius: 2, backgroundColor: color, transformOrigin: 'left', transform: [{ scaleX: v }] }} />
    </View>
  );
}

/**
 * Home's card style: a dark card with a thin edge, a soft glow of one accent colour from a
 * corner, and an emoji as a faint watermark. Pass onPress to make it a button.
 */
export function GlowCard({
  id,
  tint,
  watermark,
  corner = 'tl',
  markSize = 92,
  style,
  onPress,
  label,
  scaleTo = 0.97,
  children,
}: {
  id: string;
  tint: string;
  watermark?: string;
  corner?: 'tl' | 'tr';
  markSize?: number;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  label?: string;
  scaleTo?: number;
  children?: ReactNode;
}) {
  const t = useTheme();
  const box: StyleProp<ViewStyle> = [{ borderRadius: 22, overflow: 'hidden', backgroundColor: t.surface, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)', borderTopColor: 'rgba(255,255,255,0.14)' }, style];
  void tint;
  void id;
  void corner;
  void watermark;
  void markSize;
  const art = (
    <>
    </>
  );
  if (!onPress)
    return (
      <View style={box}>
        {art}
        {children}
      </View>
    );
  return (
    <Press
      label={label}
      onPress={onPress}
      scaleTo={scaleTo}
      tilt={7}
      style={box}
    >
      {art}
      {children}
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
      <Press onPress={onPress} scaleTo={0.95} tilt={6} style={{ width }}>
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
    <Press onPress={onPress} scaleTo={0.98} tilt={4} style={[s.row, glass(t, 16)]}>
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
  function Poster({ item, onPress, width, badge, sub, fresh }: { item: Item; onPress: () => void; width: number; badge?: ReactNode; sub?: string; fresh?: boolean }) {
    const tp = topicById(item.cats[0] ?? 'other');
    // No cover picture: the topic's colour and emoji, and the title in big type.
    return (
      <GlowCard id={`ps${item.id}`} tint={tintFor(tp.id)} watermark={tp.emoji} markSize={Math.round(width * 0.62)} onPress={onPress} scaleTo={0.95} style={{ width, height: Math.round(width * 1.42), padding: 12, justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 13 }}>{tp.emoji}</Text>
          </View>
          {badge}
        </View>
        <View style={{ gap: 6 }}>
          <Text numberOfLines={3} style={{ fontFamily: F.bold, fontSize: 15, lineHeight: 19, letterSpacing: -0.3, color: '#fff' }}>
            {headline(item)}
          </Text>
          {sub || fresh ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: fresh ? -5 : 0 }}>
              {fresh ? <NewDot size={6} /> : null}
              <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: F.medium, fontSize: 11, letterSpacing: 0.3, color: fresh ? '#7cf0c5' : 'rgba(255,255,255,0.45)' }}>
                {fresh ? (sub ? `New · ${sub}` : 'New') : sub}
              </Text>
            </View>
          ) : null}
        </View>
      </GlowCard>
    );
  },
  (a, b) => a.item === b.item && a.width === b.width && a.sub === b.sub && !!a.badge === !!b.badge && a.fresh === b.fresh,
);

/**
 * A sideways row in 3D, like a deck of cards: the front card sits flat, the ones coming up on
 * the right turn away and shrink, and the ones you pass slide back under the next one and fade.
 * Each card that snaps to the front gives a light tick.
 */
export function Deck({ itemW, gap = 12, onIndex, children }: { itemW: number; gap?: number; onIndex?: (i: number) => void; children: ReactNode }) {
  const tilt = useRef(new Animated.Value(0)).current;
  const step = itemW + gap;
  const last = useRef(0);
  const prev = useRef({ x: 0, t: 0 });
  const kids = Children.toArray(children);
  const aim = useRef(0);
  const settle = () => {
    aim.current = 0;
    Animated.spring(tilt, { toValue: 0, friction: 5, tension: 60, useNativeDriver: true }).start();
  };
  const lean = {
    transform: [{ perspective: 700 }, { rotateY: tilt.interpolate({ inputRange: [-1, 1], outputRange: ['16deg', '-16deg'] }) }],
  };
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={step}
      decelerationRate="fast"
      contentContainerStyle={{ paddingHorizontal: 18, paddingVertical: 6, gap }}
      style={{ marginHorizontal: -18 }}
      scrollEventThrottle={16}
      onScroll={(e) => {
        const x = e.nativeEvent.contentOffset.x;
        const now = Date.now();
        const dt = Math.max(1, now - prev.current.t);
        const v = dt > 120 ? 0 : (x - prev.current.x) / dt;
        prev.current = { x, t: now };
        const target = Math.round(Math.max(-1, Math.min(1, v / 2.2)) * 8) / 8;
        if (target !== aim.current) {
          aim.current = target;
          Animated.spring(tilt, { toValue: target, speed: 40, bounciness: 0, useNativeDriver: true }).start();
        }
        const i = Math.max(0, Math.min(kids.length - 1, Math.round(x / step)));
        if (i !== last.current) {
          last.current = i;
          onIndex?.(i);
        }
      }}
      onScrollEndDrag={settle}
      onMomentumScrollEnd={settle}
    >
      {kids.map((c, i) => (
        <Animated.View key={i} style={[{ width: itemW }, lean]}>
          {c}
        </Animated.View>
      ))}
    </ScrollView>
  );
}

/** Rises and tilts into place when it first appears; i staggers a page's sections one after another. */
export function Rise({ i = 0, children, style }: { i?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: 1, delay: 70 * i, friction: 9, tension: 48, useNativeDriver: true }).start();
  }, [v, i]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1] }),
          transform: [
            { perspective: 1000 },
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [46, 0] }) },
            { rotateX: v.interpolate({ inputRange: [0, 1], outputRange: ['24deg', '0deg'] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** A column whose sections rise into place one after another. */
export function Stagger({ gap, children }: { gap: number; children: ReactNode }) {
  return (
    <View style={{ gap }}>
      {Children.toArray(children).map((c, i) => (
        <Rise key={(c as { key?: string }).key ?? i} i={i}>
          {c}
        </Rise>
      ))}
    </View>
  );
}

/** A titled row of reel cards in a 3D deck that runs to the screen edge. */
export function Shelf({ title, sub, action, onAction, items, onOpen, width = 132, badge, subFor, isFresh }: { title: string; sub?: string; action?: string; onAction?: () => void; items: Item[]; onOpen: (id: number) => void; width?: number; badge?: ReactNode; subFor?: (it: Item) => string; isFresh?: (it: Item) => boolean }) {
  return (
    <View style={{ gap: 12 }}>
      <Section title={title} sub={sub} action={action} onAction={onAction} />
      <Deck itemW={width}>
        {items.map((it) => (
          <Poster key={it.id} item={it} width={width} badge={badge} sub={subFor?.(it)} fresh={isFresh?.(it)} onPress={() => onOpen(it.id)} />
        ))}
      </Deck>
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
