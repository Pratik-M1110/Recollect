// Recollect: save Instagram reels in one tap, find them again by memory.
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, BackHandler, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShareIntent } from 'expo-share-intent';
import { useFonts } from 'expo-font';
import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { HankenGrotesk_400Regular, HankenGrotesk_500Medium, HankenGrotesk_600SemiBold, HankenGrotesk_700Bold } from '@expo-google-fonts/hanken-grotesk';
import { DMMono_400Regular, DMMono_500Medium } from '@expo-google-fonts/dm-mono';

import { StoreProvider, useStore, type Tab } from './src/store';
import { F, useTheme } from './src/theme';
import { Icon, type IconName } from './src/icons';
import { parseShare } from './src/instagram';
import { Enricher } from './src/embed';
import { Today } from './src/screens/Today';
import { Library } from './src/screens/Library';
import { Search } from './src/screens/Search';
import { Sort } from './src/screens/Sort';
import { You } from './src/screens/You';
import { Detail } from './src/screens/Detail';
import { SaveSheet } from './src/screens/SaveSheet';
import { AddLink } from './src/screens/AddLink';
import { ImportScreen } from './src/screens/Import';

export default function App() {
  const [fontsLoaded] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    HankenGrotesk_400Regular,
    HankenGrotesk_500Medium,
    HankenGrotesk_600SemiBold,
    HankenGrotesk_700Bold,
    DMMono_400Regular,
    DMMono_500Medium,
  });
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Shell fontsLoaded={fontsLoaded} />
      </StoreProvider>
    </SafeAreaProvider>
  );
}

function Shell({ fontsLoaded }: { fontsLoaded: boolean }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const store = useStore();
  const { ready, tab, setTab, detailId, closeDetail, sheet, setSheet, save, showToast } = store;
  const { hasShareIntent, shareIntent, resetShareIntent, error } = useShareIntent();
  const [adding, setAdding] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const detailScrollRef = useRef<ScrollViewInstance>(null);

  // Incoming share from Instagram → save immediately, then show the save card.
  useEffect(() => {
    if (!ready || !hasShareIntent) return;
    (async () => {
      console.log('RECOLLECT_SHARE ' + JSON.stringify(shareIntent));
      const parsed = parseShare(shareIntent.text, shareIntent.webUrl);
      resetShareIntent();
      if (!parsed) {
        showToast('Nothing to save in that share. Share a reel or post link.', 'clock');
        return;
      }
      const { item, existed } = await save(parsed, 'share');
      closeDetail();
      setSheet({ itemId: item.id, existed, fromShare: true });
    })().catch((e) => console.error('share failed', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, hasShareIntent]);

  useEffect(() => {
    if (error) console.warn('share intent error', error);
  }, [error]);

  // Android back button: close layers first, then go to Today, then leave.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sheet) {
        setSheet(null);
        return true;
      }
      if (detailId != null) {
        closeDetail();
        return true;
      }
      if (tab !== 'today') {
        setTab('today');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [sheet, detailId, tab, setSheet, closeDetail, setTab]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [tab]);
  useEffect(() => {
    detailScrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [detailId]);

  if (!fontsLoaded || !ready) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={t.accent} />
      </View>
    );
  }

  const content = { paddingTop: insets.top + 14, paddingHorizontal: 18, paddingBottom: 120 + insets.bottom };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <ScrollView ref={scrollRef} contentContainerStyle={content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {tab === 'today' && <Today onAdd={() => setAdding(true)} />}
        {tab === 'library' && <Library />}
        {tab === 'search' && <Search />}
        {tab === 'sort' && <Sort />}
        {tab === 'you' && <You />}
      </ScrollView>

      <TabBar />

      {detailId != null ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: t.bg }]}>
          <ScrollView ref={detailScrollRef} contentContainerStyle={{ ...content, paddingBottom: 40 + insets.bottom }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Detail id={detailId} />
          </ScrollView>
        </View>
      ) : null}

      <SaveSheet />
      <Toast />
      <AddLink visible={adding} onClose={() => setAdding(false)} />
      <ImportScreen />
      <Enricher />
    </View>
  );
}

function TabBar() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { tab, setTab, items } = useStore();
  const inbox = items.filter((i) => !i.sorted).length;
  const tabs: [Tab, string, IconName][] = [
    ['today', 'Today', 'home'],
    ['library', 'Library', 'grid'],
    ['search', '', 'search'],
    ['sort', 'Sort', 'layers'],
    ['you', 'You', 'user'],
  ];
  return (
    <View style={[st.tabbar, { backgroundColor: t.bg, borderTopColor: t.line, paddingBottom: Math.max(insets.bottom, 10) }]}>
      {tabs.map(([k, label, icon]) => {
        const on = tab === k;
        if (k === 'search') {
          return (
            <Pressable key={k} onPress={() => setTab(k)} style={st.tab} accessibilityLabel="Search">
              <View style={[st.mid, { backgroundColor: on ? t.ink : t.accent, borderColor: t.bg, shadowColor: t.accent }]}>
                <Icon name={icon} color={on ? t.bg : t.onAccent} stroke={2.2} />
              </View>
            </Pressable>
          );
        }
        return (
          <Pressable key={k} onPress={() => setTab(k)} style={st.tab}>
            <Icon name={icon} color={on ? t.accent : t.muted} />
            <Text style={{ fontFamily: F.bodySemi, fontSize: 10.5, color: on ? t.accent : t.muted }}>{label}</Text>
            {k === 'sort' && inbox > 0 ? (
              <View style={[st.badge, { backgroundColor: t.accent }]}>
                <Text style={{ fontFamily: F.mono, fontSize: 10, color: t.onAccent }}>{inbox > 99 ? '99+' : inbox}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function Toast() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { toast } = useStore();
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!toast) return;
    Animated.timing(anim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    const h = setTimeout(() => Animated.timing(anim, { toValue: 0, duration: 220, useNativeDriver: true }).start(), 2600);
    return () => clearTimeout(h);
  }, [toast, anim]);
  if (!toast) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        st.toast,
        {
          bottom: 100 + insets.bottom,
          backgroundColor: t.ink,
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
        },
      ]}
    >
      <Icon name={toast.icon} color={t.accent} />
      <Text style={{ flex: 1, fontFamily: F.bodySemi, fontSize: 14, color: t.bg }}>{toast.msg}</Text>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  tabbar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', borderTopWidth: 1, paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, height: 56 },
  mid: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginTop: -24, borderWidth: 4, elevation: 6 },
  badge: { position: 'absolute', top: 2, left: '55%', minWidth: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  toast: { position: 'absolute', left: 16, right: 16, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', gap: 10, alignItems: 'center' },
});
