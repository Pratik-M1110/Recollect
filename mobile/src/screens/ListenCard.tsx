// "AI listens" switch for one reel. Off by default: most saves aren't for learning.
// On: the next time the reel plays here with sound, Recollect hears it once and keeps the text.
import { useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { useStore } from '../store';
import { alpha, F, useTheme } from '../theme';
import { Chip, glass } from '../ui';
import type { Item } from '../db';
import { listenSupported, resetDenied, setRate, useLive, useRate } from '../listen';

const dateTxt = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const RATES = [1, 1.5, 2];

export function ListenCard({ item }: { item: Item }) {
  const t = useTheme();
  const { update, setImportOpen } = useStore();
  const live = useLive(item.id);
  const rate = useRate();
  const [open, setOpen] = useState(false);
  if (!listenSupported) return null;

  const heard = item.heardCov > 0;
  const full = item.heardCov >= 0.95;
  const pct = (x: number) => `${Math.round(x * 100)}%`;

  let line = '';
  let tone = t.muted;
  if (live?.phase === 'consent') line = 'Allow recording when Android asks. It only captures the reel playing in Recollect.';
  else if (live?.phase === 'muted') line = 'The reel is muted. Turn its sound on so AI can hear it.';
  else if (live?.phase === 'recording') (line = `Listening… ${pct(live.cov)} heard`), (tone = t.accent);
  else if (live?.phase === 'transcribing') (line = 'Turning the speech into text…'), (tone = t.accent);
  else if (live?.phase === 'error' || live?.phase === 'nokey' || live?.phase === 'denied') (line = live.msg), (tone = '#ef4444');
  else if (heard && !item.transcript) line = 'Played with sound: no speech found (probably just music).';
  else if (full) line = `AI has heard this reel ✓ · ${dateTxt(item.heardAt)} · ask Claude about it below${live?.phase === 'done' && live.inr > 0 ? ` · ₹${live.inr.toFixed(2)}` : ''}`;
  else if (heard) line = `AI heard about ${pct(item.heardCov)} (some was skipped).${item.listen ? ' Play it through to hear the rest.' : ''}`;
  else if (item.listen) line = 'Play the reel here with sound on. AI hears what plays; skipped parts are missed. 1.5× and 2× work too.';
  else line = "For reels worth learning: Recollect records just this reel's sound while it plays here, OpenAI turns the speech into text once (about ₹0.5 a minute), and the audio is deleted.";

  const toggle = (on: boolean) => {
    resetDenied(item.id); // clears any old message too
    update(item.id, { listen: on ? 1 : 0 }).catch(() => {});
  };

  return (
    <View style={[glass(t, 18), { padding: 14, gap: 10, borderColor: item.listen ? alpha(t.accent, 0.35) : t.glassLine }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ fontSize: 20 }}>🎧</Text>
        <Text style={{ flex: 1, fontFamily: F.bold, fontSize: 15, color: t.ink }}>AI listens</Text>
        <Switch value={!!item.listen} onValueChange={toggle} trackColor={{ true: t.accent, false: t.surface2 }} thumbColor="#fff" accessibilityLabel="AI listens to this reel" />
      </View>
      <Text style={{ fontFamily: F.regular, fontSize: 13, lineHeight: 19, color: tone }}>{line}</Text>
      {live?.phase === 'nokey' || (live?.phase === 'error' && /Settings/.test(live.msg)) ? (
        <Pressable onPress={() => setImportOpen(true)} hitSlop={6} style={{ minHeight: 36, justifyContent: 'center' }}>
          <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: t.accent }}>Open Settings ›</Text>
        </Pressable>
      ) : null}

      {item.listen && !full ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ fontFamily: F.medium, fontSize: 13, color: t.muted }}>Speed</Text>
          {RATES.map((r) => (
            <Chip key={r} label={`${r}×`} on={rate === r} onPress={() => setRate(r)} />
          ))}
        </View>
      ) : null}

      {heard && item.transcript ? (
        <View style={{ gap: 8 }}>
          <Pressable onPress={() => setOpen((o) => !o)} hitSlop={6} style={{ minHeight: 36, justifyContent: 'center' }}>
            <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: t.accent }}>{open ? 'Hide what was said' : 'Show what was said ›'}</Text>
          </Pressable>
          {open ? (
            <>
              <Text selectable style={{ fontFamily: F.regular, fontSize: 14, lineHeight: 21, color: t.ink2 }}>
                {item.transcript}
              </Text>
              <Pressable
                onPress={() => update(item.id, { transcript: '', heardCov: 0, heardAt: 0 }).catch(() => {})}
                hitSlop={6}
                style={{ minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' }}
              >
                <Text style={{ fontFamily: F.medium, fontSize: 13, color: t.muted }}>Delete this text</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
