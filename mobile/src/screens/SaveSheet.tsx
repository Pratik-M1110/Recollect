// The card shown right after sharing from Instagram: "Saved ✓". It closes by itself after a
// few seconds and you're back in Instagram. Recollect picks the topic once it has read the
// caption; tap a topic or start a note and the card waits for you instead.
import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store';
import { alpha, F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Btn, Chip } from '../ui';
import { agoTxt, captionLine } from '../logic';
import { ALL_TOPICS } from '../topics';

const AUTO_CLOSE_MS = 3500;

export function SaveSheet() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { sheet, setSheet, byId, update, setTopics, showToast } = useStore();
  const item = sheet ? byId(sheet.itemId) : undefined;
  const [picked, setPicked] = useState<string[] | null>(null);
  const [note, setNote] = useState('');
  const [holding, setHolding] = useState(false);
  const progress = useRef(new Animated.Value(1)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const finish = async (leaveApp: boolean) => {
    if (!item || !sheet) return;
    if (timer.current) clearTimeout(timer.current);
    Keyboard.dismiss();
    if (picked) await setTopics(item.id, picked);
    if (note.trim()) await update(item.id, { note: item.note ? item.note + '\n' + note.trim() : note.trim() });
    setSheet(null);
    if (leaveApp && sheet.fromShare) BackHandler.exitApp(); // back to Instagram
    else if (!sheet.existed) showToast('Saved');
  };

  useEffect(() => {
    setPicked(null);
    setNote('');
    setHolding(false);
    progress.setValue(1);
  }, [sheet?.itemId, progress]);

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
  const shown = picked ?? item.cats.filter((c) => c !== 'other');
  const toggle = (k: string) => {
    hold();
    setPicked(shown.includes(k) ? shown.filter((c) => c !== k) : [...shown, k]);
  };
  const capLine = captionLine(item.caption);

  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(15,23,42,0.45)' }]} onPress={() => finish(true)} />
      <View style={[st.sheet, { backgroundColor: t.surface, paddingBottom: 20 + insets.bottom }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={[st.ok, { backgroundColor: alpha(t.ok, 0.14) }]}>
            <Icon name="check" color={t.ok} stroke={2.6} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.heavy, fontSize: 22, color: t.ink }}>{sheet.existed ? 'Already saved' : 'Saved'}</Text>
            <Text numberOfLines={1} style={{ fontFamily: F.regular, fontSize: 14, color: t.muted }}>
              {sheet.existed ? `You saved this ${agoTxt(item.savedAt)} · moved to Newly added` : item.title || capLine || 'Stored on your phone'}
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

        <Text style={{ fontFamily: F.semi, fontSize: 14, color: t.ink2 }}>Topic (optional, Recollect picks one otherwise)</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
          {ALL_TOPICS.filter((x) => x.id !== 'other').map((x) => (
            <Chip key={x.id} emoji={x.emoji} label={x.name} on={shown.includes(x.id)} onPress={() => toggle(x.id)} />
          ))}
        </ScrollView>

        <TextInput
          value={note}
          onChangeText={setNote}
          onFocus={hold}
          placeholder="Add a note you'll search for later"
          placeholderTextColor={t.muted}
          style={[st.note, { backgroundColor: t.bg, borderColor: t.line, color: t.ink }]}
        />

        {!sheet.existed ? (
          <Text style={{ fontFamily: F.medium, fontSize: 13, lineHeight: 18, color: t.muted }}>
            Safe to go back now. {item.thumb ? '' : 'The cover, caption and topic fill in by themselves, now or the next time you open Recollect.'}
          </Text>
        ) : null}
        <Btn label={holding ? 'Done' : 'Back to Instagram'} onPress={() => finish(true)} />
        {sheet.fromShare ? (
          <Pressable onPress={() => finish(false)} hitSlop={8} style={{ alignItems: 'center', minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ fontFamily: F.semi, fontSize: 14, color: t.accent }}>Stay in Recollect</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingTop: 20, gap: 14 },
  ok: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  ticker: { height: 4, borderRadius: 2, overflow: 'hidden' },
  note: { minHeight: 48, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, fontFamily: F.regular, fontSize: 15 },
});
