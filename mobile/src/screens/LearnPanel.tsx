// Learning one reel: "Learn this" status, Ask Claude (summary + questions), and your notes.
// Claude only runs when you tap Summarise or send a question. Nothing happens automatically.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../store';
import { alpha, F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Card, glass, GradientFill, Press } from '../ui';
import * as db from '../db';
import type { ChatMsg, Item } from '../db';
import { ListenCard } from './ListenCard';
import { askClaude, ClaudeError, costText, getApiKey, MODELS, modelInfo } from '../claude';

const SUMMARY_ASK =
  'Summarise this reel for me: a short summary, then the key points as bullets. Use only what the reel actually contains: what is said in it (if it was heard), the caption, the cover and my notes. If it is mostly spoken and you do not have what was said, tell me that plainly instead of guessing.';

const dateTxt = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function LearnPanel({ item }: { item: Item }) {
  const t = useTheme();
  const { notes, addNote, removeNote, setLearn, claudeModel, setClaudeModel, setImportOpen, showToast } = useStore();
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [draft, setDraft] = useState('');
  const [saved, setSaved] = useState<Set<number>>(new Set());
  const mine = notes.filter((n) => n.itemKey === item.key);

  useEffect(() => {
    let live = true;
    setChat([]);
    setErr('');
    setAsk('');
    setSaved(new Set());
    db.loadChat(item.key).then((c) => live && setChat(c));
    getApiKey().then((k) => live && setHasKey(!!k));
    return () => {
      live = false;
    };
  }, [item.key]);

  const send = async (kind: 'summary' | 'chat', text: string) => {
    if (busy || !text.trim()) return;
    const key = await getApiKey();
    setHasKey(!!key);
    if (!key) return;
    setBusy(true);
    setErr('');
    const history = chat;
    const q = await db.addChat({ itemKey: item.key, role: 'user', kind, text: text.trim(), model: claudeModel, cost: 0, at: Date.now() });
    setChat((c) => [...c, q]);
    if (kind === 'chat') setAsk('');
    try {
      const a = await askClaude({ item, notes: mine, history, ask: text.trim(), model: claudeModel });
      const m = await db.addChat({ itemKey: item.key, role: 'assistant', kind, text: a.text, model: a.model, cost: a.costUsd, at: Date.now() });
      setChat((c) => [...c, m]);
    } catch (e) {
      // Take the unanswered question back out, so the conversation stays in turn order.
      setChat((c) => c.filter((x) => x.id !== q.id));
      await db.deleteChatMsg(q.id);
      if (kind === 'chat') setAsk(text);
      setErr(e instanceof ClaudeError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const spent = chat.reduce((s, m) => s + (m.cost || 0), 0);

  return (
    <View style={{ gap: 14 }}>
      {/* Learning status */}
      {item.learn === 0 ? (
        <Press label="Learn this" onPress={() => setLearn(item.id, 1)} style={[st.learnBtn, glass(t, 18)]}>
          <Icon name="bulb" size={20} color={t.accent} stroke={2} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 15, color: t.ink }}>Learn this</Text>
            <Text style={{ fontFamily: F.regular, fontSize: 13, color: t.muted }}>For reels with something worth learning</Text>
          </View>
          <Icon name="plus" size={20} color={t.accent} stroke={2.2} />
        </Press>
      ) : item.learn === 1 ? (
        <View style={[st.learnBtn, glass(t, 18), { borderColor: alpha(t.accent, 0.35) }]}>
          <Icon name="bulb" size={20} color={t.accent} stroke={2} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 15, color: t.ink }}>Learning</Text>
            <Pressable onPress={() => setLearn(item.id, 0)} hitSlop={8}>
              <Text style={{ fontFamily: F.regular, fontSize: 13, color: t.muted }}>
                since {dateTxt(item.learnAt || Date.now())} · <Text style={{ color: t.accent }}>Stop</Text>
              </Text>
            </Pressable>
          </View>
          <Press label="Mark absorbed" onPress={() => { setLearn(item.id, 2); showToast('Absorbed ✓ Nice.'); }} style={st.smallBtn}>
            <GradientFill from={t.accent} to={t.accent2} radius={999} id="absorb" />
            <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: '#fff' }}>Absorbed ✓</Text>
          </Press>
        </View>
      ) : (
        <View style={[st.learnBtn, glass(t, 18), { borderColor: 'rgba(34,197,94,0.4)' }]}>
          <Icon name="check" size={20} color="#22c55e" stroke={2.4} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 15, color: t.ink }}>Absorbed</Text>
            <Text style={{ fontFamily: F.regular, fontSize: 13, color: t.muted }}>on {dateTxt(item.learnAt || Date.now())} · your notes stay even if you delete the reel</Text>
          </View>
          <Pressable onPress={() => setLearn(item.id, 1)} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: t.accent }}>Undo</Text>
          </Pressable>
        </View>
      )}

      <ListenCard item={item} />

      {/* Ask Claude */}
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="sparkles" size={18} color={t.accent} stroke={2} />
          <Text style={{ fontFamily: F.bold, fontSize: 16, color: t.ink, flex: 1 }}>Ask Claude</Text>
          {spent > 0 ? <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: t.muted }}>this reel {costText(spent)}</Text> : null}
        </View>
        {item.heardCov > 0 && item.transcript ? (
          <Text style={{ fontFamily: F.medium, fontSize: 13, lineHeight: 18, color: t.ok }}>🎧 Claude knows what's said in this reel. Summarise it or ask anything about it below.</Text>
        ) : null}

        {hasKey === false ? (
          <View style={{ gap: 10 }}>
            <Text style={{ fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: t.muted }}>
              Add your Claude API key in Settings to summarise reels and ask questions about them.
            </Text>
            <Press label="Open Settings" onPress={() => setImportOpen(true)} style={[st.smallBtn, { alignSelf: 'flex-start' }]}>
              <GradientFill from={t.accent} to={t.accent2} radius={999} id="opensettings" />
              <Text style={{ fontFamily: F.bold, fontSize: 14, color: '#fff' }}>Open Settings</Text>
            </Press>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {MODELS.map((m) => {
                const on = m.id === claudeModel;
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => setClaudeModel(m.id)}
                    style={[st.model, { backgroundColor: on ? t.accentSoft : 'transparent', borderColor: on ? alpha(t.accent, 0.5) : t.glassLine }]}
                  >
                    <Text style={{ fontFamily: on ? F.bold : F.medium, fontSize: 13, color: on ? t.accent : t.ink }}>{m.name}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={{ fontFamily: F.regular, fontSize: 12.5, color: t.muted, marginTop: -4 }}>{modelInfo(claudeModel).blurb}</Text>

            {chat.map((m) =>
              m.role === 'user' ? (
                <View key={m.id} style={[st.bubbleMe, { backgroundColor: t.accentSoft }]}>
                  <Text style={{ fontFamily: F.medium, fontSize: 14.5, lineHeight: 20, color: t.ink }}>{m.kind === 'summary' ? '✨ Summarise' : m.text}</Text>
                </View>
              ) : (
                <View key={m.id} style={[st.bubbleAi, { borderColor: t.glassLine }]}>
                  <Text selectable style={{ fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: t.ink }}>{m.text}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
                    <Text style={{ fontFamily: F.medium, fontSize: 12, color: t.muted, flex: 1 }}>
                      {modelInfo(m.model).name} · {costText(m.cost)}
                    </Text>
                    <Pressable
                      disabled={saved.has(m.id)}
                      onPress={async () => {
                        await addNote(item, m.text, 'claude');
                        setSaved((s) => new Set(s).add(m.id));
                        showToast('Saved to your notes');
                      }}
                      hitSlop={8}
                      style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: 4 }}
                    >
                      <Text style={{ fontFamily: F.semi, fontSize: 13, color: saved.has(m.id) ? t.muted : t.accent }}>{saved.has(m.id) ? 'Saved ✓' : 'Save to notes'}</Text>
                    </Pressable>
                  </View>
                </View>
              ),
            )}

            {busy ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
                <ActivityIndicator color={t.accent} />
                <Text style={{ fontFamily: F.medium, fontSize: 14, color: t.muted }}>{modelInfo(claudeModel).name} is thinking…</Text>
              </View>
            ) : null}
            {err ? <Text style={{ fontFamily: F.medium, fontSize: 14, lineHeight: 20, color: '#ef4444' }}>{err}</Text> : null}

            {!chat.some((m) => m.kind === 'summary') ? (
              <Press label="Summarise" disabled={busy} onPress={() => send('summary', SUMMARY_ASK)} style={[st.smallBtn, { alignSelf: 'flex-start', opacity: busy ? 0.5 : 1 }]}>
                <GradientFill from={t.accent} to={t.accent2} radius={999} id="summarise" />
                <Text style={{ fontFamily: F.bold, fontSize: 14, color: '#fff' }}>✨ Summarise</Text>
              </Press>
            ) : null}

            <View style={[st.askRow, { borderColor: t.glassLine, backgroundColor: t.glass }]}>
              <TextInput
                value={ask}
                onChangeText={setAsk}
                placeholder="Ask about this reel…"
                placeholderTextColor={t.muted}
                multiline
                editable={!busy}
                style={{ flex: 1, fontFamily: F.regular, fontSize: 15, color: t.ink, maxHeight: 120, paddingVertical: 10 }}
              />
              <Press label="Send" disabled={busy || !ask.trim()} onPress={() => send('chat', ask)} scaleTo={0.85} style={[st.send, { backgroundColor: ask.trim() && !busy ? t.accent : alpha(t.accent, 0.3) }]}>
                <Icon name="up" size={20} color="#fff" stroke={2.4} />
              </Press>
            </View>
          </>
        )}
      </Card>

      {/* My notes */}
      <View style={{ gap: 8 }}>
        <Text style={{ fontFamily: F.bold, fontSize: 16, color: t.ink }}>My notes{mine.length ? ` · ${mine.length}` : ''}</Text>
        {mine.map((n) => (
          <View key={n.id} style={[glass(t, 14), { padding: 12, gap: 6 }]}>
            <Text selectable style={{ fontFamily: F.regular, fontSize: 14.5, lineHeight: 21, color: t.ink }}>{n.body}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontFamily: F.medium, fontSize: 12, color: t.muted, flex: 1 }}>
                {n.source === 'claude' ? '✨ From Claude' : '✍️ You'} · {dateTxt(n.at)}
              </Text>
              <Pressable onPress={() => removeNote(n.id)} hitSlop={10} style={{ minHeight: 32, justifyContent: 'center' }} accessibilityLabel="Delete note">
                <Icon name="trash" size={16} color={t.muted} />
              </Pressable>
            </View>
          </View>
        ))}
        <View style={[st.askRow, { borderColor: t.glassLine, backgroundColor: t.glass }]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={mine.length ? 'Add another note' : 'What did you learn? Why did you save it?'}
            placeholderTextColor={t.muted}
            multiline
            style={{ flex: 1, fontFamily: F.regular, fontSize: 15, color: t.ink, maxHeight: 160, paddingVertical: 10 }}
          />
          <Press
            label="Add note"
            disabled={!draft.trim()}
            onPress={async () => {
              await addNote(item, draft, 'me');
              setDraft('');
            }}
            scaleTo={0.85}
            style={[st.send, { backgroundColor: draft.trim() ? t.accent : alpha(t.accent, 0.3) }]}
          >
            <Icon name="check" size={20} color="#fff" stroke={2.4} />
          </Press>
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  learnBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 64 },
  smallBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 16, borderRadius: 999, overflow: 'hidden' },
  model: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, justifyContent: 'center' },
  bubbleMe: { alignSelf: 'flex-end', maxWidth: '88%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, borderBottomRightRadius: 6 },
  bubbleAi: { alignSelf: 'stretch', padding: 14, borderRadius: 18, borderTopLeftRadius: 6, borderWidth: 1 },
  askRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderWidth: 1, borderRadius: 22, paddingLeft: 14, paddingRight: 5, paddingVertical: 5 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
