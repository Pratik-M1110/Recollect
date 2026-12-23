// Settings card for the Claude API key. The key lives only in the phone's secure storage
// (Android Keystore); it is never shown again after saving and never leaves the phone except to Anthropic.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { useStore } from '../store';
import { F, useTheme } from '../theme';
import { Btn, Card, Chip } from '../ui';
import { clearApiKey, getApiKey, MODELS, modelInfo, setApiKey, testKey } from '../claude';
import { clearOpenAIKey, getOpenAIKey, listenSupported, setOpenAIKey, testOpenAIKey } from '../listen';

export function ClaudeSettings() {
  const t = useTheme();
  const { claudeModel, setClaudeModel, showToast, aiSort, setAiSort, aiSortNote } = useStore();
  const [has, setHas] = useState<boolean | null>(null);
  const [val, setVal] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    getApiKey().then((k) => setHas(!!k));
  }, []);

  const save = async () => {
    const k = val.trim();
    if (!k) return;
    setBusy(true);
    setErr('');
    const problem = await testKey(k);
    if (problem) {
      setErr(problem);
      setBusy(false);
      return;
    }
    await setApiKey(k);
    setVal('');
    setHas(true);
    setBusy(false);
    showToast('Claude key saved ✓');
  };

  return (
    <Card style={{ gap: 12 }}>
      <Text style={{ fontFamily: F.bold, fontSize: 16, color: t.ink }}>✨ Claude</Text>
      {has ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ fontFamily: F.medium, fontSize: 14, color: t.ink, flex: 1 }}>API key saved on this phone ✓</Text>
          <Pressable
            onPress={async () => {
              await clearApiKey();
              setHas(false);
              showToast('Claude key removed');
            }}
            hitSlop={8}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <Text style={{ fontFamily: F.semi, fontSize: 14, color: '#ef4444' }}>Remove key</Text>
          </Pressable>
        </View>
      ) : has === false ? (
        <View style={{ gap: 10 }}>
          <Text style={{ fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: t.muted }}>
            Paste your API key from the Claude Console. It stays locked in this phone's secure storage and is only sent to Anthropic.
          </Text>
          <TextInput
            value={val}
            onChangeText={setVal}
            placeholder="sk-ant-…"
            placeholderTextColor={t.muted}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            style={{ minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, paddingHorizontal: 12, fontFamily: F.regular, fontSize: 15, color: t.ink }}
          />
          {err ? <Text style={{ fontFamily: F.medium, fontSize: 13.5, lineHeight: 19, color: '#ef4444' }}>{err}</Text> : null}
          {busy ? <ActivityIndicator color={t.accent} /> : <Btn label="Check and save key" onPress={save} disabled={!val.trim()} />}
        </View>
      ) : null}

      <Text style={{ fontFamily: F.semi, fontSize: 14, color: t.ink, marginTop: 4 }}>Default model</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {MODELS.map((m) => (
          <Chip key={m.id} label={m.name} on={claudeModel === m.id} onPress={() => setClaudeModel(m.id)} />
        ))}
      </View>
      <Text style={{ fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: t.muted }}>
        {modelInfo(claudeModel).blurb}. You can switch for each question too.
      </Text>

      <Text style={{ fontFamily: F.semi, fontSize: 14, color: t.ink, marginTop: 4 }}>Sort leftovers with AI</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Off" on={!aiSort} onPress={() => setAiSort(false)} />
        <Chip label="On" on={aiSort} onPress={() => setAiSort(true)} />
      </View>
      <Text style={{ fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: t.muted }}>
        Reels Recollect can't place go to Claude Haiku, which picks a topic only when it's sure. Just the caption, hashtags and creator are sent. Costs a few paise per hundred reels.
      </Text>
      {aiSort && aiSortNote ? <Text style={{ fontFamily: F.medium, fontSize: 13, lineHeight: 18, color: t.ink }}>{aiSortNote}</Text> : null}
    </Card>
  );
}

/** OpenAI key, used only to turn a reel's speech into text when "AI listens" is on. */
export function OpenAISettings() {
  const t = useTheme();
  const { showToast } = useStore();
  const [has, setHas] = useState<boolean | null>(null);
  const [val, setVal] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    getOpenAIKey().then((k) => setHas(!!k));
  }, []);

  if (!listenSupported) return null;

  const save = async () => {
    const k = val.trim();
    if (!k) return;
    setBusy(true);
    setErr('');
    const problem = await testOpenAIKey(k);
    if (problem) {
      setErr(problem);
      setBusy(false);
      return;
    }
    await setOpenAIKey(k);
    setVal('');
    setHas(true);
    setBusy(false);
    showToast('OpenAI key saved ✓');
  };

  return (
    <Card style={{ gap: 12 }}>
      <Text style={{ fontFamily: F.bold, fontSize: 16, color: t.ink }}>🎧 AI listens (OpenAI speech-to-text)</Text>
      <Text style={{ fontFamily: F.regular, fontSize: 13.5, lineHeight: 19, color: t.muted }}>
        Only for reels where you turn on "AI listens". Their sound is turned into text once (about ₹0.5 a minute), then Claude and search use the text.
      </Text>
      {has ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ fontFamily: F.medium, fontSize: 14, color: t.ink, flex: 1 }}>API key saved on this phone ✓</Text>
          <Pressable
            onPress={async () => {
              await clearOpenAIKey();
              setHas(false);
              showToast('OpenAI key removed');
            }}
            hitSlop={8}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <Text style={{ fontFamily: F.semi, fontSize: 14, color: '#ef4444' }}>Remove key</Text>
          </Pressable>
        </View>
      ) : has === false ? (
        <View style={{ gap: 10 }}>
          <Text style={{ fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: t.muted }}>
            Paste an API key from platform.openai.com → API keys (the account needs a little prepaid credit). It stays in this phone's secure storage and is only sent to OpenAI.
          </Text>
          <TextInput
            value={val}
            onChangeText={setVal}
            placeholder="sk-…"
            placeholderTextColor={t.muted}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            style={{ minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, paddingHorizontal: 12, fontFamily: F.regular, fontSize: 15, color: t.ink }}
          />
          {err ? <Text style={{ fontFamily: F.medium, fontSize: 13.5, lineHeight: 19, color: '#ef4444' }}>{err}</Text> : null}
          {busy ? <ActivityIndicator color={t.accent} /> : <Btn label="Check and save key" onPress={save} disabled={!val.trim()} />}
        </View>
      ) : null}
    </Card>
  );
}
