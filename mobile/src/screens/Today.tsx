import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../store';
import { alpha, F, useTheme } from '../theme';
import { Icon } from '../icons';
import { Body, Btn, Card, Eyebrow, H1, H2, Meter, MiniRow, RoundBtn, Thumb, useCats } from '../ui';
import { agoTxt, displayTitle, DRAWS_PER_DAY, no4 } from '../logic';

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEK_GOAL = 5;

export function Today({ onAdd }: { onAdd: () => void }) {
  const t = useTheme();
  const C = useCats();
  const { items, streak, draw, setTab, openDetail, revealDraw, advanceDraw, update, revisit, showToast, setImportOpen } = useStore();
  const imported = items.some((i) => i.source === 'import');

  const now = new Date();
  const h = now.getHours();
  const hi = h < 5 ? 'Still up?' : h < 12 ? 'Good morning.' : h < 17 ? 'Good afternoon.' : 'Good evening.';
  const date = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
  const weekSum = streak.week.reduce((a, b) => (b > 0 ? a + 1 : a), 0);
  const inbox = items.filter((i) => !i.sorted);
  const recent = items.slice(0, 3);
  const yearAgo = items.find((i) => {
    const d = (Date.now() - i.savedAt) / 86400000;
    return d >= 358 && d <= 372;
  });

  /* ---------- sealed draw ---------- */
  let drawCard: React.ReactNode = null;
  const drawItems = (draw?.ids ?? []).map((id) => items.find((i) => i.id === id)).filter(Boolean) as typeof items;
  const current = draw ? drawItems[draw.used] : undefined;
  const label = draw ? `${Math.min(draw.used + 1, DRAWS_PER_DAY)} of ${Math.min(DRAWS_PER_DAY, drawItems.length || DRAWS_PER_DAY)}` : '';

  if (items.length === 0) {
    drawCard = null;
  } else if (!drawItems.length) {
    drawCard = (
      <Sealed eyebrowL="Today's draw" eyebrowR="warming up">
        <Text style={st.sealedH}>Your first draw unlocks tomorrow.</Text>
        <Text style={st.sealedSub}>Every day Recollect seals three reels you saved and forgot. Save a few today.</Text>
      </Sealed>
    );
  } else if (!current) {
    drawCard = (
      <Sealed eyebrowL="Today's draw" eyebrowR={`${drawItems.length} of ${drawItems.length} used`}>
        <Text style={st.sealedH}>That's today's {drawItems.length === 1 ? 'one' : drawItems.length === 2 ? 'two' : 'three'}.</Text>
        <Text style={st.sealedSub}>Tomorrow's frames are already sealed. Come back after midnight.</Text>
      </Sealed>
    );
  } else if (!draw?.revealed) {
    drawCard = (
      <Sealed eyebrowL="Today's draw" eyebrowR={label}>
        <Text style={[st.q, { color: t.accent }]}>?</Text>
        <Text style={st.sealedH}>{current.opened === 0 ? 'A reel you saved and never opened.' : 'One you saved a while back.'}</Text>
        <View style={st.hints}>
          {current.cats[0] ? <Hint>{C.name(current.cats[0])}</Hint> : <Hint>Unsorted</Hint>}
          <Hint>Saved {agoTxt(current.savedAt)}</Hint>
          <Hint>{current.kind}</Hint>
          {current.creator ? <Hint>@{current.creator.slice(0, 2)}•••</Hint> : null}
        </View>
        <Btn label="Reveal the frame" onPress={revealDraw} />
      </Sealed>
    );
  } else {
    drawCard = (
      <Sealed eyebrowL="Today's draw" eyebrowR={label}>
        <View style={{ flexDirection: 'row', gap: 14 }}>
          <Thumb item={current} width={96} />
          <View style={{ flex: 1, gap: 6 }}>
            <Eyebrow color="#98a2a9">
              № {no4(current.id)}
              {current.cats[0] ? ` · ${C.name(current.cats[0])}` : ''}
            </Eyebrow>
            <Text style={[st.sealedH, { fontSize: 20 }]} numberOfLines={3}>
              {displayTitle(current, C.cats)}
            </Text>
            <Text style={st.sealedSub}>
              Saved {agoTxt(current.savedAt)}
              {current.opened === 0 ? ', never opened.' : '.'}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn
            label="Open"
            style={{ flex: 1 }}
            onPress={() => {
              openDetail(current.id);
              advanceDraw();
            }}
          />
          <Btn
            label="Done"
            icon="check"
            kind="dark"
            style={{ flex: 1 }}
            onPress={async () => {
              await update(current.id, { done: true });
              await revisit(current.id);
              advanceDraw();
            }}
          />
          <Btn
            label="Later"
            kind="dark"
            style={{ flex: 1 }}
            onPress={() => {
              advanceDraw();
              showToast('Back in the pile. It may come around again.', 'clock');
            }}
          />
        </View>
      </Sealed>
    );
  }

  return (
    <View style={{ gap: 18 }}>
      <View style={st.head}>
        <View style={{ flex: 1 }}>
          <Eyebrow>{date}</Eyebrow>
          <H1 style={{ marginTop: 8 }}>{hi}</H1>
        </View>
        <RoundBtn icon="plus" label="Add a link" onPress={onAdd} />
      </View>

      {items.length === 0 ? (
        <Card style={{ gap: 12 }}>
          <H2>Save your first reel</H2>
          <Body muted>
            In Instagram, tap the paper-plane icon on any reel, then pick Recollect. It saves in one tap and you never choose a folder.
          </Body>
          <Btn label="Open Instagram" icon="ext" onPress={() => Linking.openURL('https://www.instagram.com/')} />
        </Card>
      ) : null}

      {!imported ? (
        <Pressable onPress={() => setImportOpen(true)}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={[st.flame, { width: 46, height: 46, borderRadius: 15, backgroundColor: alpha(t.accent, 0.14) }]}>
              <Icon name="layers" color={t.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.bodySemi, fontSize: 15, color: t.ink }}>Import your Instagram saves</Text>
              <Body muted style={{ fontSize: 13 }}>Your saved folders become categories, with every reel in them.</Body>
            </View>
            <Icon name="right" color={t.muted} />
          </Card>
        </Pressable>
      ) : null}

      {/* streak */}
      <Card style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={[st.flame, { backgroundColor: alpha(t.accent, 0.14) }]}>
            <Icon name="flame" size={30} color={t.accent} fill />
          </View>
          <View>
            <Text style={[st.big, { color: t.ink }]}>
              {streak.current}
              <Text style={[st.bigSmall, { color: t.muted }]}> day streak</Text>
            </Text>
            <Eyebrow style={{ marginTop: 6 }}>
              Best {streak.best} · Goal {Math.min(weekSum, WEEK_GOAL)}/{WEEK_GOAL} days this week
            </Eyebrow>
          </View>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {DAYS.map((d, i) => {
            const on = streak.week[i] > 0;
            const today = i === streak.todayIdx;
            const future = i > streak.todayIdx;
            return (
              <View key={i} style={{ alignItems: 'center', gap: 6, opacity: future ? 0.45 : 1 }}>
                <View
                  style={[
                    st.dot,
                    { borderColor: on || today ? t.accent : t.line, backgroundColor: on ? t.accent : 'transparent' },
                  ]}
                >
                  {on ? <Icon name="check" size={15} color={t.onAccent} stroke={2.6} /> : null}
                </View>
                <Text style={{ fontFamily: F.mono, fontSize: 10, color: t.muted }}>{d}</Text>
              </View>
            );
          })}
        </View>
        <Meter value={weekSum / WEEK_GOAL} />
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Icon name={streak.doneToday ? 'check' : 'clock'} size={18} color={t.muted} />
          <Text style={{ flex: 1, fontFamily: F.body, fontSize: 13, color: t.muted }}>
            {streak.doneToday ? (
              <>
                <Text style={{ fontFamily: F.bodySemi, color: t.ink }}>Day {streak.current} is safe.</Text> Come back tomorrow for {streak.current + 1}.
              </>
            ) : (
              <>
                <Text style={{ fontFamily: F.bodySemi, color: t.ink }}>Revisit one saved reel before midnight</Text> to make it day {streak.current + 1}.
              </>
            )}
          </Text>
        </View>
      </Card>

      {drawCard}

      {inbox.length > 0 ? (
        <Pressable onPress={() => setTab('sort')}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={[st.flame, { width: 46, height: 46, borderRadius: 15, backgroundColor: alpha(t.accent, 0.14) }]}>
              <Icon name="inbox" color={t.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.bodySemi, fontSize: 15, color: t.ink }}>
                {inbox.length} {inbox.length === 1 ? 'reel needs' : 'reels need'} a category
              </Text>
              <Body muted style={{ fontSize: 13 }}>
                Quick sort takes about {Math.max(1, Math.round(inbox.length * 3))} seconds.
              </Body>
            </View>
            <Icon name="right" color={t.muted} />
          </Card>
        </Pressable>
      ) : null}

      {recent.length > 0 ? (
        <View style={{ gap: 10 }}>
          <View style={st.secH}>
            <H2>Recently saved</H2>
            <Pressable onPress={() => setTab('library')} hitSlop={10}>
              <Text style={{ fontFamily: F.bodySemi, fontSize: 13, color: t.accent }}>See all {items.length}</Text>
            </Pressable>
          </View>
          {recent.map((it) => (
            <MiniRow key={it.id} item={it} onPress={() => openDetail(it.id)} />
          ))}
        </View>
      ) : null}

      {yearAgo ? (
        <View style={{ gap: 10 }}>
          <Eyebrow>A year ago this week</Eyebrow>
          <MiniRow item={yearAgo} onPress={() => openDetail(yearAgo.id)} />
        </View>
      ) : null}
    </View>
  );
}

