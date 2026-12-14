// "What I've learned": every note, grouped by the reel it came from. Notes outlive their reels,
// so a reel you deleted after absorbing it still shows here with what you took from it.
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store';
import { F, useTheme } from '../theme';
import { Icon } from '../icons';
import { glass, IconBtn, Title } from '../ui';
import { topicById } from '../topics';
import type { Note } from '../db';

const dateTxt = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function Journal() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { journalOpen, setJournalOpen, notes, items, openDetail, removeNote } = useStore();
  const [q, setQ] = useState('');

  const groups = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (n: Note) => !words.length || words.every((w) => `${n.body} ${n.title} ${n.creator} ${topicById(n.topic).name}`.toLowerCase().includes(w));
    const map = new Map<string, Note[]>();
    for (const n of notes) {
      if (!hit(n)) continue;
      const g = map.get(n.itemKey);
      if (g) g.push(n);
      else map.set(n.itemKey, [n]);
    }
    // Groups in order of their newest note; notes inside oldest first, so they read in order.
    return [...map.values()].map((g) => [...g].sort((a, b) => a.at - b.at));
  }, [notes, q]);

  const close = () => setJournalOpen(false);
  const reelCount = new Set(notes.map((n) => n.itemKey)).size;

  return (
    <Modal visible={journalOpen} animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 14, paddingHorizontal: 18, paddingBottom: 40 + insets.bottom, gap: 16 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <IconBtn icon="back" label="Close" onPress={close} />
            <Title size={24}>What I've learned</Title>
          </View>
          <Text style={{ fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: t.muted, marginTop: -6 }}>
            {notes.length ? `${notes.length} note${notes.length === 1 ? '' : 's'} from ${reelCount} reel${reelCount === 1 ? '' : 's'}. They stay here even after you delete the reel.` : 'Notes you write, or save from Claude, on any reel collect here. They stay even after you delete the reel.'}
          </Text>

          {notes.length > 3 ? (
            <View style={[glass(t, 16), { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 }]}>
              <Icon name="search" size={18} color={t.muted} />
              <TextInput value={q} onChangeText={setQ} placeholder="Search your notes" placeholderTextColor={t.muted} style={{ flex: 1, minHeight: 46, fontFamily: F.regular, fontSize: 15, color: t.ink }} />
            </View>
          ) : null}

          {groups.map((g) => {
            const head = g[g.length - 1];
            const live = items.find((i) => i.key === head.itemKey);
            const topic = topicById(live?.cats[0] ?? head.topic);
            return (
              <View key={head.itemKey} style={[glass(t, 18), { padding: 14, gap: 10 }]}>
                <Pressable
                  disabled={!live}
                  onPress={() => {
                    if (!live) return;
                    close();
                    openDetail(live.id);
                  }}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.7 : 1 })}
                >
                  <Text style={{ fontSize: 20 }}>{topic.emoji}</Text>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={2} style={{ fontFamily: F.bold, fontSize: 15, lineHeight: 20, color: t.ink }}>
                      {live?.title || head.title || 'A reel'}
                    </Text>
                    <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: t.muted }}>
                      {head.creator ? `@${head.creator} · ` : ''}
                      {live ? (live.learn === 2 ? 'Absorbed ✓' : live.learn === 1 ? 'Learning' : topic.name) : 'Reel deleted · notes kept'}
                    </Text>
                  </View>
                  {live ? <Icon name="right" size={20} color={t.muted} /> : null}
                </Pressable>
                {g.map((n) => (
                  <View key={n.id} style={{ gap: 4, borderTopWidth: 1, borderTopColor: t.glassLine, paddingTop: 10 }}>
                    <Text selectable style={{ fontFamily: F.regular, fontSize: 14.5, lineHeight: 21, color: t.ink }}>{n.body}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={{ fontFamily: F.medium, fontSize: 12, color: t.muted, flex: 1 }}>
                        {n.source === 'claude' ? '✨ From Claude' : '✍️ You'} · {dateTxt(n.at)}
                      </Text>
                      <Pressable onPress={() => removeNote(n.id)} hitSlop={10} style={{ minHeight: 32, justifyContent: 'center' }} accessibilityLabel="Delete note">
                        <Icon name="trash" size={16} color={t.muted} />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            );
          })}
          {notes.length && !groups.length ? <Text style={{ fontFamily: F.regular, fontSize: 14, color: t.muted }}>No notes match “{q}”.</Text> : null}
        </ScrollView>
      </View>
    </Modal>
  );
}
