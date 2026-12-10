import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useStore } from '../store';
import { alpha, F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Body, Btn, Card, Eyebrow, H1, Meter, Thumb, useCats, NewCategoryChip } from '../ui';
import { Embed } from '../embed';
import { agoTxt, catCounts, guessFor, learnedCreators } from '../logic';

export function Sort() {
  const t = useTheme();
  const C = useCats();
  const { height } = useWindowDimensions();
  const { items, update, setTab, showToast } = useStore();
  const inbox = useMemo(() => items.filter((i) => !i.sorted).sort((a, b) => b.savedAt - a.savedAt), [items]);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [filedNow, setFiledNow] = useState(0);
  const queue = inbox.filter((i) => !skipped.includes(i.id));
  const cur = queue[0];
  const total = filedNow + queue.length + skipped.filter((id) => inbox.some((i) => i.id === id)).length;

  if (!cur) {
    const counts = catCounts(items);
    const learned = learnedCreators(items);
    return (
      <View style={{ gap: 18 }}>
        <View>
          <Eyebrow>Inbox</Eyebrow>
          <H1 style={{ marginTop: 8 }}>All sorted.</H1>
        </View>
        <Card style={{ gap: 14 }}>
          <View style={[st.badge, { backgroundColor: alpha(t.ok, 0.18) }]}>
            <Icon name="check" color={t.ok} stroke={2.4} />
          </View>
          <Text style={[st.big, { color: t.ink }]}>
            {filedNow}
            <Text style={{ fontFamily: F.bodySemi, fontSize: 15, color: t.muted }}> filed just now</Text>
          </Text>
          <Body muted>
            {skipped.length
              ? `You skipped ${skipped.length}. Skipped reels stay searchable by creator, caption and date, so nothing is lost.`
              : 'Every save has a home. New shares that Recollect is unsure about will wait here.'}
          </Body>
        </Card>
        {learned > 0 ? (
          <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Icon name="spark" color={t.accent} />
            <Body style={{ flex: 1 }}>
              Recollect knows {learned} creator{learned > 1 ? 's' : ''}. Their next reels file themselves.
            </Body>
          </Card>
        ) : null}
        <Card style={{ gap: 10 }}>
          <Eyebrow>Your categories</Eyebrow>
          {C.cats.map(({ id: k }) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.color(k) }} />
              <Text style={{ flex: 1, fontFamily: F.bodyMed, fontSize: 14, color: t.ink }}>{C.name(k)}</Text>
              <Text style={{ fontFamily: F.mono, fontSize: 12, color: t.muted }}>{counts[k]}</Text>
            </View>
          ))}
        </Card>
        {skipped.length ? <Btn kind="ghost" label="Go through skipped again" onPress={() => setSkipped([])} /> : null}
        <Btn kind="ghost" label="Back to Library" onPress={() => setTab('library')} />
      </View>
    );
  }

  const guess = guessFor(cur, items, C.cats);
  const file = async (k: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await update(cur.id, { cats: [k], sorted: true, filedBy: 'you' });
    setFiledNow((n) => n + 1);
    if (queue.length === 1) showToast(`Inbox zero. ${filedNow + 1} filed.`, 'check');
  };
  const embedH = Math.max(320, Math.min(520, height * 0.5));

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View>
          <Eyebrow>Inbox · unsure reels only</Eyebrow>
          <H1 style={{ marginTop: 8 }}>Quick sort</H1>
        </View>
        <Eyebrow style={{ paddingBottom: 6 }}>
          {filedNow + 1} / {Math.max(total, 1)}
        </Eyebrow>
      </View>
      <Meter value={filedNow / Math.max(total, 1)} height={5} />

      {cur.shortcode ? <Embed key={cur.id} item={cur} height={embedH} /> : <Thumb item={cur} height={200} />}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Text style={{ fontFamily: F.bodySemi, fontSize: 14, color: t.ink }}>{cur.creator ? '@' + cur.creator : 'Reel'}</Text>
        <Text style={{ fontFamily: F.body, fontSize: 13, color: t.muted }}>· saved {agoTxt(cur.savedAt)}</Text>
        {guess ? <Text style={{ fontFamily: F.body, fontSize: 13, color: t.muted }}>· {guess.why}</Text> : null}
      </View>

      <View style={st.grid}>
        {[...C.cats].sort((a, b) => (a.id === guess?.cat ? -1 : b.id === guess?.cat ? 1 : 0)).map(({ id: k }) => {
          const isGuess = guess?.cat === k;
          return (
            <Pressable
              key={k}
              onPress={() => file(k)}
              style={({ pressed }) => [
                st.cell,
                {
                  backgroundColor: isGuess ? C.color(k) : t.surface,
                  borderColor: isGuess ? C.color(k) : t.line,
                  transform: [{ scale: pressed ? 0.96 : 1 }],
                },
              ]}
            >
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: isGuess ? '#fff' : C.color(k) }} />
              <Text style={{ fontFamily: F.bodyBold, fontSize: 15, color: isGuess ? '#fff' : t.ink }}>{C.name(k)}</Text>
              {isGuess ? <Text style={{ fontFamily: F.mono, fontSize: 10, color: '#fff', opacity: 0.85 }}>BEST GUESS</Text> : null}
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row' }}>
        <NewCategoryChip onCreated={(id) => file(id)} />
      </View>
      <Pressable
        onPress={() => {
          setSkipped((s) => [...s, cur.id]);
          Haptics.selectionAsync().catch(() => {});
        }}
        style={({ pressed }) => [st.skip, { borderColor: t.line, opacity: pressed ? 0.7 : 1 }]}
      >
        <Icon name="skip" size={18} color={t.muted} />
        <Text style={{ fontFamily: F.bodySemi, fontSize: 14, color: t.muted }}>Skip for now</Text>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  big: { fontFamily: F.display, fontSize: 46, lineHeight: 46, letterSpacing: -1.8 },
  badge: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { width: '48.8%', minHeight: 58, borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  skip: { height: 48, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
