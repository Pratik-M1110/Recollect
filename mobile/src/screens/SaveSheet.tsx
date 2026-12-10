// The card shown right after sharing from Instagram: "Saved âœ“ № 0012".
// It closes by itself after a few seconds and you're back in Instagram.
// Tap a category or start typing a note and it waits for you instead.
import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store';
import { alpha, F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Btn, Chip, Eyebrow, useCats, NewCategoryChip } from '../ui';
import { agoTxt, captionLine, guessFor, no4 } from '../logic';

const AUTO_CLOSE_MS = 3500;

export function SaveSheet() {
  const t = useTheme();
  const C = useCats();
  const insets = useSafeAreaInsets();
  const { sheet, setSheet, byId, items, update, showToast } = useStore();
  const item = sheet ? byId(sheet.itemId) : undefined;
  const [picked, setPicked] = useState<string[] | null>(null);
  const [note, setNote] = useState('');
  const [holding, setHolding] = useState(false);
  const progress = useRef(new Animated.Value(1)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const guess = item ? guessFor(item, items, C.cats) : null;
  const shownCats: string[] = picked ?? (item?.cats.length ? item.cats : guess ? [guess.cat] : []);

  const finish = async (leaveApp: boolean) => {
    if (!item || !sheet) return;
    if (timer.current) clearTimeout(timer.current);
    Keyboard.dismiss();
    const patch: Parameters<typeof update>[1] = {};
    if (picked) {
      patch.cats = picked;
      patch.sorted = picked.length > 0;
      patch.filedBy = picked.length ? 'you' : '';
    } else if (!sheet.existed && guess?.strong) {
      // creator seen twice in the same category → file silently
      patch.cats = [guess.cat];
      patch.sorted = true;
      patch.filedBy = guess.why;
    }
    if (note.trim()) patch.note = item.note ? item.note + '\n' + note.trim() : note.trim();
    if (Object.keys(patch).length) await update(item.id, patch);
    setSheet(null);
    if (leaveApp && sheet.fromShare) {
      BackHandler.exitApp(); // back to Instagram
    } else if (!sheet.existed) {
      showToast(`Saved as № ${no4(item.id)}${patch.cats?.length ? ` · ${C.name(patch.cats[0])}` : ''}`, 'check');
    }
  };

  // reset per sheet
  useEffect(() => {
    setPicked(null);
    setNote('');
    setHolding(false);
    progress.setValue(1);
  }, [sheet?.itemId, progress]);

  // countdown
  useEffect(() => {
    if (!sheet || holding) {
      progress.stopAnimation();
      if (timer.current) clearTimeout(timer.current);
      return;
    }
    Animated.timing(progress, { toValue: 0, duration: AUTO_CLOSE_MS, easing: Easing.linear, useNativeDriver: false }).start();
    timer.current = setTimeout(() => finish(true), AUTO_CLOSE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet?.itemId, holding]);

  if (!sheet || !item) return null;

  const hold = () => setHolding(true);
  const toggle = (k: string) => {
    hold();
    const base = picked ?? shownCats;
    setPicked(base.includes(k) ? base.filter((c) => c !== k) : [...base, k]);
  };
  const capLine = captionLine(item.caption);

  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.55)' }]} onPress={() => finish(true)} />
      <View style={[st.sheet, { backgroundColor: t.bg, borderColor: t.line, paddingBottom: 22 + insets.bottom }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <Eyebrow>{sheet.existed ? `Already saved ${agoTxt(item.savedAt)}` : 'Saved to Recollect'}</Eyebrow>
            <Text style={[st.no, { color: t.ink }]}>№ {no4(item.id)}</Text>
          </View>
          <View style={[st.okBadge, { backgroundColor: alpha(t.ok, 0.18) }]}>
            <Icon name="check" color={t.ok} stroke={2.6} />
          </View>
        </View>

        <View style={[st.row, { backgroundColor: t.surface, borderColor: t.line }]}>
          <Icon name="link" color={t.muted} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={2} style={{ fontFamily: F.bodySemi, fontSize: 14, color: t.ink }}>
              {item.title || capLine || (item.enriched === 0 ? 'Reading the reel…' : `Instagram ${item.kind}`)}
            </Text>
            <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 12, color: t.muted }}>
              {item.creator ? `@${item.creator} · ` : ''}
              {shownCats.length
                ? `${picked ? 'filed under' : guess && !item.cats.length ? 'looks like' : 'in'} ${shownCats.map((c) => C.name(c)).join(' + ')}`
                : 'goes to Quick sort'}
            </Text>
          </View>
        </View>

        <View style={[st.ticker, { backgroundColor: t.surface2 }]}>
          <Animated.View
            style={{
              height: '100%',
              backgroundColor: holding ? t.muted : t.accent,
              width: holding ? '100%' : progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
              opacity: holding ? 0.25 : 1,
            }}
          />
        </View>

        <Eyebrow>{shownCats.length ? 'Wrong? Change it' : 'Pick a category (optional)'}</Eyebrow>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {C.cats.map(({ id: k }) => (
            <Chip key={k} label={C.name(k)} color={C.color(k)} on={shownCats.includes(k)} onPress={() => toggle(k)} />
          ))}
          <NewCategoryChip
            onStart={hold}
            onCreated={(id) => {
              hold();
              setPicked([...(picked ?? shownCats), id]);
            }}
          />
        </View>

        <TextInput
          value={note}
          onChangeText={setNote}
          onFocus={hold}
          placeholder="Add a note you'll search for later"
          placeholderTextColor={t.muted}
          style={[st.note, { backgroundColor: t.surface, borderColor: t.line, color: t.ink }]}
        />

        <Btn label={holding ? 'Done' : 'Back to Instagram'} onPress={() => finish(true)} />
        {sheet.fromShare ? (
          <Pressable onPress={() => finish(false)} hitSlop={8} style={{ alignItems: 'center', paddingVertical: 4 }}>
            <Text style={{ fontFamily: F.bodySemi, fontSize: 13, color: t.muted }}>Stay in Recollect</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1, padding: 18, paddingTop: 20, gap: 14 },
  no: { fontFamily: F.display, fontSize: 30, letterSpacing: -1 },
  okBadge: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 1, padding: 12 },
  ticker: { height: 4, borderRadius: 2, overflow: 'hidden' },
  note: { height: 48, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, fontFamily: F.body, fontSize: 14 },
});
