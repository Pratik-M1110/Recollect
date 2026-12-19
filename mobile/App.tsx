// Recollect: save Instagram reels in one tap, find them again by what they were about.
import { Freeze } from 'react-freeze';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, BackHandler, Easing, Pressable, ScrollView, StyleSheet, Text, useColorScheme, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShareIntent } from 'expo-share-intent';
import { useFonts } from 'expo-font';
import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque';
import { HankenGrotesk_400Regular, HankenGrotesk_500Medium, HankenGrotesk_600SemiBold, HankenGrotesk_700Bold } from '@expo-google-fonts/hanken-grotesk';

import { StoreProvider, useStore, type Tab } from './src/store';
import { F, ThemeProvider, themeFor, useTheme } from './src/theme';
import { Icon, type IconName } from './src/icons';
import { Aurora, setAmbient, skyScroll } from './src/ui';
import { parseShare } from './src/instagram';
import { Enricher, IgLogin, useZooming } from './src/embed';
import { Home } from './src/screens/Home';
import { Topics } from './src/screens/Topics';
import { Discover } from './src/screens/Discover';
import { Search } from './src/screens/Search';
import { Detail } from './src/screens/Detail';
import { SaveSheet } from './src/screens/SaveSheet';
import { AddLink } from './src/screens/AddLink';
import { ImportScreen } from './src/screens/Import';
import { Journal } from './src/screens/Journal';
import { History } from './src/screens/History';

export default function App() {
  const [fontsLoaded] = useFonts({
    BricolageGrotesque_700Bold,
    HankenGrotesk_400Regular,
    HankenGrotesk_500Medium,
    HankenGrotesk_600SemiBold,
    HankenGrotesk_700Bold,
  });
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Themed>
          <Shell fontsLoaded={fontsLoaded} />
        </Themed>
      </StoreProvider>
    </SafeAreaProvider>
  );
}

/** Light, dark, or the phone's setting (store.themeMode). */
function Themed({ children }: { children: React.ReactNode }) {
  const { themeMode } = useStore();
  const system = useColorScheme();
  const theme = themeFor(themeMode, system);
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.bg).catch(() => {});
  }, [theme.bg]);
  return <ThemeProvider value={theme}>{children}</ThemeProvider>;
}

