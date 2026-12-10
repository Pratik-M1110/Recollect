// Shared building blocks styled after the prototype.
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Icon, type IconName } from './icons';
import { alpha, F, useTheme, paletteColor } from './theme';
import type { Item } from './db';
import { agoTxt, displayTitle, no4 } from './logic';
import { useStore } from './store';

/** Names and colours of your categories. */
export function useCats() {
  const t = useTheme();
  const { cats, catById, catLabel } = useStore();
  return {
    cats,
    name: catLabel,
    color: (id: string | undefined) => paletteColor(t, id ? (catById(id)?.color ?? null) : null),
  };
}

export function Eyebrow({ children, color, style }: { children: ReactNode; color?: string; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  return (
    <Text style={[{ fontFamily: F.mono, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: color ?? t.muted }, style]}>
      {children}
    </Text>
  );
}

export function H1({ children, size = 40, style }: { children: ReactNode; size?: number; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  return (
    <Text style={[{ fontFamily: F.display, fontSize: size, lineHeight: size * 1.02, letterSpacing: -size * 0.035, color: t.ink }, style]}>
      {children}
    </Text>
  );
}

export function H2({ children, style, color }: { children: ReactNode; style?: StyleProp<TextStyle>; color?: string }) {
  const t = useTheme();
  return <Text style={[{ fontFamily: F.displayBold, fontSize: 19, letterSpacing: -0.4, color: color ?? t.ink }, style]}>{children}</Text>;
}

export function Body({ children, style, muted, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; muted?: boolean; numberOfLines?: number }) {
  const t = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: muted ? t.muted : t.ink }, style]}>
      {children}
    </Text>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[{ backgroundColor: t.surface, borderColor: t.line, borderWidth: 1, borderRadius: 20, padding: 16 }, style]}>{children}</View>;
}

export function Chip({ label, count, on, onPress, onLongPress, color }: { label: string; count?: number; on?: boolean; onPress?: () => void; onLongPress?: () => void; color?: string }) {
  const t = useTheme();
  const bg = on ? (color ?? t.ink) : t.surface;
  const fg = on ? (color ? '#fff' : t.bg) : t.ink;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        s.chip,
        { backgroundColor: bg, borderColor: on ? bg : t.line, opacity: pressed ? 0.75 : 1 },
      ]}
    >
      {color && !on ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /> : null}
      <Text style={{ fontFamily: F.bodySemi, fontSize: 13, color: fg }}>{label}</Text>
      {count !== undefined ? <Text style={{ fontFamily: F.mono, fontSize: 11, color: fg, opacity: 0.65 }}>{count}</Text> : null}
    </Pressable>
  );
}

type BtnKind = 'pri' | 'ghost' | 'dark';
export function Btn({ label, icon, kind = 'pri', onPress, style, disabled }: { label: string; icon?: IconName; kind?: BtnKind; onPress?: () => void; style?: StyleProp<ViewStyle>; disabled?: boolean }) {
  const t = useTheme();
  const bg = kind === 'pri' ? t.accent : kind === 'dark' ? 'transparent' : t.surface;
  const fg = kind === 'pri' ? t.onAccent : kind === 'dark' ? '#f1f3f4' : t.ink;
  const border = kind === 'pri' ? t.accent : kind === 'dark' ? '#3a3f43' : t.line;
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.4 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }, style]}
    >
      {icon ? <Icon name={icon} size={18} color={fg} stroke={2.2} /> : null}
      <Text style={{ fontFamily: F.bodyBold, fontSize: 15, color: fg }}>{label}</Text>
    </Pressable>
  );
}

