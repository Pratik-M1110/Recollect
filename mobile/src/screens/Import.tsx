// Import your Instagram saves (and see what's in Recollect). Every saved reel comes along with
// its caption; Recollect sorts them into topics. Importing again only adds what's new.
import { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useStore } from '../store';
import { alpha, F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Body, Btn, Card, IconBtn, Title } from '../ui';
import { parseExport } from '../importer';
import type { ImportStats } from '../db';
import { ClaudeSettings, OpenAISettings } from './ClaudeSettings';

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
  const { importOpen, setImportOpen, importSaves, setTab, items, setAddOpen } = useStore();
  const [phase, setPhase] = useState<Phase>({ k: 'idle' });
  const stats = useMemo(
    () => ({ covers: items.filter((i) => i.thumb).length, captions: items.filter((i) => i.caption).length, imported: items.filter((i) => i.source === 'import').length }),
    [items],
  );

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
      for (const a of res.assets) files.push({ name: a.name, bytes: new Uint8Array(await new File(a.uri).arrayBuffer()) });
      await new Promise((r) => setTimeout(r, 50)); // let the spinner paint before the heavy unzip
      const parsed = parseExport(files);
      console.log(`RECOLLECT_IMPORT files=${parsed.files.join(', ')} entries=${parsed.entries.length} warnings=${parsed.warnings.join(' | ')}`);
      if (!parsed.entries.length) {
        setPhase({ k: 'error', msg: parsed.warnings.join('\n') || 'No saved posts found.' });
        return;
      }
      setPhase({ k: 'reading', msg: `Saving and sorting ${parsed.entries.length} reels…` });
      const s = await importSaves(parsed.entries);
      setPhase({ k: 'done', stats: s, total: parsed.entries.length, warnings: parsed.warnings });
    } catch (e) {
      console.error('import failed', e);
      setPhase({ k: 'error', msg: String(e) });
    }
  };

  return (
    <Modal visible={importOpen} animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 14, paddingHorizontal: 18, paddingBottom: 40 + insets.bottom, gap: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <IconBtn icon="back" label="Close" onPress={close} />
            <Title size={24}>Settings</Title>
          </View>

          <ClaudeSettings />
          <OpenAISettings />

          <Btn
            kind="ghost"
            icon="link"
            label="Paste a reel link"
            onPress={() => {
              setImportOpen(false);
              setAddOpen(true);
            }}
          />

          {items.length ? (
            <Card style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {[
                [items.length, 'saves'],
                [stats.captions, 'with captions'],
                [stats.covers, 'covers saved'],
              ].map(([n, l]) => (
                <View key={String(l)} style={{ alignItems: 'center', flex: 1 }}>
                  <Text style={{ fontFamily: F.heavy, fontSize: 22, color: t.ink }}>{Number(n).toLocaleString('en-IN')}</Text>
                  <Text style={{ fontFamily: F.medium, fontSize: 12, color: t.muted }}>{l}</Text>
                </View>
              ))}
            </Card>
          ) : null}
          {items.length && stats.covers < items.length ? (
            <Body muted style={{ fontSize: 13 }}>
              Covers download in the background while the app is open (the ones on screen first). Nothing is posted anywhere; Recollect only opens each reel's public page.
            </Body>
          ) : null}

          {phase.k === 'done' ? (
            <>
              <Card style={{ gap: 10 }}>
                <View style={[st.badge, { backgroundColor: alpha(t.ok, 0.14) }]}>
                  <Icon name="check" color={t.ok} stroke={2.6} />
                </View>
                <Text style={{ fontFamily: F.heavy, fontSize: 30, color: t.ink }}>
                  {phase.stats.added} new
                  <Text style={{ fontFamily: F.medium, fontSize: 16, color: t.muted }}> reels imported</Text>
                </Text>
                <Body muted>
                  {phase.stats.updated ? `${phase.stats.updated} you already had were updated. ` : ''}
                  {phase.stats.skipped ? `${phase.stats.skipped} were already here. ` : ''}
                  Everything is sorted into topics by what it's about. Your old folder names still work in search.
                </Body>
              </Card>
              {phase.warnings.length ? (
                <Card>
                  <Body muted style={{ fontSize: 13 }}>{phase.warnings.join('\n')}</Body>
                </Card>
              ) : null}
              <Btn
                label="See your topics"
                onPress={() => {
                  close();
                  setTab('topics');
                }}
              />
              <Btn kind="ghost" label="Import another file" onPress={() => setPhase({ k: 'idle' })} />
            </>
          ) : (
            <>
              <Card style={{ gap: 12 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 17, color: t.ink }}>{stats.imported ? 'Import a newer export' : '1 · Ask Instagram for your saves'}</Text>
                {STEPS.map((s, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
                    <Text style={{ fontFamily: F.bold, fontSize: 14, color: t.accent, width: 18 }}>{i + 1}</Text>
                    <Text style={{ flex: 1, fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: t.ink2 }}>{s}</Text>
                  </View>
                ))}
                <Pressable
                  onPress={() => Linking.openURL('https://accountscenter.instagram.com/info_and_permissions/dyi/')}
                  style={({ pressed }) => [st.link, { borderColor: t.line, opacity: pressed ? 0.7 : 1 }]}
                >
                  <Icon name="ext" size={18} color={t.ink} />
                  <Text style={{ fontFamily: F.semi, fontSize: 14, color: t.ink }}>Open "Download your information"</Text>
                </Pressable>
              </Card>

              <Card style={{ gap: 12 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 17, color: t.ink }}>2 · Pick the file here</Text>
                <Body muted>The .zip from Instagram, or saved_posts.json and saved_collections.json if you unzipped it.</Body>
                {phase.k === 'reading' ? (
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 48 }}>
                    <ActivityIndicator color={t.accent} />
                    <Text style={{ fontFamily: F.semi, fontSize: 14, color: t.ink }}>{phase.msg}</Text>
                  </View>
                ) : (
                  <Btn label="Choose export file" icon="download" onPress={pick} />
                )}
                {phase.k === 'error' ? <Text style={{ fontFamily: F.regular, fontSize: 13, color: '#dc2626' }}>{phase.msg}</Text> : null}
              </Card>
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  badge: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 46, borderRadius: 14, borderWidth: 1, justifyContent: 'center' },
});