function Shell({ fontsLoaded }: { fontsLoaded: boolean }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { ready, dbOpen, tab, setTab, detailId, closeDetail, sheet, setSheet, save, showToast, topicOpen, openTopic, addOpen, setAddOpen } = useStore();
  const { hasShareIntent, shareIntent, resetShareIntent, error } = useShareIntent();
  const homeRef = useRef<ScrollViewInstance>(null);
  // Decorative loops run only when they can be seen: app in front, a screen that shows the sky,
  // and a touch in the last 12 seconds. Any touch wakes them again.
  const lastTouch = useRef(Date.now());
  const [idle, setIdle] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    const iv = setInterval(() => {
      if (Date.now() - lastTouch.current > 12000) setIdle(true);
    }, 3000);
    return () => {
      sub.remove();
      clearInterval(iv);
    };
  }, []);
  const wake = useCallback(() => {
    lastTouch.current = Date.now();
    setIdle(false);
  }, []);
  useEffect(() => setAmbient(active && !idle && tab !== 'discover' && detailId == null), [active, idle, tab, detailId]);
  // Home scroll drives the star sky on the native thread, so scrolling never waits on JavaScript.
  const onHomeScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { y: skyScroll } } }], { useNativeDriver: true }), []);
  const { height: winH } = useWindowDimensions();
  const [playerAway, setPlayerAway] = useState(false);
  const searchRef = useRef<ScrollViewInstance>(null);
  const topicsRef = useRef<ScrollViewInstance>(null);
  // Tabs are built once, on first visit, then kept alive (frozen while hidden), so switching is instant.
  const [visited, setVisited] = useState<Set<Tab>>(() => new Set<Tab>(['home']));
  useEffect(() => {
    setVisited((v) => (v.has(tab) ? v : new Set(v).add(tab)));
  }, [tab]);
  // Build Discover quietly a moment after start, so even the first tap on it is quick.
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => setVisited((v) => (v.has('discover') ? v : new Set(v).add('discover'))), 1500);
    return () => clearTimeout(id);
  }, [ready]);
  // Tapping the tab you're already on scrolls it back to the top.
  const reselect = useCallback((k: Tab) => {
    const ref = k === 'home' ? homeRef : k === 'search' ? searchRef : k === 'topics' ? topicsRef : null;
    ref?.current?.scrollTo({ y: 0, animated: true });
  }, []);
  const detailScrollRef = useRef<ScrollViewInstance>(null);
  const zoomLock = useZooming();

  // Incoming share from Instagram → save immediately (as soon as the database is open, without
  // waiting for the rest of the app to load), then show the save card.
  useEffect(() => {
    if (!dbOpen || !hasShareIntent) return;
    (async () => {
      console.log('RECOLLECT_SHARE ' + JSON.stringify(shareIntent));
      const parsed = parseShare(shareIntent.text, shareIntent.webUrl);
      resetShareIntent();
      if (!parsed) {
        showToast('Nothing to save in that share. Share a reel or post link.');
        return;
      }
      const { item, existed } = await save(parsed, 'share');
      closeDetail();
      setSheet({ itemId: item.id, existed, fromShare: true });
    })().catch((e) => console.error('share failed', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbOpen, hasShareIntent]);

  useEffect(() => {
    if (error) console.warn('share intent error', error);
  }, [error]);

  // Android back button: close layers first, then go Home, then leave.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sheet) return setSheet(null), true;
      if (detailId != null) return closeDetail(), true;
      if (tab === 'topics' && topicOpen) return openTopic(null), true;
      if (tab !== 'home') return setTab('home'), true;
      return false;
    });
    return () => sub.remove();
  }, [sheet, detailId, tab, topicOpen, setSheet, closeDetail, setTab, openTopic]);

  useEffect(() => {
    topicsRef.current?.scrollTo({ y: 0, animated: false });
  }, [topicOpen]);
  useEffect(() => {
    detailScrollRef.current?.scrollTo({ y: 0, animated: false });
    setPlayerAway(false);
  }, [detailId]);

  if (!fontsLoaded || !ready) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <ActivityIndicator color={t.accent} />
          <Text style={{ color: t.muted }}>{hasShareIntent || sheet ? 'Saving your reel…' : 'Sorting your saves…'}</Text>
        </View>
        {/* A share is confirmed right away, even while the rest of the app is still loading. */}
        {fontsLoaded && sheet ? <SaveSheet /> : null}
      </View>
    );
  }

  const content = { paddingTop: insets.top + 12, paddingHorizontal: 18, paddingBottom: 110 + insets.bottom };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} onTouchStart={wake}>
      <Aurora />
      <StatusBar style="light" />
      <Pane on={tab === 'home'}>
        <Animated.ScrollView ref={homeRef} contentContainerStyle={content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} scrollEventThrottle={16} onScroll={onHomeScroll}>
          <Home />
        </Animated.ScrollView>
      </Pane>
      {visited.has('discover') ? (
        <Pane on={tab === 'discover'} style={{ bottom: TAB_H + TAB_GAP + Math.max(insets.bottom, 8) }}>
          <Discover />
        </Pane>
      ) : null}
      {visited.has('search') ? (
        <Pane on={tab === 'search'}>
          <ScrollView ref={searchRef} contentContainerStyle={content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Search />
          </ScrollView>
        </Pane>
      ) : null}
      {visited.has('topics') ? (
        <Pane on={tab === 'topics'}>
          <ScrollView ref={topicsRef} contentContainerStyle={content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <FadeIn key={topicOpen ?? 'list'}>
              <Topics />
            </FadeIn>
          </ScrollView>
        </Pane>
      ) : null}

      <TabBar onReselect={reselect} />
      {/* keep scrolled content from running under the clock and status icons */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: t.bg }} />

      {detailId != null ? (
        <SlideIn key={detailId} style={[StyleSheet.absoluteFill, { backgroundColor: t.bg }]}>
          <Aurora />
          <ScrollView
            ref={detailScrollRef}
            scrollEnabled={!zoomLock}
            contentContainerStyle={{ ...content, paddingBottom: 40 + insets.bottom }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={100}
            onScroll={(e) => {
              // Same player height as Detail uses; pause once more than half of it is off screen.
              const playerH = Math.max(380, Math.min(620, winH * 0.64));
              const away = e.nativeEvent.contentOffset.y > 70 + playerH * 0.55;
              if (away !== playerAway) setPlayerAway(away);
            }}
          >
            <Detail id={detailId} playerAway={playerAway} />
          </ScrollView>
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: t.bg }} />
        </SlideIn>
      ) : null}

      <SaveSheet />
      <Toast />
      <AddLink visible={addOpen} onClose={() => setAddOpen(false)} />
      <ImportScreen />
      <Journal />
      <History />
      <Enricher />
      <IgLogin />
    </View>
  );
}