export function RoundBtn({ icon, onPress, size = 44, label }: { icon: IconName; onPress?: () => void; size?: number; label: string }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name={icon} color={t.ink} />
    </Pressable>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.surface2, borderRadius: 14, padding: 4, gap: 4 }}>
      {options.map(([k, l]) => {
        const on = k === value;
        return (
          <Pressable
            key={k}
            onPress={() => onChange(k)}
            style={{ flex: 1, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.surface : 'transparent', elevation: on ? 1 : 0 }}
          >
            <Text style={{ fontFamily: F.bodySemi, fontSize: 13, color: on ? t.ink : t.muted }}>{l}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Meter({ value, height = 10, color }: { value: number; height?: number; color?: string }) {
  const t = useTheme();
  return (
    <View style={{ height, borderRadius: height, backgroundColor: t.surface2, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height: '100%', backgroundColor: color ?? t.accent, borderRadius: height }} />
    </View>
  );
}

export function Ring({ value, size = 112, sw = 11, label, sub }: { value: number; size?: number; sw?: number; label: string; sub?: string }) {
  const t = useTheme();
  const r = (size - sw) / 2;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.surface2} strokeWidth={sw} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={t.accent}
          strokeWidth={sw}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c * Math.max(0.001, Math.min(1, value))} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={{ fontFamily: F.display, fontSize: size / 4.4, color: t.ink }}>{label}</Text>
      {sub ? <Text style={{ fontFamily: F.mono, fontSize: 10, color: t.muted }}>{sub}</Text> : null}
    </View>
  );
}

/** A "film frame" thumbnail: Instagram doesn't share a cover, so each save gets a frame tinted by its category. */
export function Thumb({ item, width, height, style, showPlay, hideNo }: { item: Item; width?: number | `${number}%`; height?: number; style?: StyleProp<ViewStyle>; showPlay?: boolean; hideNo?: boolean }) {
  const t = useTheme();
  const C = useCats();
  const cc = C.color(item.cats[0]);
  const gx = 20 + ((item.id * 23) % 55);
  const gy = 4 + ((item.id * 17) % 28);
  const gid = `g${item.id}`;
  return (
    <View style={[{ width: width ?? '100%', aspectRatio: height ? undefined : 3 / 4, height, borderRadius: 12, overflow: 'hidden', backgroundColor: '#0c0d0e' }, style]}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={`${gid}l`} x1="0" y1="0" x2="0.6" y2="1">
            <Stop offset="0" stopColor={cc} stopOpacity={0.62} />
            <Stop offset="0.78" stopColor="#0c0d0e" stopOpacity={1} />
          </LinearGradient>
          <RadialGradient id={`${gid}r`} cx={`${gx}%`} cy={`${gy + 20}%`} r="55%">
            <Stop offset="0" stopColor={cc} stopOpacity={0.75} />
            <Stop offset="1" stopColor={cc} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gid}l)`} />
        <Rect width="100%" height="100%" fill={`url(#${gid}r)`} opacity={0.6} />
      </Svg>
      {!hideNo ? <Text style={s.frameNo}>№ {no4(item.id)}</Text> : null}
      {item.opened === 0 ? <View style={[s.newDot, { backgroundColor: t.accent }]} /> : null}
      {item.done ? (
        <View style={[s.okDot, { backgroundColor: t.accent }]}>
          <Icon name="check" size={13} color={t.onAccent} stroke={3} />
        </View>
      ) : null}
      {showPlay ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Icon name="play" size={28} color="#fff" fill />
        </View>
      ) : null}
      <Text style={s.kind}>{item.kind === 'post' ? 'POST' : item.kind === 'link' ? 'LINK' : 'REEL'}</Text>
    </View>
  );
}

export function MiniRow({ item, onPress, right }: { item: Item; onPress: () => void; right?: ReactNode }) {
  const t = useTheme();
  const C = useCats();
  const cat = item.cats[0];
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.row, { backgroundColor: t.surface, borderColor: t.line, opacity: pressed ? 0.8 : 1 }]}>
      <Thumb item={item} width={50} hideNo />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={2} style={{ fontFamily: F.bodySemi, fontSize: 14, lineHeight: 18, color: t.ink }}>
          {displayTitle(item, C.cats)}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 12, color: t.muted, marginTop: 2 }}>
          {item.creator ? `@${item.creator} · ` : ''}
          {cat ? `${C.name(cat)} · ` : 'Unsorted · '}
          {agoTxt(item.savedAt)}
        </Text>
      </View>
      {right ?? <Icon name="right" size={20} color={t.muted} />}
    </Pressable>
  );
}


export function Tag({ label, color }: { label: string; color: string }) {
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: alpha(color, 0.16), borderWidth: 1, borderColor: alpha(color, 0.4) }}>
      <Text style={{ fontFamily: F.mono, fontSize: 11, color: t.ink }}>{label}</Text>
    </View>
  );
}

export function Highlight({ text, words, style }: { text: string; words: string[]; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  if (!words.length) return <Text style={style}>{text}</Text>;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
  const parts = text.split(re);
  return (
    <Text style={style}>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <Text key={i} style={{ backgroundColor: alpha(t.accent, 0.28) }}>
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
  chip: { height: 38, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  btn: { minHeight: 48, borderRadius: 14, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 18 },
  frameNo: { position: 'absolute', left: 7, top: 6, fontFamily: F.mono, fontSize: 10, color: 'rgba(255,255,255,0.85)' },
  kind: { position: 'absolute', right: 6, bottom: 5, fontFamily: F.mono, fontSize: 9, color: '#fff', backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, overflow: 'hidden' },
  newDot: { position: 'absolute', right: 7, top: 7, width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: 'rgba(255,255,255,0.25)' },
  okDot: { position: 'absolute', left: 6, bottom: 5, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 10 },
});

/** "+ New" chip that turns into a text box; creates a category and hands back its id. */
export function NewCategoryChip({ onCreated, onStart }: { onCreated: (id: string) => void; onStart?: () => void }) {
  const t = useTheme();
  const { addCategory } = useStore();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const submit = async () => {
    const n = name.trim();
    setEditing(false);
    setName('');
    if (n) onCreated(await addCategory(n));
  };
  if (!editing) {
    return (
      <Pressable
        onPress={() => {
          onStart?.();
          setEditing(true);
        }}
        style={({ pressed }) => [s.chip, { borderColor: t.line, borderStyle: 'dashed', opacity: pressed ? 0.7 : 1 }]}>
        <Icon name="plus" size={16} color={t.muted} />
        <Text style={{ fontFamily: F.bodySemi, fontSize: 13, color: t.muted }}>New</Text>
      </Pressable>
    );
  }
  return (
    <View style={[s.chip, { borderColor: t.accent, paddingRight: 6, backgroundColor: t.surface }]}>
      <TextInput
        value={name}
        onChangeText={setName}
        autoFocus
        placeholder="Category name"
        placeholderTextColor={t.muted}
        onSubmitEditing={submit}
        onBlur={submit}
        returnKeyType="done"
        style={{ minWidth: 110, fontFamily: F.bodySemi, fontSize: 13, color: t.ink, paddingVertical: 0 }}
      />
    </View>
  );
}
