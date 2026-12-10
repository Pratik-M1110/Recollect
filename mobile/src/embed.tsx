// Instagram's public embed page (instagram.com/reel/<code>/embed/) — the same
// player websites use. We show it in Quick sort and Reel detail, and read the
// creator name + caption from it so search and sorting have real text.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { embedUrl } from './instagram';
import type { Item } from './db';
import { useStore } from './store';
import { useTheme } from './theme';
import { guessFor } from './logic';

// Runs inside the embed page. The page layout changes over time, so try
// several selectors and fall back to profile links. Never throws.
const READER_JS = `
(function () {
  var tries = 0;
  var BAD = ['p', 'reel', 'reels', 'tv', 'explore', 'accounts', 'about', 'legal', 'developer', 'direct', 'stories'];
  function text(el) { return el ? (el.innerText || el.textContent || '').trim() : ''; }
  function userFromLinks() {
    var links = document.querySelectorAll('a[href]');
    for (var i = 0; i < links.length; i++) {
      var m = (links[i].getAttribute('href') || '').match(/instagram\\.com\\/([A-Za-z0-9._]{2,30})\\/?(?:\\?|$)/);
      if (m && BAD.indexOf(m[1].toLowerCase()) < 0) return m[1];
    }
    return '';
  }
  function grab() {
    tries++;
    var user = '';
    var sels = ['.UsernameText', '.CaptionUsername', '.Username', 'header a'];
    for (var i = 0; i < sels.length && !user; i++) user = text(document.querySelector(sels[i]));
    if (!user || /\\s/.test(user)) user = userFromLinks();
    var capEl = document.querySelector('.Caption') || document.querySelector('[class*="Caption"]');
    var cap = '';
    if (capEl) {
      var clone = capEl.cloneNode(true);
      var junk = clone.querySelectorAll('.CaptionUsername, .CaptionComments, [class*="Comments"]');
      for (var j = 0; j < junk.length; j++) junk[j].parentNode.removeChild(junk[j]);
      cap = text(clone);
    }
    if (cap && user && cap.indexOf(user) === 0) cap = cap.slice(user.length).trim();
    cap = cap.replace(/View all [0-9,.]+ comments?$/i, '').trim();
    if ((user && cap) || tries >= 16) {
      var dump = cap ? '' : (document.body ? text(document.body) : '');
      window.ReactNativeWebView.postMessage(JSON.stringify({ user: user, caption: cap, dump: dump.slice(0, 600) }));
    } else {
      setTimeout(grab, 500);
    }
  }
  try { grab(); } catch (e) { window.ReactNativeWebView.postMessage(JSON.stringify({ user: '', caption: '', error: String(e) })); }
})();
true;
`;

type Read = { user?: string; caption?: string };

function useApplyRead(item: Item) {
  const { update, items, cats } = useStore();
  return (e: WebViewMessageEvent) => {
    let d: Read & { dump?: string } = {};
    try {
      d = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    console.log(
      `RECOLLECT_READ #${item.id} user=${d.user || '-'} caption=${(d.caption || '').length} chars` +
        (d.caption ? '' : ` | page text: ${(d.dump || '').replace(/\s+/g, ' ').slice(0, 300)}`),
    );
    const patch: Parameters<typeof update>[1] = {};
    if (d.user && !item.creator) patch.creator = d.user;
    if (d.caption && !item.caption) patch.caption = d.caption.slice(0, 4000);
    // Only mark as fully read once we have a caption; a creator alone may be retried by the detail view.
    patch.enriched = d.caption || item.caption ? 1 : d.user ? 1 : 2;

    // Auto-file: nobody picked a category yet → use the best guess (creator history, then caption words).
    if (!item.cats.length && !item.filedBy) {
      const g = guessFor({ ...item, ...patch, creator: patch.creator ?? item.creator, caption: patch.caption ?? item.caption }, items, cats);
      if (g) {
        patch.cats = [g.cat];
        patch.sorted = true;
        patch.filedBy = g.why;
      }
    }
    update(item.id, patch).catch(() => {});
  };
}

/** Visible player. Taps on links inside the embed open the Instagram app instead. */
export function Embed({ item, height, style }: { item: Item; height: number; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const uri = embedUrl(item.kind, item.shortcode);
  const onMessage = useApplyRead(item);
  const [loading, setLoading] = useState(true);
  if (!uri) return null;
  return (
    <View style={[{ height, borderRadius: 20, overflow: 'hidden', backgroundColor: t.surface2 }, style]}>
      <WebView
        source={{ uri }}
        style={{ backgroundColor: 'transparent' }}
        injectedJavaScript={READER_JS}
        onMessage={onMessage}
        onLoadEnd={() => setLoading(false)}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(req) => {
          if (req.url.includes('/embed') || req.url === uri || req.url.startsWith('about:')) return true;
          if (req.isTopFrame === false) return true;
          Linking.openURL(req.url).catch(() => {});
          return false;
        }}
      />
      {loading ? (
        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={t.accent} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * Invisible worker: reads creator + caption for saves that haven't been read
 * yet, one at a time, newest first. Gives up on an item after 20 s.
 */
export function Enricher() {
  const { items, ready } = useStore();
  const next = ready ? items.find((i) => i.enriched === 0 && i.shortcode && i.kind !== 'link') : undefined;
  // Pause between reels so a big import doesn't hammer Instagram (new shares still go first: list is newest-first).
  const [gapDone, setGapDone] = useState(true);
  const lastId = useRef<number | null>(null);
  useEffect(() => {
    if (!next || next.id === lastId.current) return;
    if (lastId.current === null) {
      lastId.current = next.id;
      return;
    }
    lastId.current = next.id;
    setGapDone(false);
    const h = setTimeout(() => setGapDone(true), 2500);
    return () => clearTimeout(h);
  }, [next?.id]);
  if (!next || !gapDone) return null;
  return <EnrichOne key={next.id} item={next} />;
}

function EnrichOne({ item }: { item: Item }) {
  const { update } = useStore();
  const onMessage = useApplyRead(item);
  const done = useRef(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!done.current) update(item.id, { enriched: 2 }).catch(() => {});
    }, 20000);
    return () => clearTimeout(timer);
  }, [item.id, update]);
  const uri = embedUrl(item.kind, item.shortcode)!;
  return (
    <View style={{ position: 'absolute', width: 320, height: 640, left: -1000, top: 0, opacity: 0 }} pointerEvents="none">
      <WebView
        source={{ uri }}
        injectedJavaScript={READER_JS}
        mediaPlaybackRequiresUserAction
        onMessage={(e) => {
          done.current = true;
          onMessage(e);
        }}
        onError={() => {
          done.current = true;
          update(item.id, { enriched: 2 }).catch(() => {});
        }}
      />
    </View>
  );
}