function Sealed({ children, eyebrowL, eyebrowR }: { children: React.ReactNode; eyebrowL: string; eyebrowR: string }) {
  const t = useTheme();
  const C = useCats();
  return (
    <View style={[st.sealed, { backgroundColor: t.sealed }]}>
      <Sprockets side="left" />
      <Sprockets side="right" />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Eyebrow color="#98a2a9">{eyebrowL}</Eyebrow>
        <Eyebrow color="#98a2a9">{eyebrowR}</Eyebrow>
      </View>
      {children}
    </View>
  );
}

function Sprockets({ side }: { side: 'left' | 'right' }) {
  return (
    <View style={[st.sprockets, side === 'left' ? { left: 12 } : { right: 12 }]}>
      {Array.from({ length: 14 }).map((_, i) => (
        <View key={i} style={st.hole} />
      ))}
    </View>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <View style={st.hint}>
      <Text style={{ fontFamily: F.mono, fontSize: 11, color: '#cfd5d9' }}>{children}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  secH: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  flame: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  big: { fontFamily: F.display, fontSize: 46, lineHeight: 46, letterSpacing: -1.8 },
  bigSmall: { fontFamily: F.bodySemi, fontSize: 15, letterSpacing: 0 },
  dot: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  sealed: { borderRadius: 24, paddingVertical: 20, paddingHorizontal: 38, gap: 14, overflow: 'hidden' },
  sprockets: { position: 'absolute', top: 14, bottom: 14, width: 11, justifyContent: 'space-between' },
  hole: { width: 11, height: 9, borderRadius: 3, backgroundColor: '#2b2e31' },
  q: { fontFamily: F.display, fontSize: 92, lineHeight: 80, letterSpacing: -5 },
  sealedH: { fontFamily: F.display, fontSize: 25, lineHeight: 27, letterSpacing: -0.8, color: '#fff' },
  sealedSub: { fontFamily: F.body, fontSize: 13.5, lineHeight: 19, color: '#aab2b8' },
  hints: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  hint: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: '#33383c' },
});
