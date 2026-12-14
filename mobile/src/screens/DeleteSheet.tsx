// "Let go of this one?": the delete confirmation. Shows the reel, says something about
// your history with it, and drops the cover into the bin when you confirm.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Item } from '../db';
import { useStore } from '../store';
import { F, alpha, useTheme } from '../theme';
import { Icon } from '../icons';
import { Cover } from '../ui';
import { agoTxt, daysAgo, displayTitle } from '../logic';
import { topicById } from '../topics';

const RED = '#e5484d';

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

/** A line about you and this reel, so the choice feels personal rather than generic. */
function story(it: Item): { head: string; line: string } {
  const age = daysAgo(it.savedAt);
  const when = agoTxt(it.savedAt);
  const topic = topicById(it.cats[0] ?? 'other');
  // You're looking at it right now; that visit doesn't count.
  const before = Math.max(0, it.opened - 1);
  if (before >= 3) {
    return pick(
      [
        { head: 'Really? This one?', line: `You've opened it ${before} times. It must have meant something.` },
        { head: 'Breaking up with a favourite?', line: `${before} visits so far. Recollect will miss it.` },
      ],
      it.id,
    );
  }
  if (before > 0) {
    return pick(
      [
        { head: 'Done with this one?', line: `You saved it ${when} and have come back to it before. Maybe that was enough.` },
        { head: 'Seen it, got it?', line: `Saved ${when}. If it already taught you what it had to, let it go.` },
      ],
      it.id,
    );
  }
  if (age > 365) {
    return pick(
      [
        { head: 'Let go of this one?', line: `Saved ${when} and never opened since. Past-you had big plans.` },
        { head: 'A blast from the past', line: `It's been sitting here since ${new Date(it.savedAt).getFullYear()}, untouched.` },
      ],
      it.id,
    );
  }
  return pick(
    [
      { head: 'Let go of this one?', line: `Saved ${when} under ${topic.emoji} ${topic.name}. You haven't watched it here yet.` },
      { head: 'Not for you after all?', line: `One less thing in ${topic.emoji} ${topic.name}. Fewer saves, easier finds.` },
    ],
    it.id,
  );
}

export function DeleteSheet({ item, visible, onCancel, onConfirm }: { item: Item; visible: boolean; onCancel: () => void; onConfirm: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { head, line } = useMemo(() => story(item), [item]);
  const noteCount = useStore().notes.filter((n) => n.itemKey === item.key).length;
  const [leaving, setLeaving] = useState(false);

  const rise = useRef(new Animated.Value(0)).current; // sheet slide-in
  const fall = useRef(new Animated.Value(0)).current; // cover dropping into the bin
  const binPop = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    setLeaving(false);
    rise.setValue(0);
    fall.setValue(0);
    binPop.setValue(0);
    Animated.spring(rise, { toValue: 1, useNativeDriver: true, friction: 10, tension: 140 }).start();
  }, [visible, rise, fall, binPop]);

  const close = () => {
    if (leaving) return;
    Animated.timing(rise, { toValue: 0, duration: 150, useNativeDriver: true }).start(onCancel);
  };

  const confirm = () => {
    if (leaving) return;
    setLeaving(true);
    // Quick: the cover drops (~0.3 s), the bin pops as it lands, and the reel is gone.
    Animated.parallel([
      Animated.timing(fall, { toValue: 1, duration: 280, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      Animated.timing(binPop, { toValue: 1, duration: 160, delay: 200, useNativeDriver: true }),
    ]).start(() => {
      onConfirm();
    });
  };

  const sheetY = rise.interpolate({ inputRange: [0, 1], outputRange: [420, 0] });
  const coverStyle = {
    opacity: fall.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
    transform: [
      { translateY: fall.interpolate({ inputRange: [0, 1], outputRange: [0, 150] }) },
      { rotate: fall.interpolate({ inputRange: [0, 1], outputRange: ['-6deg', '24deg'] }) },
      { scale: fall.interpolate({ inputRange: [0, 1], outputRange: [1, 0.2] }) },
    ],
  };
  const binScale = binPop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.35, 1] });

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={close} statusBarTranslucent>
      <Animated.View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', opacity: rise }}>
        <Pressable style={{ flex: 1 }} onPress={close} />
      </Animated.View>
      <Animated.View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          transform: [{ translateY: sheetY }],
          backgroundColor: t.surface,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          paddingHorizontal: 22,
          paddingTop: 12,
          paddingBottom: insets.bottom + 18,
          alignItems: 'center',
        }}
      >
        <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: t.line, marginBottom: 18 }} />

        {/* The reel, tilted, above the bin it's about to fall into */}
        <View style={{ height: 230, width: '100%', alignItems: 'center' }}>
          <Animated.View style={[{ width: 120, zIndex: 2, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, elevation: 8 }, coverStyle]}>
            <Cover item={item} rounded={16} badge={false} />
          </Animated.View>
          <Animated.View
            style={{
              position: 'absolute',
              bottom: 0,
              width: 64,
              height: 64,
              borderRadius: 32,
              backgroundColor: alpha(RED, t.dark ? 0.22 : 0.12),
              alignItems: 'center',
              justifyContent: 'center',
              transform: [{ scale: binScale }],
            }}
          >
            <Icon name="trash" size={28} color={RED} stroke={2.2} />
          </Animated.View>
        </View>

        <Text style={{ fontFamily: F.heavy, fontSize: 24, color: t.ink, marginTop: 18, textAlign: 'center' }}>{head}</Text>
        <Text numberOfLines={2} style={{ fontFamily: F.semi, fontSize: 14.5, color: t.ink2, marginTop: 6, textAlign: 'center' }}>
          “{displayTitle(item)}”
        </Text>
        <Text style={{ fontFamily: F.regular, fontSize: 15, color: t.muted, marginTop: 10, textAlign: 'center', lineHeight: 21 }}>{line}</Text>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: t.surface2 }}>
          <Icon name="lock" size={14} color={t.muted} stroke={2.2} />
          <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: t.muted }}>Still saved on Instagram. Only Recollect forgets it.</Text>
        </View>
        {noteCount ? (
          <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: t.accent, marginTop: 10, textAlign: 'center' }}>
            📓 Your {noteCount === 1 ? 'note stays' : `${noteCount} notes stay`} in What I've learned.
          </Text>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 12, marginTop: 22, alignSelf: 'stretch' }}>
          <Pressable
            onPress={close}
            style={({ pressed }) => ({ flex: 1, minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: t.accentSoft, opacity: pressed ? 0.85 : 1 })}
          >
            <Text style={{ fontFamily: F.bold, fontSize: 16, color: t.accent }}>Keep it</Text>
          </Pressable>
          <Pressable
            onPress={confirm}
            disabled={leaving}
            style={({ pressed }) => ({ flex: 1, minHeight: 52, borderRadius: 16, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: RED, opacity: pressed || leaving ? 0.85 : 1 })}
          >
            <Icon name="trash" size={18} color="#fff" stroke={2.2} />
            <Text style={{ fontFamily: F.bold, fontSize: 16, color: '#fff' }}>{leaving ? 'Bye…' : 'Delete'}</Text>
          </Pressable>
        </View>
      </Animated.View>
    </Modal>
  );
}
