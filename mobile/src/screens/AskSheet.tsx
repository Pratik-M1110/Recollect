// Ask Claude from the Discover feed: a sheet over the lower part of the screen, so the reel
// keeps playing above it. Same panel as the reel page (Learn this, Summarise, questions, notes),
// and the same per-reel history, so anything asked here also shows on the reel's own page.
import { useEffect, useRef } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Modal, PanResponder, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Item } from '../db';
import { F, useTheme } from '../theme';
import { displayTitle } from '../logic';
import { LearnPanel } from './LearnPanel';

export function AskSheet({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const sheetH = Math.round(height * 0.62);
  const y = useRef(new Animated.Value(sheetH)).current;
  const visible = !!item;

  useEffect(() => {
    if (!visible) return;
    y.setValue(sheetH);
    Animated.timing(y, { toValue: 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [visible, sheetH, y]);

  const close = () => {
    Animated.timing(y, { toValue: sheetH, duration: 160, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => onClose());
  };

  // Drag the handle down to close.
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6,
      onPanResponderMove: (_, g) => y.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.8) close();
        else Animated.spring(y, { toValue: 0, useNativeDriver: true, friction: 9 }).start();
      },
    }),
  ).current;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={close}>
      <KeyboardAvoidingView behavior="height" style={{ flex: 1 }}>
        {/* Tapping above the sheet closes it; no dimming, so the reel stays visible. */}
        <Pressable style={{ flex: 1 }} onPress={close} />
        {item ? (
          <Animated.View
            style={{
              maxHeight: sheetH,
              transform: [{ translateY: y }],
              backgroundColor: t.surface,
              borderTopLeftRadius: 26,
              borderTopRightRadius: 26,
              borderWidth: 1,
              borderColor: t.glassLine,
              overflow: 'hidden',
            }}
          >
            <View {...pan.panHandlers} style={{ paddingTop: 10, paddingBottom: 8, paddingHorizontal: 18, alignItems: 'center' }}>
              <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: t.line }} />
              <Text numberOfLines={1} style={{ alignSelf: 'stretch', fontFamily: F.bold, fontSize: 14, color: t.muted, marginTop: 10 }}>
                {displayTitle(item)}
              </Text>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 18 }} showsVerticalScrollIndicator={false}>
              <LearnPanel item={item} />
            </ScrollView>
          </Animated.View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}
