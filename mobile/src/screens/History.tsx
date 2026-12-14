// Recently watched: every reel you played (on its page, or for a few seconds in Discover),
// newest first, grouped by day. Kept on the phone only; you can remove one or clear it all.
import { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store';
import { F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Cover, glass, IconBtn, Title } from '../ui';
import { displayTitle } from '../logic';
import { topicById } from '../topics';
import type { Item } from '../db';

const DAY = 86400000;
const startOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
function dayLabel(at: number): string {
  const today = startOfDay(Date.now());
  const day = startOfDay(at);
  if (day === today) return 'Today';
  if (day === today - DAY) return 'Yesterday';
  if (day > today - 7 * DAY) return new Date(at).toLocaleDateString(undefined, { weekday: 'long' });
  const sameYear = new Date(at).getFullYear() === new Date().getFullYear();
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
}
const timeTxt = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export function History() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { historyOpen, setHistoryOpen, history, byId, openDetail, forgetWatched, clearHistory } = useStore();
  const [q, setQ] = useState('');

  const rows = useMemo(() => history.map((w) => ({ ...w, it: byId(w.id) })).filter((r): r is { id: number; at: number; it: Item } => !!r.it), [history, byId]);
  const groups = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const out: { label: string; rows: typeof rows }[] = [];
    for (const r of rows) {
      if (words.length) {
        const hay = `${displayTitle(r.it)} ${r.it.creator ?? ''} ${r.it.caption ?? ''} ${r.it.cats.map((c) => topicById(c).name).join(' ')}`.toLowerCase();
        if (!words.every((w) => hay.includes(w))) continue;
      }
      const label = dayLabel(r.at);
      const last = out[out.length - 1];
      if (last && last.label === label) last.rows.push(r);
      else out.push({ label, rows: [r] });
    }
    return out;
  }, [rows, q]);

  const close = () => setHistoryOpen(false);
  const clearAll = () =>
    Alert.alert('Clear watch history?', 'Your reels stay saved. Only the list of what you watched is cleared.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: clearHistory },
    ]);

  return (
    <Modal visible={historyOpen} animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 14, paddingHorizontal: 18, paddingBottom: 40 + insets.bottom, gap: 16 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <IconBtn icon="back" label="Close" onPress={close} />
            <Title size={24} style={{ flex: 1 }}>
              Recently watched
            </Title>
            {rows.length ? (
              <Pressable onPress={clearAll} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }} accessibilityLabel="Clear watch history">
                <Text style={{ fontFamily: F.semi, fontSize: 14, color: t.muted }}>Clear</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={{ fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: t.muted, marginTop: -6 }}>
            {rows.length
              ? `${rows.length} reel${rows.length === 1 ? '' : 's'} you played here, newest first.`
              : "Reels you play in Recollect show up here, so you can find that one you watched yesterday."}
          </Text>

          {rows.length > 8 ? (
            <View style={[glass(t, 16), { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 }]}>
              <Icon name="search" size={18} color={t.muted} />
              <TextInput value={q} onChangeText={setQ} placeholder="Search what you watched" placeholderTextColor={t.muted} style={{ flex: 1, minHeight: 46, fontFamily: F.regular, fontSize: 15, color: t.ink }} />
            </View>
          ) : null}

          {groups.map((g) => (
            <View key={g.label} style={{ gap: 10 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 13, letterSpacing: 0.8, color: t.muted, textTransform: 'uppercase' }}>{g.label}</Text>
              {g.rows.map(({ it, at }) => {
                const topic = topicById(it.cats[0] ?? 'other');
                return (
                  <View key={it.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Pressable
                      onPress={() => {
                        close();
                        openDetail(it.id);
                      }}
                      style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.7 : 1 })}
                      accessibilityLabel={displayTitle(it)}
                    >
                      <Cover item={it} badge={false} rounded={10} style={{ width: 58, height: 78, aspectRatio: undefined }} />
                      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                        <Text numberOfLines={2} style={{ fontFamily: F.bold, fontSize: 15, lineHeight: 20, color: t.ink }}>
                          {displayTitle(it)}
                        </Text>
                        <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 12.5, color: t.muted }}>
                          {topic.emoji} {topic.name}
                          {it.creator ? ` · @${it.creator}` : ''}
                        </Text>
                        <Text style={{ fontFamily: F.regular, fontSize: 12, color: t.muted }}>{timeTxt(at)}</Text>
                      </View>
                    </Pressable>
                    <Pressable onPress={() => forgetWatched(it.id)} hitSlop={8} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Remove from history">
                      <Icon name="x" size={18} color={t.muted} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ))}
          {rows.length && !groups.length ? <Text style={{ fontFamily: F.regular, fontSize: 14, color: t.muted }}>Nothing you watched matches “{q}”.</Text> : null}
        </ScrollView>
      </View>
    </Modal>
  );
}
