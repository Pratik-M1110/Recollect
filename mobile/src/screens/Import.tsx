// Import your Instagram saves: folders become categories, every saved reel comes along.
import { useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { useStore } from '../store';
import { alpha, F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Body, Btn, Card, Eyebrow, H1, H2, RoundBtn } from '../ui';
import { parseExport } from '../importer';
import type { ImportStats } from '../db';

type Phase = { k: 'idle' } | { k: 'reading'; msg: string } | { k: 'done'; stats: ImportStats; total: number; warnings: string[] } | { k: 'error'; msg: string };

const STEPS = [
  'In Instagram: Profile → ☰ menu → Accounts Center',
  'Your information and permissions → Download your information',
  'Download or transfer information → your account → Some of your information',
  'Tick only "Saved" → Next → Download to device',
  'Date range: All time · Format: JSON · Media quality: Low → Create files',
  'When Instagram emails you, download the .zip to this phone, then pick it below',
];

export function ImportScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { importOpen, setImportOpen, importSaves, setTab } = useStore();
  const [phase, setPhase] = useState<Phase>({ k: 'idle' });

  const close = () => {
    setImportOpen(false);
    if (phase.k === 'done') setPhase({ k: 'idle' });
  };

  const pick = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/zip', 'application/x-zip-compressed', 'application/json', 'application/octet-stream', '*/*'],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (res.canceled) return;
      setPhase({ k: 'reading', msg: 'Opening the export…' });
      const files: { name: string; bytes: Uint8Array }[] = [];
      for (const a of res.assets) {
        const buf = await new File(a.uri).arrayBuffer();
        files.push({ name: a.name, bytes: new Uint8Array(buf) });
      }
      // let the spinner paint before the heavy unzip
      await new Promise((r) => setTimeout(r, 50));
      const parsed = parseExport(files);
      console.log(`RECOLLECT_IMPORT files=${parsed.files.join(', ')} entries=${parsed.entries.length} warnings=${parsed.warnings.join(' | ')}`);
      if (!parsed.entries.length) {
        setPhase({ k: 'error', msg: parsed.warnings.join('\n') || 'No saved posts found.' });
        return;
      }
      setPhase({ k: 'reading', msg: `Saving ${parsed.entries.length} reels…` });
      const stats = await importSaves(parsed.entries);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setPhase({ k: 'done', stats, total: parsed.entries.length, warnings: parsed.warnings });
    } catch (e) {
      console.error('import failed', e);
      setPhase({ k: 'error', msg: String(e) });
    }
  };

  return (
    <Modal visible={importOpen} animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 14, paddingHorizontal: 18, paddingBottom: 40 + insets.bottom, gap: 18 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <RoundBtn icon="back" label="Close" onPress={close} />
            <Eyebrow>Bring your saves over</Eyebrow>
          </View>
          <View>
            <Eyebrow>Import</Eyebrow>
            <H1 size={34} style={{ marginTop: 8 }}>
              Your Instagram{'\n'}saved folders
            </H1>
          </View>

          {phase.k === 'done' ? (
            <>
              <Card style={{ gap: 14 }}>
                <View style={[st.badge, { backgroundColor: alpha(t.ok, 0.18) }]}>
                  <Icon name="check" color={t.ok} stroke={2.6} />
                </View>
                <Text style={[st.big, { color: t.ink }]}>
                  {phase.stats.added}
                  <Text style={{ fontFamily: F.bodySemi, fontSize: 15, color: t.muted }}> reels imported</Text>
                </Text>
                <Body muted>
                  {phase.stats.updated ? `${phase.stats.updated} you already had got their folders added. ` : ''}
                  {phase.stats.skipped ? `${phase.stats.skipped} were already here. ` : ''}
                  Recollect now reads each reel's creator and caption in the background, newest first, while the app is open.
                </Body>
              </Card>
              {phase.stats.folders.length ? (
                <Card style={{ gap: 10 }}>
                  <Eyebrow>{phase.stats.folders.length} folders → categories</Eyebrow>
                  {phase.stats.folders.map((f) => (
                    <View key={f.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Icon name="layers" size={16} color={t.muted} />
                      <Text style={{ flex: 1, fontFamily: F.bodyMed, fontSize: 14, color: t.ink }}>{f.name}</Text>
                      <Text style={{ fontFamily: F.mono, fontSize: 12, color: t.muted }}>{f.count}</Text>
                    </View>
                  ))}
                </Card>
              ) : (
                <Card>
                  <Body muted>No folders were in the export, so your saves went to Quick sort.</Body>
                </Card>
              )}
              {phase.warnings.length ? (
                <Card>
                  <Body muted style={{ fontSize: 13 }}>{phase.warnings.join('\n')}</Body>
                </Card>
              ) : null}
              <Btn
                label="See your Library"
                onPress={() => {
                  close();
                  setTab('library');
                }}
              />
              <Btn kind="ghost" label="Import another file" onPress={() => setPhase({ k: 'idle' })} />
            </>
          ) : (
            <>
              <Body muted>
                Every folder you made on Instagram becomes a category here, with all its reels. Saves that aren't in any folder come too. Importing again later only adds
                what's new.
              </Body>

              <Card style={{ gap: 12 }}>
                <H2>1 · Ask Instagram for your saves</H2>
                {STEPS.map((s, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
                    <Text style={{ fontFamily: F.mono, fontSize: 12, color: t.accent, width: 18, paddingTop: 2 }}>{i + 1}</Text>
                    <Text style={{ flex: 1, fontFamily: F.body, fontSize: 14, lineHeight: 20, color: t.ink }}>{s}</Text>
                  </View>
                ))}
                <Pressable
                  onPress={() => Linking.openURL('https://accountscenter.instagram.com/info_and_permissions/dyi/')}
                  style={({ pressed }) => [st.link, { borderColor: t.line, opacity: pressed ? 0.7 : 1 }]}
                >
                  <Icon name="ext" size={18} color={t.ink} />
                  <Text style={{ fontFamily: F.bodySemi, fontSize: 14, color: t.ink }}>Open "Download your information"</Text>
                </Pressable>
                <Body muted style={{ fontSize: 12.5 }}>
                  Instagram usually takes a few minutes to a few hours to prepare the file.
                </Body>
              </Card>

              <Card style={{ gap: 12 }}>
                <H2>2 · Pick the file here</H2>
                <Body muted>The .zip from Instagram, or saved_posts.json and saved_collections.json if you unzipped it.</Body>
                {phase.k === 'reading' ? (
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', height: 48 }}>
                    <ActivityIndicator color={t.accent} />
                    <Text style={{ fontFamily: F.bodySemi, fontSize: 14, color: t.ink }}>{phase.msg}</Text>
                  </View>
                ) : (
                  <Btn label="Choose export file" icon="plus" onPress={pick} />
                )}
                {phase.k === 'error' ? <Text style={{ fontFamily: F.body, fontSize: 13, color: t.accent }}>{phase.msg}</Text> : null}
              </Card>
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  big: { fontFamily: F.display, fontSize: 46, lineHeight: 46, letterSpacing: -1.8 },
  badge: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, borderRadius: 14, borderWidth: 1, justifyContent: 'center' },
});
