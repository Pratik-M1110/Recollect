import { StyleSheet, Text, View } from 'react-native';
import { useStore } from '../store';
import { alpha, F, useTheme } from '../theme';
import { Icon, type IconName } from '../icons';
import { Body, Btn, Card, Eyebrow, H1, H2, Meter, Ring } from '../ui';
import { learnedCreators } from '../logic';

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function You() {
  const t = useTheme();
  const { items, streak, setImportOpen } = useStore();
  const importedCount = items.filter((i) => i.source === 'import').length;
  const total = items.length;
  const opened = items.filter((i) => i.opened > 0).length;
  const done = items.filter((i) => i.done).length;
  const sorted = items.filter((i) => i.sorted).length;
  const inbox = total - sorted;
  const gems = items.filter((i) => i.opened > 0 && i.lastOpened && i.lastOpened - i.savedAt > 30 * 86400000).length;
  const creators = learnedCreators(items);
  const maxv = Math.max(2, ...streak.week);
  const weekSum = streak.week.reduce((a, b) => a + b, 0);

  const badges: { n: string; d: string; ok: boolean; ic: IconName; p?: number }[] = [
    { n: 'First save', d: 'Shared a reel to Recollect', ok: total >= 1, ic: 'plus' },
    { n: 'First revisit', d: 'Opened a saved reel again', ok: opened >= 1, ic: 'eye' },
    { n: '7-day streak', d: `Best so far: ${streak.best} day${streak.best === 1 ? '' : 's'}`, ok: streak.best >= 7, ic: 'flame', p: streak.best / 7 },
    { n: 'Inbox zero', d: inbox ? `${inbox} still unsorted` : 'Every save has a home', ok: total > 0 && inbox === 0, ic: 'layers', p: total ? sorted / total : 0 },
    { n: 'Gem finder', d: `${Math.min(5, gems)} of 5 month-old reels reopened`, ok: gems >= 5, ic: 'spark', p: gems / 5 },
    { n: 'Did the thing', d: `${Math.min(10, done)} of 10 marked done`, ok: done >= 10, ic: 'check', p: done / 10 },
    { n: 'Creator memory', d: `${Math.min(10, creators)} of 10 creators learned`, ok: creators >= 10, ic: 'user', p: creators / 10 },
    { n: '100 frames', d: `${Math.min(100, total)} of 100 saved`, ok: total >= 100, ic: 'grid', p: total / 100 },
  ];

  return (
    <View style={{ gap: 18 }}>
      <View>
        <Eyebrow>Your habit</Eyebrow>
        <H1 style={{ marginTop: 8 }}>You</H1>
      </View>

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card style={st.stat}>
          <Eyebrow>Opened vs saved</Eyebrow>
          <Ring value={total ? opened / total : 0} label={`${total ? Math.round((opened / total) * 100) : 0}%`} sub={`${opened} / ${total}`} />
          <Text style={st.statSub(t.muted)}>Reels you ever went back to.</Text>
        </Card>
        <Card style={st.stat}>
          <Eyebrow>Actually used</Eyebrow>
          <Ring value={total ? done / total : 0} label={String(done)} sub="did the thing" />
          <Text style={st.statSub(t.muted)}>Marked done after opening.</Text>
        </Card>
      </View>

      <Card style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <H2>This week</H2>
          <Eyebrow>{weekSum} revisits</Eyebrow>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, height: 96 }}>
          {streak.week.map((v, i) => (
            <View key={i} style={{ flex: 1, alignItems: 'center', gap: 6, justifyContent: 'flex-end', height: '100%' }}>
              <View
                style={{
                  width: '100%',
                  height: Math.max(4, (v / maxv) * 70),
                  borderTopLeftRadius: 6,
                  borderTopRightRadius: 6,
                  borderBottomLeftRadius: 3,
                  borderBottomRightRadius: 3,
                  backgroundColor: v ? t.accent : t.surface2,
                }}
              />
              <Text style={{ fontFamily: F.mono, fontSize: 10, color: i === streak.todayIdx ? t.ink : t.muted }}>{DAYS[i]}</Text>
            </View>
          ))}
        </View>
      </Card>

      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <H2>Badges</H2>
          <Eyebrow>
            {badges.filter((b) => b.ok).length} of {badges.length}
          </Eyebrow>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {badges.map((b) => (
            <View
              key={b.n}
              style={[
                st.badge,
                b.ok
                  ? { backgroundColor: t.surface, borderColor: t.line }
                  : { backgroundColor: 'transparent', borderColor: t.line, borderStyle: 'dashed' },
              ]}
            >
              <View style={[st.bi, { backgroundColor: b.ok ? alpha(t.accent, 0.15) : t.surface2 }]}>
                <Icon name={b.ok ? b.ic : 'lock'} size={20} color={b.ok ? t.accent : t.muted} />
              </View>
              <Text style={{ fontFamily: F.bodySemi, fontSize: 13.5, color: t.ink }}>{b.n}</Text>
              <Text style={{ fontFamily: F.body, fontSize: 12, color: t.muted }}>{b.d}</Text>
              {!b.ok && b.p !== undefined ? <Meter value={b.p} height={6} /> : null}
            </View>
          ))}
        </View>
      </View>

      <Card style={{ gap: 12 }}>
        <H2>Instagram import</H2>
        <Body muted>
          {importedCount
            ? `${importedCount} saves came from your Instagram export. Import a newer export any time; only new saves are added.`
            : 'Bring over everything you saved on Instagram. Your folders become categories.'}
        </Body>
        <Btn label={importedCount ? 'Import a newer export' : 'Import from Instagram'} kind={importedCount ? 'ghost' : 'pri'} icon="layers" onPress={() => setImportOpen(true)} />
      </Card>

      <Card>
        <Body muted style={{ fontSize: 13 }}>
          Everything is stored on this phone only. Instagram shares just the link; Recollect reads the creator and caption from the reel's public embed so you can
          search them.
        </Body>
      </Card>
    </View>
  );
}

const st = {
  ...StyleSheet.create({
    stat: { flex: 1, gap: 8, alignItems: 'flex-start' },
    badge: { width: '48.5%', gap: 8, padding: 12, borderRadius: 16, borderWidth: 1 },
    bi: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  }),
  statSub: (c: string) => ({ fontFamily: F.body, fontSize: 12.5, color: c }),
};