/**
 * One tab's screen. Hidden tabs stay mounted (keeping scroll position and state) but are frozen,
 * so they don't re-render in the background. Freezing waits one render after hiding, so the
 * screen first sees it's hidden (Discover stops its player then).
 */
function Pane({ on, children, style }: { on: boolean; children: React.ReactNode; style?: object }) {
  const [frozen, setFrozen] = useState(false);
  useEffect(() => {
    if (on) setFrozen(false);
    else {
      const id = setTimeout(() => setFrozen(true), 50);
      return () => clearTimeout(id);
    }
  }, [on]);
  return (
    // Hidden tabs are parked off-screen (not display:none) so they keep their real size and
    // Discover can lay out its first reel before you ever open it.
    <View pointerEvents={on ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, style, on ? null : { transform: [{ translateX: 100000 }] }]}>
      <Freeze freeze={!on && frozen}>{children}</Freeze>
    </View>
  );
}

function TabBar({ onReselect }: { onReselect: (k: Tab) => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { tab, setTab } = useStore();
  const tabs: [Tab, string, IconName][] = [
    ['home', 'Home', 'home'],
    ['discover', 'Discover', 'compass'],
    ['search', 'Search', 'search'],
    ['topics', 'Topics', 'grid'],
  ];
  return (
    // Solid bar flush with the bottom edge; the active tab is white with a short accent line above it.
    <View style={[st.tabbar, { height: TAB_H + TAB_GAP + Math.max(insets.bottom, 8), paddingBottom: TAB_GAP + Math.max(insets.bottom, 8), backgroundColor: t.glassStrong, borderTopColor: t.glassLine }]}>
      {tabs.map(([k, label, icon]) => {
        const on = tab === k;
        return (
          <Pressable key={k} onPressIn={() => (on ? onReselect(k) : setTab(k))} style={st.tab} accessibilityLabel={label}>
            <View style={{ position: 'absolute', top: 0, width: 22, height: 3, borderRadius: 2, backgroundColor: '#ffffff', opacity: on ? 1 : 0 }} />
            <Icon name={icon} color={on ? '#fff' : t.muted} stroke={on ? 2.3 : 1.8} />
            <Text style={{ fontFamily: on ? F.bold : F.medium, fontSize: 11.5, color: on ? '#fff' : t.muted }}>{label}</Text>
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
    Animated.timing(anim, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    const h = setTimeout(() => Animated.timing(anim, { toValue: 0, duration: 200, useNativeDriver: true }).start(), 2400);
    return () => clearTimeout(h);
  }, [toast, anim]);
  if (!toast) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        st.toast,
        { bottom: TAB_H + TAB_GAP + 14 + Math.max(insets.bottom, 8), backgroundColor: t.dark ? 'rgba(30,41,59,0.92)' : 'rgba(15,23,42,0.9)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] },
      ]}
    >
      <Icon name="check" color="#93c5fd" />
      <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14, color: '#fff' }}>{toast.msg}</Text>
    </Animated.View>
  );
}

const TAB_H = 60; // tab bar height above the bottom padding
const TAB_GAP = 4; // extra padding under the tab icons, above the safe-area inset

const st = StyleSheet.create({
  tabbar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', borderTopWidth: 1, paddingHorizontal: 4 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  toast: { position: 'absolute', left: 16, right: 16, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', gap: 10, alignItems: 'center' },
});

/** Content that fades and rises in slightly when a tab opens (native-driven, so it stays smooth). */
function FadeIn({ children, style }: { children: React.ReactNode; style?: object }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 130, useNativeDriver: true }).start();
  }, [v]);
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }]}>{children}</Animated.View>;
}

/** A reel page slides in from the right, like opening a page in any app. */
function SlideIn({ children, style }: { children: React.ReactNode; style?: object }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 170, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v]);
  return <Animated.View style={[style, { opacity: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }), transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) }] }]}>{children}</Animated.View>;
}
