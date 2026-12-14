// Paste a link by hand (handy when a share didn't come through).
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../store';
import { F, useTheme } from '../theme';
import { Btn } from '../ui';
import { parseShare } from '../instagram';

export function AddLink({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const { save, setSheet } = useStore();
  const [text, setText] = useState('');
  const [err, setErr] = useState('');

  const submit = async () => {
    const p = parseShare(text);
    if (!p) {
      setErr('That doesn’t look like a link. Paste the reel link from Instagram (Share → Copy link).');
      return;
    }
    const { item, existed } = await save(p, 'manual');
    setText('');
    setErr('');
    onClose();
    setSheet({ itemId: item.id, existed, fromShare: false });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.5)' }]} onPress={onClose} />
        <View style={{ flex: 1, justifyContent: 'center', padding: 18 }} pointerEvents="box-none">
          <View style={[st.box, { backgroundColor: t.surface, borderColor: t.line }]}>
            <Text style={{ fontFamily: F.bold, fontSize: 18, color: t.ink }}>Paste a reel or post link</Text>
            <TextInput
              value={text}
              onChangeText={(v) => {
                setText(v);
                setErr('');
              }}
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="https://www.instagram.com/reel/…"
              placeholderTextColor={t.muted}
              onSubmitEditing={submit}
              style={[st.input, { backgroundColor: t.bg, borderColor: t.line, color: t.ink }]}
            />
            {err ? <Text style={{ fontFamily: F.regular, fontSize: 13, color: '#dc2626' }}>{err}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn kind="ghost" label="Cancel" style={{ flex: 1 }} onPress={onClose} />
              <Btn label="Save" style={{ flex: 1 }} onPress={submit} disabled={!text.trim()} />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const st = StyleSheet.create({
  box: { borderRadius: 24, borderWidth: 1, padding: 18, gap: 12 },
  input: { height: 50, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, fontFamily: F.regular, fontSize: 15 },
});
