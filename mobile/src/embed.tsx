// Instagram's public embed page (instagram.com/reel/<code>/embed/captioned/) — the same
// player websites use, no login. We show it in Reel detail, and read the creator,
// caption and cover image from it so search, topics and covers have real data.
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Animated, AppState, Easing, FlatList, Image, PanResponder, Modal, Pressable, StatusBar, Text, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { embedUrl } from './instagram';
import type { Item } from './db';
import { useStore } from './store';
import { F, useTheme } from './theme';
import { Icon } from './icons';
import { topicsFor } from './topics';
import { factText } from './facts';
import { dropWanted, onWanted, saveThumb, wantedIds } from './thumbs';
import { onEnded, onLeave, onTick, rateJs, TICK_JS, useRate } from './listen';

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
  function cover() {
    var im = document.querySelector('img.EmbeddedMediaImage') || document.querySelector('.EmbeddedMedia img');
    if (!im) {
      var imgs = document.querySelectorAll('img');
      for (var k = 0; k < imgs.length; k++) {
        var s = imgs[k].currentSrc || imgs[k].src || '';
        if (/cdninstagram|fbcdn/.test(s) && (imgs[k].naturalWidth || imgs[k].width) > 150) { im = imgs[k]; break; }
      }
    }
    if (im) return im.currentSrc || im.src || '';
    var v = document.querySelector('video');
    return (v && v.poster) || '';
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
    var img = cover();
    var body = document.body ? text(document.body) : '';
    // Licensed-music reels: Instagram swaps the player for a "Watch on Instagram" button.
    var blocked = /Watch on Instagram/i.test(body) && !/Watch again/i.test(body);
    // Deleted or made private: the embed shows a "may be broken / removed" page.
    var gone = /may have been removed|link to this (photo|video|photo or video) may be broken/i.test(body);
    if (gone || (user && cap && img) || tries >= 16) {
      var dump = cap ? '' : body;
      window.ReactNativeWebView.postMessage(JSON.stringify({ user: user, caption: cap, img: img, blocked: blocked, gone: gone, ok: gone || !!(user || img), dump: dump.slice(0, 600) }));
    } else {
      setTimeout(grab, 500);
    }
  }
  try { grab(); } catch (e) { window.ReactNativeWebView.postMessage(JSON.stringify({ user: '', caption: '', error: String(e) })); }
})();
true;
`;

type Read = { muted?: number; hlock?: number; sidecar?: number; vpage?: number; user?: string; caption?: string; img?: string; blocked?: boolean; gone?: boolean; ok?: boolean; dump?: string; ended?: boolean; tick?: [number, number, number, number, number] };

// Where each reel was last playing, so full screen opens at the same moment and closing it
// comes back to where full screen got to.
const lastPos = new Map<number, number>();
// How many players show each reel (the small one stays, paused, under full screen).
const openPlayers = new Map<number, number>();

/** Playback progress → "AI listens", the chosen speed, and stopping the listener when the player goes away. */
function usePlayerExtras(item: Item, web: React.RefObject<React.ComponentRef<typeof WebView> | null>, paused?: boolean, startAt?: number) {
  const { update, showToast } = useStore();
  const rate = useRate();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      if (rate === 1) return;
    }
    web.current?.injectJavaScript(rateJs(rate));
  }, [rate, web]);
  useEffect(() => {
    const id = item.id;
    openPlayers.set(id, (openPlayers.get(id) ?? 0) + 1);
    return () => {
      const n = (openPlayers.get(id) ?? 1) - 1;
      if (n > 0) openPlayers.set(id, n);
      else {
        openPlayers.delete(id);
        onLeave(id);
      }
    };
  }, [item.id]);
  useSoundSync(web);
  const itemRef = useRef(item);
  itemRef.current = item;
  // Jump to a moment once the video reports in: where full screen opened, or where it left off.
  const pending = useRef<number | null>(startAt ?? null);
  const own = useRef(0);
  const pausedRef = useRef(!!paused);
  useEffect(() => {
    if (pausedRef.current && !paused) {
      const p = lastPos.get(item.id);
      if (p != null && Math.abs(p - own.current) > 1.5) pending.current = p;
    }
    pausedRef.current = !!paused;
  }, [paused, item.id]);
  // Seek bar: where the video is (0..1), moved smoothly between the twice-a-second reports.
  const frac = useRef(new Animated.Value(0)).current;
  const [dur, setDur] = useState(0);
  const scrubbing = useRef(false);
  return {
    js: TICK_JS + (rate !== 1 ? rateJs(rate) : ''),
    tick: (t: [number, number, number, number, number]) => {
      const [pos, d, playing, r] = t;
      own.current = pos;
      if (pending.current != null && d > 0) {
        const to = Math.min(pending.current, Math.max(0, d - 0.5));
        pending.current = null;
        if (Math.abs(to - pos) > 1.5) web.current?.injectJavaScript(seekJs(to));
      }
      if (playing && !pausedRef.current) lastPos.set(itemRef.current.id, pos);
      if (d > 0 && Math.abs(d - dur) > 0.5) setDur(d);
      if (d > 0 && !scrubbing.current) {
        frac.stopAnimation();
        frac.setValue(Math.min(1, pos / d));
        if (playing) Animated.timing(frac, { toValue: Math.min(1, (pos + 0.5 * (r || 1)) / d), duration: 500, easing: Easing.linear, useNativeDriver: true }).start();
      }
      // A player held still under full screen stays quiet, so "AI listens" follows the one playing.
      if (!pausedRef.current) onTick({ item: itemRef.current, update, toast: showToast }, t);
    },
    seek: { frac, dur, scrubbing, to: (sec: number) => web.current?.injectJavaScript(seekJs(sec)) },
  };
}

const seekJs = (sec: number) =>
  `(function () { var v = document.querySelector('video.rc-v') || document.querySelector('video'); if (!v) return; v.currentTime = ${sec.toFixed(2)}; if (v.paused && !window.__rcHold) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } })(); true;`;

const clock = (s: number) => {
  const x = Math.max(0, Math.round(s));
  return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`;
};

type Seek = { frac: Animated.Value; dur: number; scrubbing: React.MutableRefObject<boolean>; to: (sec: number) => void };

/**
 * Instagram-style seek bar along the bottom of the video: a thin line that fills as it plays.
 * Touch and drag to scrub (it thickens and shows the time); let go to jump there.
 */
function SeekBar({ seek }: { seek: Seek }) {
  const [drag, setDrag] = useState<number | null>(null);
  const geo = useRef({ left: 0, w: 1 });
  const live = useRef(seek);
  live.current = seek;
  const dragRef = useRef<number | null>(null);
  const set = (x: number) => {
    const v = Math.max(0, Math.min(1, x));
    dragRef.current = v;
    setDrag(v);
  };
  const finish = (go: boolean) => {
    const v = dragRef.current;
    const s = live.current;
    if (go && v != null && s.dur > 0) {
      s.frac.setValue(v);
      s.to(v * s.dur);
    }
    dragRef.current = null;
    setDrag(null);
    setTimeout(() => (s.scrubbing.current = false), 600); // let the video catch up before following it again
    setZooming(false);
  };
  const pr = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        setZooming(true); // hold the page still while scrubbing
        live.current.scrubbing.current = true;
        geo.current.left = e.nativeEvent.pageX - e.nativeEvent.locationX;
        set(e.nativeEvent.locationX / geo.current.w);
      },
      onPanResponderMove: (_, g) => set((g.moveX - geo.current.left) / geo.current.w),
      onPanResponderRelease: () => finish(true),
      onPanResponderTerminate: () => finish(true),
    }),
  ).current;

  const on = drag != null;
  return (
    <View
      {...pr.panHandlers}
      onLayout={(e) => (geo.current.w = Math.max(1, e.nativeEvent.layout.width))}
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 26, justifyContent: 'flex-end' }}
      accessibilityRole="adjustable"
      accessibilityLabel="Seek"
    >
      {on ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 22, left: 0, right: 0, alignItems: 'center' }}>
          <Text style={{ fontFamily: F.bold, fontSize: 15, color: '#fff', backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' }}>
            {clock(drag * seek.dur)} / {clock(seek.dur)}
          </Text>
        </View>
      ) : null}
      <View pointerEvents="none" style={{ height: on ? 6 : 3, backgroundColor: 'rgba(255,255,255,0.28)', overflow: 'visible' }}>
        {on ? (
          <>
            <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${drag * 100}%`, backgroundColor: '#fff' }} />
            <View style={{ position: 'absolute', top: -5, left: `${drag * 100}%`, marginLeft: -8, width: 16, height: 16, borderRadius: 8, backgroundColor: '#fff' }} />
          </>
        ) : (
          <Animated.View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, right: 0, backgroundColor: '#fff', transformOrigin: 'left', transform: [{ scaleX: seek.frac }] }} />
        )}
      </View>
    </View>
  );
}

function useApplyRead(item: Item) {
  const { update } = useStore();
  return (e: WebViewMessageEvent) => {
    let d: Read = {};
    try {
      d = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (__DEV__) console.log(`RECOLLECT_READ #${item.id} user=${d.user || '-'} caption=${(d.caption || '').length} img=${d.img ? 'yes' : 'no'}`);
    const patch: Parameters<typeof update>[1] = {};
    if (d.user && !item.creator) patch.creator = d.user;
    if (d.caption && !item.caption) patch.caption = d.caption.slice(0, 4000);
    if (item.enriched !== 1) patch.enriched = d.caption || item.caption || d.user ? 1 : 2;
    if (d.ok) {
      const play = d.gone ? 3 : d.blocked ? 2 : 1;
      if (item.play !== play) patch.play = play;
    }
    // A caption arrived: give the reel its topic (unless you picked one).
    if (patch.caption && item.filedBy !== 'you') {
      const p = topicsFor({ caption: patch.caption, title: item.title, note: item.note, folders: item.folders });
      patch.cats = p.topics;
      patch.filedBy = p.why.length ? `Mentions ${p.why.join(', ')}` : '';
    }
    if (Object.keys(patch).length) update(item.id, patch).catch(() => {});
    if (!item.thumb) {
      if (d.img) {
        saveThumb(d.img, item.shortcode ?? String(item.id))
          .then((uri) => update(item.id, { thumb: uri, thumbState: 1 }))
          .catch(() => update(item.id, { thumbState: 2 }).catch(() => {}));
      } else update(item.id, { thumbState: 2 }).catch(() => {});
    }
    dropWanted(item.id);
  };
}

// Visible player only: show just the video, edge to edge, on black. Recollect shows the
// title, creator and caption itself, so Instagram's header, likes and caption are hidden.
const CLEAN_JS = `
(function () {
  var css = 'html,body{background:#000!important;margin:0!important;overflow:hidden!important}' +
    '.Embed{border:0!important;border-radius:0!important;background:#000!important;max-width:none!important}' +
    '.Header,.HoverCard,.Feedback,.SocialProof,.Caption,.Footer,.CaptionComments{display:none!important}' +
    '.Content.EmbedFrame{position:fixed!important;top:0;left:0;right:0;bottom:0;height:100vh!important;padding:0!important;background:#000!important}' +
    '.EmbeddedMedia,.EmbedVideo,.EmbedVideo>div,.EmbedVideo>div>div{position:absolute!important;inset:0!important;height:100%!important;width:100%!important;padding:0!important}' +
    '.EmbeddedMediaImage,video{width:100%!important;height:100%!important;object-fit:contain!important;background:#000!important}' +
    // Multi-photo posts keep their own height: centre them on the screen instead of at the top.
    '.EmbedSidecar{position:absolute!important;top:50%!important;left:0!important;right:0!important;transform:translateY(-50%)!important;margin:0!important}';
  // Runs twice (before and after load: the early hook doesn't always fire on Android).
  if (document.getElementById('rc-clean')) return;
  var st = document.createElement('style');
  st.id = 'rc-clean';
  st.textContent = css;
  (document.head || document.documentElement).appendChild(st);
})();
true;
`;

// Runs in the visible player only: start playback by itself (feed autoplay) and tell the app
// when the reel ends, so it can replay here instead of sending you to Instagram.
const playerJs = (autoplay: boolean) => `
(function () {
  var started = false, n = 0;
  function media() {
    return document.querySelector('video') || document.querySelector('.EmbeddedMedia') || document.querySelector('[class*="EmbeddedMedia"]');
  }
  function kick() {
    n++;
    var v = document.querySelector('video');
    if (v && !v.paused) { started = true; return; }
    // Held back (the next reel in full screen): load it now, silently and still, and stop once the
    // video is ready; it starts the moment it's let go.
    if (window.__rcHold && v && v.readyState >= 2) return;
    var m = media();
    if (m) {
      var r = m.getBoundingClientRect();
      var el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (el) el.click();
      if (v) { try { v.play(); } catch (e) {} }
    }
    if (!started && n < 12) setTimeout(kick, 600);
  }
  if (${autoplay ? 'true' : 'false'}) {
    setTimeout(kick, 900);
    window.__rcKick = function () { n = 0; started = false; kick(); };
    // While held, anything that starts playing is muted and stopped at once (it still buffers).
    document.addEventListener('play', function (e) {
      if (window.__rcHold && e.target && e.target.tagName === 'VIDEO') { e.target.muted = true; e.target.pause(); window.__rcPreMuted = true; }
    }, true);
  }
  var told = false;
  function check() {
    var b = document.body ? (document.body.textContent || '') : '';
    if (!/Watch again/i.test(b)) return;
    hideEnd();
    if (!told) {
      told = true;
      window.ReactNativeWebView.postMessage(JSON.stringify({ ended: true }));
    }
  }
  // Catch Instagram's end screen the moment it's added, before it's ever drawn.
  var queued = false;
  new MutationObserver(function () {
    if (queued) return;
    queued = true;
    Promise.resolve().then(function () { queued = false; check(); });
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  document.addEventListener('ended', function (e) {
    if (e.target && e.target.tagName === 'VIDEO') { told = true; window.ReactNativeWebView.postMessage(JSON.stringify({ ended: true })); setTimeout(check, 0); }
  }, true);
  setInterval(check, 700);
  // Instagram's own end screen (white play triangle, "Watch again on Instagram"): hidden, so only
  // Recollect's Watch again shows, over the reel's last frame.
  function hideEnd() {
    var hide = function (e) { e.style.setProperty('visibility', 'hidden', 'important'); };
    document.querySelectorAll('a,button,span,div').forEach(function (e) {
      var t = e.textContent || '';
      if (t.length < 60 && /Watch again/i.test(t) && !e.querySelector('img,video,picture,canvas')) hide(e);
    });
    var v = document.querySelector('video');
    var box = (v || media() || document.body).getBoundingClientRect();
    [0.5, 0.42, 0.58].forEach(function (y) {
      var els = document.elementsFromPoint(box.left + box.width / 2, box.top + box.height * y);
      for (var i = 0; i < els.length; i++) {
        var e = els[i];
        if (e === document.body || e === document.documentElement) break;
        // Keep the picture: the video, its last frame, and anything holding them.
        if (/^(IMG|VIDEO|PICTURE|CANVAS)$/.test(e.tagName) || e.querySelector('img,video,picture,canvas')) continue;
        if (getComputedStyle(e).backgroundImage !== 'none') continue;
        hide(e);
      }
    });
  }
})();
true;
`;


/**
 * Visible player. Nothing in it ever opens another app: a reel that ends replays here, and
 * for reels Instagram won't play outside its app (licensed music) we show our own card.
 */
// Pause every video on the page (remembering which were playing), or resume those.
const holdJs = (hold: boolean) =>
  hold
    ? `window.__rcHold = true; window.__rcWas = []; document.querySelectorAll('video').forEach(function (v) { if (!v.paused) { window.__rcWas.push(v); v.pause(); } }); true;`
    : `window.__rcHold = false; if (window.__rcPreMuted) { window.__rcPreMuted = false; document.querySelectorAll('video').forEach(function (v) { v.muted = !!window.__rcMuted; }); if (window.__rcApplyMute) window.__rcApplyMute(); } (window.__rcWas || []).forEach(function (v) { try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }); window.__rcWas = []; if (window.__rcKick) window.__rcKick(); true;`;

// Sound on/off, shared by every player like Instagram's: mute one reel and the next one
// starts muted too. Lasts until the app closes.
let soundOff = false;
const soundSubs = new Set<(off: boolean) => void>();
function setSoundOff(off: boolean) {
  if (off === soundOff) return;
  soundOff = off;
  soundSubs.forEach((f) => f(off));
}
const muteFlagJs = () => `window.__rcMuted = ${soundOff ? 'true' : 'false'}; true;`;

const subscribeSound = (f: () => void) => {
  soundSubs.add(f);
  return () => {
    soundSubs.delete(f);
  };
};

/** Instagram's speaker button: sound off / on for this reel and the ones after it. */
function SoundBtn() {
  const off = useSyncExternalStore(subscribeSound, () => soundOff);
  return (
    <Pressable
      onPress={() => setSoundOff(!off)}
      hitSlop={10}
      accessibilityLabel={off ? 'Turn sound on' : 'Turn sound off'}
      style={{ position: 'absolute', top: 12, right: 12, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name={off ? 'soundOff' : 'sound'} size={18} color="#fff" stroke={2} />
    </Pressable>
  );
}

/** Keeps a player's sound in step when another player changes it. */
function useSoundSync(web: React.RefObject<React.ComponentRef<typeof WebView> | null>) {
  useEffect(() => {
    const f = (off: boolean) => web.current?.injectJavaScript(`window.__rcMuted = ${off}; if (window.__rcApplyMute) window.__rcApplyMute(); true;`);
    soundSubs.add(f);
    return () => {
      soundSubs.delete(f);
    };
  }, [web]);
}

// Instagram's gestures on the video, in both players:
//   tap = pause / play (a play icon stays in the middle while paused)
//   press and hold = pause while your finger is down, play again when you let go
// Sound is the speaker button on the player (SoundBtn). Swipes and scrolls are left alone,
// and so is the very first tap that starts a reel.
const gestureJs = (full: boolean) => `
(function () {
  if (window.__rcGest) return;
  window.__rcGest = true;
  var st = document.createElement('style');
  // Instagram's own white play triangle (shown while paused) is hidden: Recollect shows its own.
  // Only made invisible, so Instagram's tap that first starts a reel still lands on it.
  st.textContent = 'html,body,video{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important}' +
    '[role=button][aria-label="Play"],[role=button][aria-label="Pause"]{opacity:0!important}' +
    '#rc-snd{position:fixed;left:50%;top:50%;width:72px;height:72px;margin:-36px 0 0 -36px;border-radius:36px;background:rgba(0,0,0,.55);' +
    'display:flex;align-items:center;justify-content:center;z-index:2147483647;pointer-events:none;opacity:0;transform:scale(.8);transition:opacity .18s,transform .18s;visibility:visible!important}' +
    '#rc-snd.on{opacity:1;transform:scale(1)}#rc-snd svg{width:34px;height:34px;visibility:visible!important}#rc-snd *{visibility:visible!important}';
  (document.head || document.documentElement).appendChild(st);
  var PLAY = '<path d="M8 5v14l11-7z" fill="#fff"/>';
  // The play icon while you've paused it; gone once it plays again.
  function playIcon(show) {
    var b = document.getElementById('rc-snd');
    if (!b) { b = document.createElement('div'); b.id = 'rc-snd'; b.innerHTML = '<svg viewBox="0 0 24 24">' + PLAY + '</svg>'; document.body.appendChild(b); }
    b.classList.toggle('on', !!show);
  }
  setInterval(function () { var v = vid(); if (window.__rcUserPaused && v && !v.paused) { window.__rcUserPaused = false; playIcon(false); } }, 400);
  function vid() { return document.querySelector('video.rc-v') || document.querySelector('video'); }
  function press(el) {
    var o = { bubbles: true, cancelable: true, view: window };
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function (t) {
      el.dispatchEvent(t.indexOf('pointer') === 0 ? new PointerEvent(t, o) : new MouseEvent(t, o));
    });
  }
  // Public embed: set video.muted directly. Instagram's own reel page undoes that, so there we
  // press its audio button instead, then give its label time to catch up before checking again
  // (pressing twice on a stale label would flip the sound straight back).
  var tries = 0, lastPress = 0;
  function apply() {
    var want = !!window.__rcMuted;
    if (${full ? 'true' : 'false'}) {
      var tog = document.querySelector('[aria-label="Toggle audio"]');
      if (!tog) return;
      var isOff = !!document.querySelector('[aria-label="Audio is muted"]');
      if (isOff === want) { tries = 0; return; }
      if (tries < 4 && Date.now() - lastPress > 1500) { tries++; lastPress = Date.now(); window.__rcSelf = true; press(tog); window.__rcSelf = false; }
      return;
    }
    document.querySelectorAll('video').forEach(function (v) { if (v.muted !== want) v.muted = want; });
  }
  window.__rcApplyMute = function () { tries = 0; lastPress = 0; apply(); };
  setInterval(apply, 400);

  var x0 = 0, y0 = 0, t0 = 0, moved = false, armed = false, held = false, holdT = null, eat = false;
  function onVideo(x, y) {
    var v = vid();
    if (!v || (v.paused && !(v.currentTime > 0.05))) return null; // not started yet: Instagram's own tap starts it
    var r = v.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom ? v : null;
  }
  function resume() {
    held = false;
    window.__rcPress = false;
    var v = vid();
    if (v && v.paused && !window.__rcHold) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
  }
  document.addEventListener('touchstart', function (e) {
    armed = false;
    if (e.touches.length !== 1) { clearTimeout(holdT); if (held) resume(); return; }
    var x = e.touches[0].clientX, y = e.touches[0].clientY;
    if (!onVideo(x, y)) return;
    x0 = x; y0 = y; t0 = Date.now(); moved = false; armed = true;
    clearTimeout(holdT);
    holdT = setTimeout(function () {
      if (!armed || moved) return;
      var v = vid();
      if (v && !v.paused) { held = true; window.__rcPress = true; v.pause(); }
    }, 260);
  }, { capture: true, passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!armed || e.touches.length !== 1) return;
    if (Math.abs(e.touches[0].clientX - x0) > 10 || Math.abs(e.touches[0].clientY - y0) > 10) {
      moved = true;
      clearTimeout(holdT);
      if (held) resume();
    }
  }, { capture: true, passive: true });
  function end() {
    clearTimeout(holdT);
    if (!armed) return;
    armed = false;
    if (held) { resume(); eat = true; }
    else if (!moved && Date.now() - t0 < 260) {
      var v = vid();
      if (v) {
        if (v.paused) { window.__rcUserPaused = false; playIcon(false); var p = v.play(); if (p && p.catch) p.catch(function () {}); }
        else { window.__rcUserPaused = true; v.pause(); playIcon(true); }
      }
      eat = true;
    }
    if (eat) setTimeout(function () { eat = false; }, 400);
  }
  document.addEventListener('touchend', end, { capture: true, passive: true });
  document.addEventListener('touchcancel', function () { clearTimeout(holdT); armed = false; if (held) resume(); }, { capture: true, passive: true });
  // The tap was ours: Instagram's own tap action (pause / play) must not also run.
  ['click', 'pointerup', 'mouseup'].forEach(function (t) {
    document.addEventListener(t, function (e) {
      if (eat && e.isTrusted && !window.__rcSelf) { e.stopPropagation(); e.preventDefault(); }
    }, true);
  });
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); }, true);
})();
true;
`;

/** Keeps a player paused while `paused` is true (e.g. scrolled off screen), and resumes after. */
function useHold(paused: boolean | undefined) {
  const ref = useRef<React.ComponentRef<typeof WebView>>(null) as React.RefObject<React.ComponentRef<typeof WebView> | null> & { heldAtStart?: boolean };
  const start = useRef(!!paused);
  ref.heldAtStart = start.current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current && !paused) {
      first.current = false;
      return;
    }
    first.current = false;
    ref.current?.injectJavaScript(holdJs(!!paused));
  }, [paused]);
  return ref;
}

type EmbedProps = { item: Item; height: number; style?: StyleProp<ViewStyle>; autoplay?: boolean; compact?: boolean; paused?: boolean; onPage?: (dir: 1 | -1) => void };

/**
 * queue: the reels full screen can swipe through (e.g. the Discover feed), in order.
 * onExitFull: which reel full screen was on when you closed it.
 */
export function Embed({ queue, onExitFull, ...props }: EmbedProps & { queue?: number[]; onExitFull?: (id: number) => void }) {
  const [fs, setFs] = useState(false);
  const ids = queue && queue.includes(props.item.id) ? queue : [props.item.id];
  return (
    <View>
      <Player {...props} paused={props.paused || fs} />
      <Pressable
        onPress={() => setFs(true)}
        hitSlop={10}
        accessibilityLabel="Full screen"
        style={{ position: 'absolute', top: 12, right: props.item.kind === 'reel' ? 56 : 12, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="expand" size={18} color="#fff" stroke={2} />
      </Pressable>
      {fs ? (
        <FullScreen
          ids={ids}
          start={ids.indexOf(props.item.id)}
          onClose={(id) => {
            setFs(false);
            if (id !== props.item.id) onExitFull?.(id);
          }}
        />
      ) : null}
    </View>
  );
}

function Player(props: EmbedProps & { startAt?: number }) {
  const { igSignedIn } = useStore();
  const [full, setFull] = useState(false);
  // Licensed music: the public embed can't play it; Instagram's own reel page can (signed in).
  return <Zoomable>{igSignedIn && (props.item.play === 2 || full) ? <FullPlayer {...props} /> : <EmbedPlayer {...props} onBlocked={() => igSignedIn && setFull(true)} />}</Zoomable>;
}

/**
 * Full screen, like Instagram's Reels viewer: one reel fills the phone, and swiping up or down
 * locks onto the next or previous one. Back or the shrink button closes it.
 */
/** True inside full screen: clearing a gone reel there moves on to the next one instead of closing. */
const InFullScreen = createContext(false);

function FullScreen({ ids: all, start: startAll, onClose }: { ids: number[]; start: number; onClose: (id: number) => void }) {
  const { byId, watched, markSeen } = useStore();
  // Reels cleared while swiping drop out, so the next one slides into their place (no blank page).
  const ids = useMemo(() => all.filter((id) => byId(id)), [all, byId]);
  const [start] = useState(() => Math.max(0, ids.indexOf(all[startAll])));
  const insets = useSafeAreaInsets();
  const lock = useZooming();
  const [h, setH] = useState(0);
  const [index, setIndex] = useState(start);
  useEffect(() => {
    // The last reel was cleared: step back onto the one before it.
    if (ids.length && index > ids.length - 1) {
      setIndex(ids.length - 1);
      if (h > 0) listRef.current?.scrollToOffset({ offset: (ids.length - 1) * h, animated: false });
    }
    if (!ids.length) onClose(all[startAll]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.length]);
  const [moved, setMoved] = useState(false);
  const [startAt] = useState(() => lastPos.get(ids[start]));
  const cur = useRef(start);
  cur.current = index;
  const close = () => onClose(ids[cur.current] ?? ids[start]);
  const listRef = useRef<FlatList<number>>(null);
  // The height can change just after opening (status bar, navigation bar settling). The list
  // already jumped using the old height, so put the current reel back exactly on screen.
  useEffect(() => {
    if (h > 0) listRef.current?.scrollToOffset({ offset: cur.current * h, animated: false });
  }, [h]);
  const onViewable = useRef(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const v = viewableItems[0];
    if (v?.index == null) return;
    if (v.index !== cur.current) setMoved(true);
    setIndex(v.index);
  }).current;
  // Into Recently watched after a few seconds on screen, as in Discover.
  const curId = ids[index];
  useEffect(() => {
    if (curId == null) return;
    markSeen(curId);
    const tm = setTimeout(() => watched(curId), 3000);
    return () => clearTimeout(tm);
  }, [curId, watched, markSeen]);
  return (
    <InFullScreen.Provider value>
    <Modal visible animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <StatusBar hidden />
      <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 28) }}>
        <View style={{ flex: 1 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
          {h > 0 ? (
            <FlatList
              ref={listRef}
              data={ids}
              keyExtractor={(id) => String(id)}
              initialScrollIndex={start}
              onMomentumScrollEnd={(e) => {
                // Never rest between two reels: snap to the nearest one.
                const y = e.nativeEvent.contentOffset.y;
                const i = Math.round(y / h);
                if (Math.abs(y - i * h) > 1) listRef.current?.scrollToOffset({ offset: i * h, animated: true });
              }}
              getItemLayout={(_, i) => ({ length: h, offset: h * i, index: i })}
              // Snap per reel: any flick, however short, moves exactly one reel that way (as in Instagram).
              // Paging alone needs the fling to look like it passes half the screen, so short flicks bounced back.
              pagingEnabled
              snapToInterval={h}
              snapToAlignment="start"
              decelerationRate="fast"
              disableIntervalMomentum
              scrollEnabled={!lock}
              showsVerticalScrollIndicator={false}
              windowSize={5}
              initialNumToRender={2}
              removeClippedSubviews={false} // pages off screen stay attached, so the next reel really loads
              maxToRenderPerBatch={2}
              extraData={[index, moved]}
              onViewableItemsChanged={onViewable}
              viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
              renderItem={({ item: id, index: i }) => {
                const it = byId(id);
                return (
                  <View style={{ height: h, backgroundColor: '#000' }}>
                    {/* The reel on screen plays; the ones either side stay loaded and still, so a swipe starts at once. */}
                    {it && (i === index || i === index + 1) && it.shortcode && it.kind !== 'link' ? (
                      <Player item={it} height={h} autoplay paused={i !== index} onPage={(d) => listRef.current?.scrollToOffset({ offset: Math.max(0, Math.min(ids.length - 1, cur.current + d)) * h, animated: true })} startAt={i === start && !moved ? startAt : undefined} style={{ borderRadius: 0 }} />
                    ) : it?.thumb ? (
                      <Image source={{ uri: it.thumb }} style={{ flex: 1 }} resizeMode="contain" />
                    ) : null}
                  </View>
                );
              }}
            />
          ) : null}
        </View>
        <Pressable
          onPress={close}
          hitSlop={10}
          accessibilityLabel="Exit full screen"
          style={{ position: 'absolute', top: insets.top + 12, left: 12, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="shrink" size={20} color="#fff" stroke={2} />
        </Pressable>
      </View>
    </Modal>
    </InFullScreen.Provider>
  );
}

// Inside the page: two-finger touches do nothing there, so the app's own pinch gets them.
const NO_PINCH_JS = `
(function () {
  if (window.__rcNoPinch) return;
  window.__rcNoPinch = true;
  var stop = function (e) { if (e.touches && e.touches.length > 1) e.preventDefault(); };
  document.addEventListener('touchstart', stop, { passive: false, capture: true });
  document.addEventListener('touchmove', stop, { passive: false, capture: true });
})();
true;
`;

// Multi-photo posts. Inside the app, Instagram's carousel moves by the wrong distance (it measures
// the photo width before our layout settles) and a scrolling page can cancel a swipe halfway, so
// photos end up stuck between two. Recollect positions the strip itself: exactly one photo width
// per step, following your finger while you drag. It still presses Instagram's own Next / Go back
// buttons, so Instagram's dots and photo loading stay in step.
const SWIPE_JS = `
(function () {
  if (window.__rcSwipe) return;
  window.__rcSwipe = true;
  var st = document.createElement('style');
  st.textContent = '.rc-track{transform:translate3d(var(--rc-x,0px),0,0)!important;transition:transform 280ms cubic-bezier(.2,.8,.2,1)!important}.rc-track.rc-drag{transition:none!important}';
  (document.head || document.documentElement).appendChild(st);
  var ri = 0, x0 = 0, y0 = 0, t0 = 0, dir = 0, dx = 0, eat = false, vert = false, told = false, ly = 0, lx = 0;
  function post(o) { window.ReactNativeWebView.postMessage(JSON.stringify(o)); }
  function side() { return document.querySelector('.EmbedSidecar'); }
  function list() { var s = side(); return s && s.querySelector('ul'); }
  function btn(n) { var s = side(); return s && s.querySelector('[aria-label="' + n + '"]'); }
  // The moving strip: the child of the first ancestor that clips (overflow hidden).
  function track() {
    var ul = list();
    if (!ul) return null;
    for (var p = ul; p.parentElement && p.parentElement !== document.body; p = p.parentElement) {
      if (getComputedStyle(p.parentElement).overflow === 'hidden') { p.classList.add('rc-track'); return p; }
    }
    return null;
  }
  function count() { var ul = list(); return ul ? ul.children.length : 1; }
  function place() {
    var t = track();
    if (!t) return;
    if (!told) { told = true; post({ sidecar: 1 }); }
    var w = t.parentElement.getBoundingClientRect().width, n = count(), d = dir === 1 ? dx : 0;
    if ((ri === 0 && d > 0) || (ri === n - 1 && d < 0)) d = d * 0.3; // rubber band at the ends
    t.style.setProperty('--rc-x', (-ri * w + d) + 'px');
  }
  function press(el) {
    var o = { bubbles: true, cancelable: true, view: window };
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function (t) {
      el.dispatchEvent(t.indexOf('pointer') === 0 ? new PointerEvent(t, o) : new MouseEvent(t, o));
    });
  }
  // Instagram's arrows (tapped, or pressed by a swipe) move our position too.
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[aria-label="Next"],[aria-label="Go back"]');
    if (!b || !side() || !side().contains(b)) return;
    ri = Math.max(0, Math.min(count() - 1, ri + (b.getAttribute('aria-label') === 'Next' ? 1 : -1)));
    setTimeout(place, 0);
  }, true);
  setInterval(place, 700); // keep it exact if the layout changes
  function stop(e) { if (dir === 1 || eat) e.stopPropagation(); }
  ['pointermove', 'pointerup', 'pointercancel', 'mousemove', 'mouseup'].forEach(function (t) { document.addEventListener(t, stop, true); });
  document.addEventListener('touchstart', function (e) {
    eat = false; vert = false;
    if (e.touches.length !== 1 || !side()) { dir = -1; return; }
    x0 = lx = e.touches[0].clientX; y0 = ly = e.touches[0].clientY; t0 = Date.now(); dir = 0; dx = 0;
  }, { capture: true, passive: true });
  document.addEventListener('touchmove', function (e) {
    if (e.touches.length === 1) { lx = e.touches[0].clientX; ly = e.touches[0].clientY; }
    if (e.touches.length !== 1 || dir < 0) return;
    var mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
    if (dir === 0) {
      if (Math.abs(mx) > 6 && Math.abs(mx) > Math.abs(my) * 1.2) {
        dir = 1;
        post({ hlock: 1 });
        var t = track();
        if (t) t.classList.add('rc-drag');
      } else if (Math.abs(my) > 8) { dir = -1; vert = true; return; } else return;
    }
    dx = mx;
    place();
    e.stopPropagation();
  }, { capture: true, passive: true });
  function end(e) {
    if (dir !== 1) {
      // Full screen: the post keeps every touch (so a sideways swipe can't turn the page by
      // accident); a clear up or down swipe asks for the next or previous reel instead.
      var ch = e.changedTouches && e.changedTouches[0];
      if (window.__rcPager && vert) {
        var ey = ch && e.type === 'touchend' ? ch.clientY : ly, ex = ch && e.type === 'touchend' ? ch.clientX : lx;
        var my = ey - y0, mx = ex - x0, dt = Math.max(1, Date.now() - t0);
        if (Math.abs(my) > Math.abs(mx) && (Math.abs(my) > 60 || (Math.abs(my) > 25 && Math.abs(my) / dt > 0.3))) post({ vpage: my < 0 ? 1 : -1 });
      }
      vert = false; dir = 0; return;
    }
    e.stopPropagation();
    var t = track(), w = t ? t.parentElement.getBoundingClientRect().width : 300;
    if (t) t.classList.remove('rc-drag');
    var fast = Math.abs(dx) / Math.max(1, Date.now() - t0) > 0.35 && Math.abs(dx) > 20;
    var go = Math.abs(dx) > w * 0.25 || fast;
    var b = go ? btn(dx < 0 ? 'Next' : 'Go back') : null;
    dir = 0; dx = 0; eat = true;
    setTimeout(function () { eat = false; }, 350);
    if (b) press(b); else place();
    post({ hlock: 0 });
  }
  document.addEventListener('touchend', end, { capture: true, passive: true });
  document.addEventListener('touchcancel', end, { capture: true, passive: true });
})();
true;
`;

let unlockTimer: ReturnType<typeof setTimeout> | null = null;
/** A sideways swipe on a multi-photo post holds the page still until the finger lifts. */
function holdForSwipe(on: boolean) {
  if (unlockTimer) clearTimeout(unlockTimer);
  setZooming(on);
  // Safety net: never leave the page locked if the "finger up" message gets lost.
  if (on) unlockTimer = setTimeout(() => setZooming(false), 2500);
}

// While two fingers are on a player, the page behind it must not scroll: a scrolling page
// takes the gesture away and the zoom would snap back mid-pinch.
let zooming = false;
const zoomSubs = new Set<() => void>();
function setZooming(v: boolean) {
  if (zooming === v) return;
  zooming = v;
  zoomSubs.forEach((f) => f());
}
export const useZooming = () =>
  useSyncExternalStore(
    (f) => {
      zoomSubs.add(f);
      return () => zoomSubs.delete(f);
    },
    () => zooming,
  );

/**
 * Pinch to zoom, like Instagram: two fingers take the gesture over from the web player, the
 * video grows (up to 4×) and follows your fingers above the page, and springs back on release.
 * One finger still goes to the player (tap to pause, etc.).
 */
function Zoomable({ children }: { children: React.ReactNode }) {
  const scale = useRef(new Animated.Value(1)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const size = useRef({ w: 0, h: 0 });
  const g = useRef<{ d0: number; mx: number; my: number; lx: number; ly: number } | null>(null);
  const [on, setOn] = useState(false);

  const two = (e: GestureResponderEvent) => {
    const yes = e.nativeEvent.touches.length >= 2;
    if (yes) setZooming(true); // lock the page right away, before the fingers move
    return yes;
  };
  const pts = (e: GestureResponderEvent) => {
    const [a, b] = e.nativeEvent.touches;
    return { d: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) || 1, mx: (a.pageX + b.pageX) / 2, my: (a.pageY + b.pageY) / 2, lx: (a.locationX + b.locationX) / 2, ly: (a.locationY + b.locationY) / 2 };
  };
  const begin = (e: GestureResponderEvent) => {
    if (!two(e)) return;
    const p = pts(e);
    g.current = { d0: p.d, mx: p.mx, my: p.my, lx: p.lx, ly: p.ly };
    setOn(true);
  };
  const end = () => {
    g.current = null;
    setZooming(false);
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 7, tension: 90 }),
      Animated.spring(tx, { toValue: 0, useNativeDriver: true, friction: 7, tension: 90 }),
      Animated.spring(ty, { toValue: 0, useNativeDriver: true, friction: 7, tension: 90 }),
    ]).start(() => setOn(false));
  };

  return (
    <Animated.View
      onLayout={(e) => (size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      onStartShouldSetResponderCapture={two}
      onMoveShouldSetResponderCapture={two}
      onResponderGrant={begin}
      onResponderTerminationRequest={() => false}
      onResponderMove={(e) => {
        if (!two(e)) return g.current && end();
        if (!g.current) return begin(e);
        const p = pts(e);
        const s0 = g.current;
        const s = Math.max(1, Math.min(4, p.d / s0.d0));
        // Keep the spot between your fingers under your fingers: p -> c + s(p - c) + t.
        const cx = size.current.w / 2;
        const cy = size.current.h / 2;
        scale.setValue(s);
        tx.setValue(p.mx - s0.mx + (1 - s) * (s0.lx - cx));
        ty.setValue(p.my - s0.my + (1 - s) * (s0.ly - cy));
      }}
      onResponderRelease={() => g.current && end()}
      onResponderTerminate={() => g.current && end()}
      style={{ zIndex: on ? 50 : 0, elevation: on ? 50 : 0, transform: [{ translateX: tx }, { translateY: ty }, { scale }] }}
    >
      {children}
    </Animated.View>
  );
}

function EmbedPlayer({ item, height, style, autoplay = false, compact = false, paused, startAt, onBlocked, onPage }: { item: Item; height: number; style?: StyleProp<ViewStyle>; autoplay?: boolean; compact?: boolean; paused?: boolean; startAt?: number; onBlocked: () => void; onPage?: (dir: 1 | -1) => void }) {
  const [sidecar, setSidecar] = useState(false); // a multi-photo post
  const web = useHold(paused);
  const extras = usePlayerExtras(item, web, paused, startAt);
  const uri = embedUrl(item.kind, item.shortcode);
  const read = useApplyRead(item);
  const [loading, setLoading] = useState(true);
  const [round, setRound] = useState(0); // bumping it reloads the player (replay)
  const [blocked, setBlocked] = useState<0 | 2 | 3>(item.play === 2 || item.play === 3 ? item.play : 0);
  const [ended, setEnded] = useState(false);
  useEffect(() => setBlocked(item.play === 2 || item.play === 3 ? item.play : 0), [item.play]);
  if (!uri) return null;
  const replay = () => {
    setEnded(false);
    setLoading(true);
    setRound((r) => r + 1);
  };
  return (
    <View style={[{ height, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000' }, style]}>
      <WebView
        ref={web}
        key={round}
        source={{ uri }}
        style={{ backgroundColor: '#000' }}
        webviewDebuggingEnabled={__DEV__}
        injectedJavaScriptBeforeContentLoaded={(web.heldAtStart ? 'window.__rcHold = true;' : '') + (onPage ? 'window.__rcPager = true;' : '') + muteFlagJs() + CLEAN_JS}
        // In full screen a multi-photo post keeps its touches: the pager can't steal a sideways swipe.
        nestedScrollEnabled={!!onPage && sidecar}
        injectedJavaScript={(onPage ? 'window.__rcPager = true;' : '') + CLEAN_JS + READER_JS + playerJs(autoplay || round > 0) + NO_PINCH_JS + SWIPE_JS + gestureJs(false) + extras.js}
        onMessage={(e) => {
          let d: Read = {};
          try {
            d = JSON.parse(e.nativeEvent.data);
          } catch {
            return;
          }
          if (d.tick) return extras.tick(d.tick);
          if (d.muted !== undefined) return setSoundOff(!!d.muted);
          if (d.hlock !== undefined) return holdForSwipe(!!d.hlock);
          if (d.sidecar) return setSidecar(true);
          if (d.vpage) return onPage?.(d.vpage > 0 ? 1 : -1);
          if (d.ended) {
            onEnded(item.id);
            return setEnded(true);
          }
          if (d.ok && (d.gone || d.blocked)) setBlocked(d.gone ? 3 : 2);
          read(e);
          if (d.ok && d.blocked && !d.gone) onBlocked();
        }}
        onLoadEnd={() => setLoading(false)}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        setBuiltInZoomControls={false}
        scalesPageToFit={false}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(req) => {
          if (req.url === uri || req.url.includes('/embed') || req.url.startsWith('about:') || req.isTopFrame === false) return true;
          // Every other tap inside the player (Watch again, Watch on Instagram, profile links)
          // stays in Recollect.
          if (/watch_again/.test(req.url)) replay();
          else if (/instagram\.com\/(reel|p|tv)\//.test(req.url) && item.play !== 1) {
            setBlocked(2);
            onBlocked();
          }
          return false;
        }}
      />
      {loading && !blocked ? (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color="#fff" />
        </View>
      ) : null}
      {ended && !blocked ? (
        <Pressable onPress={replay} style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="replay" size={32} color="#fff" stroke={2.2} />
          </View>
          <Text style={{ fontFamily: F.bold, fontSize: 15, color: '#fff', marginTop: 12 }}>Watch again</Text>
        </Pressable>
      ) : null}
      {!blocked && !ended && !loading && extras.seek.dur > 0 ? <SeekBar seek={extras.seek} /> : null}
      {!blocked && !ended && !loading && item.kind === 'reel' ? <SoundBtn /> : null}
      {blocked ? <BlockedCard item={item} compact={compact} gone={blocked === 3} /> : null}
    </View>
  );
}

/**
 * Instagram only plays licensed-music reels in its own app. Say so, and show what we know.
 * compact (the Discover feed): lead with the caption and keep clear of the action buttons.
 */
function BlockedCard({ item, compact, gone }: { item: Item; compact?: boolean; gone?: boolean }) {
  const { remove, showToast, setIgLoginOpen } = useStore();
  const inFull = useContext(InFullScreen);
  const text = compact ? factText(item.caption, 240) : '';
  if (gone)
    return (
      <View style={{ position: 'absolute', inset: 0, backgroundColor: '#0b0f19', alignItems: 'center', justifyContent: 'center', padding: 24, paddingRight: compact ? 78 : 24, gap: 12 }}>
        <Text style={{ fontSize: 40 }}>🫥</Text>
        <Text style={{ fontFamily: F.heavy, fontSize: 19, color: '#fff', textAlign: 'center' }}>Gone from Instagram</Text>
        <Text style={{ fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.75)', textAlign: 'center' }}>
          The creator deleted this post or made it private.{item.caption ? ' What it said is kept below.' : ''}
        </Text>
        <Pressable
          onPress={() => {
            remove(item.id, { stay: inFull }).catch(() => {});
            showToast('Cleared from Recollect');
          }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)', opacity: pressed ? 0.8 : 1 })}
        >
          <Icon name="trash" size={16} color="#fff" stroke={2.1} />
          <Text style={{ fontFamily: F.bold, fontSize: 14, color: '#fff' }}>Clear it from Recollect</Text>
        </Pressable>
      </View>
    );
  return (
    <View style={{ position: 'absolute', inset: 0, backgroundColor: '#000' }}>
      {item.thumb ? <Image source={{ uri: item.thumb }} blurRadius={18} style={{ position: 'absolute', inset: 0, opacity: 0.5 }} resizeMode="cover" /> : null}
      <View style={{ flex: 1, alignItems: compact ? 'flex-start' : 'center', justifyContent: 'center', padding: 22, paddingRight: compact ? 78 : 22, gap: 12 }}>
        {item.thumb ? <Image source={{ uri: item.thumb }} style={{ width: compact ? 96 : 120, aspectRatio: 3 / 4, borderRadius: 14 }} resizeMode="cover" /> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
          <Icon name="music" size={15} color="#fff" stroke={2.2} />
          <Text style={{ fontFamily: F.semi, fontSize: 12.5, color: '#fff' }}>Licensed music</Text>
        </View>
        {compact ? (
          text ? (
            <Text numberOfLines={7} style={{ fontFamily: F.medium, fontSize: 16, lineHeight: 23, color: '#fff' }}>
              {text}
            </Text>
          ) : null
        ) : (
          <>
            <Text style={{ fontFamily: F.heavy, fontSize: 19, color: '#fff', textAlign: 'center' }}>This one has licensed music</Text>
            <Text style={{ fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.8)', textAlign: 'center' }}>
              Instagram plays these only for signed-in people. Sign in once, inside Recollect, and they all play right here.
            </Text>
          </>
        )}
        <Pressable
          onPress={() => setIgLoginOpen(true)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 18, borderRadius: 999, backgroundColor: '#fff', opacity: pressed ? 0.85 : 1 })}
        >
          <Icon name="play" size={16} color="#000" stroke={2.2} />
          <Text style={{ fontFamily: F.bold, fontSize: 14, color: '#000' }}>Sign in to play it here</Text>
        </Pressable>
      </View>
    </View>
  );
}

const readable = (i: Item) => !!i.shortcode && i.kind !== 'link';

// Reels you added whose read failed get one more try per app session (a share sends you
// back to Instagram mid-read, and older builds gave up on them for good).
const retried = new Set<number>();
const failed = (i: Item) => i.enriched === 2 || (!i.thumb && i.thumbState === 2);

function useAppActive(): boolean {
  const [on, setOn] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setOn(s === 'active'));
    return () => sub.remove();
  }, []);
  return on;
}

/**
 * Invisible worker, one reel at a time: covers on screen first, then reels missing a
 * caption, then every other missing cover (newest first), then a retry of reels you added
 * that failed. Pauses between reels so a big library doesn't hammer Instagram. Gives up on
 * a reel after 20 s, and only reads while Recollect is on screen (the clock doesn't run
 * while you're back in Instagram).
 */
export function Enricher() {
  const { items, ready, detailId } = useStore();
  const active = useAppActive();
  const [, setTick] = useState(0);
  useEffect(() => onWanted(() => setTick((n) => n + 1)), []);
  const [gapDone, setGapDone] = useState(true);
  const lastId = useRef<number | null>(null);

  let next: Item | undefined;
  if (ready && active && detailId == null) {
    const byId = new Map(items.map((i) => [i.id, i]));
    for (const id of wantedIds()) {
      const it = byId.get(id);
      if (it && readable(it) && !it.thumb && it.thumbState === 0) {
        next = it;
        break;
      }
    }
    next ??=
      items.find((i) => readable(i) && i.enriched === 0) ??
      items.find((i) => readable(i) && !i.thumb && i.thumbState === 0) ??
      items.find((i) => readable(i) && i.addedAt > 0 && failed(i) && !retried.has(i.id));
  }

  useEffect(() => {
    if (!next || next.id === lastId.current) return;
    if (lastId.current === null) {
      lastId.current = next.id;
      return;
    }
    lastId.current = next.id;
    setGapDone(false);
    const h = setTimeout(() => setGapDone(true), 1200);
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
      if (done.current) return;
      retried.add(item.id);
      dropWanted(item.id);
      update(item.id, { ...(item.enriched === 0 ? { enriched: 2 } : {}), ...(item.thumb ? {} : { thumbState: 2 }) }).catch(() => {});
    }, 20000);
    return () => clearTimeout(timer);
  }, [item.id, item.enriched, item.thumb, update]);
  const uri = embedUrl(item.kind, item.shortcode)!;
  return (
    <View style={{ position: 'absolute', width: 320, height: 640, left: -1000, top: 0, opacity: 0 }} pointerEvents="none">
      <WebView
        source={{ uri }}
        injectedJavaScript={READER_JS}
        mediaPlaybackRequiresUserAction
        onMessage={(e) => {
          done.current = true;
          retried.add(item.id);
          onMessage(e);
        }}
        onError={() => {
          done.current = true;
          retried.add(item.id);
          dropWanted(item.id);
          update(item.id, { ...(item.enriched === 0 ? { enriched: 2 } : {}), thumbState: 2 }).catch(() => {});
        }}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Licensed-music reels: Instagram's own reel page, signed in with your account. The session
// cookie lives in the WebView; Recollect never sees your password. Everything but the video
// is hidden, and nothing here opens the Instagram app.

const reelPage = (it: Item) => `https://www.instagram.com/${it.kind === 'post' ? 'p' : 'reel'}/${it.shortcode}/`;

const FULL_JS = `
(function () {
  var css = 'html,body{background:#000!important;overflow:hidden!important}' +
    'body.rc-on *{visibility:hidden!important}' +
    'body.rc-on video.rc-v{visibility:visible!important;position:fixed!important;top:0!important;left:0!important;right:0!important;bottom:0!important;' +
    'width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;object-fit:contain!important;z-index:2147483647!important;background:#000!important;margin:0!important}';
  function addCss() {
    if (document.getElementById('rc-css')) return;
    var st = document.createElement('style'); st.id = 'rc-css'; st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }
  var told = '', ticks = 0, userPaused = false;
  function tell(s) { if (told !== s) { told = s; window.ReactNativeWebView.postMessage(JSON.stringify({ full: s })); } }
  function pickVideo() {
    var vs = document.querySelectorAll('video'), best = null, area = 0;
    for (var i = 0; i < vs.length; i++) {
      if (vs[i].classList.contains('rc-v')) return vs[i];
      var r = vs[i].getBoundingClientRect(), a = r.width * r.height;
      if (a > area) { area = a; best = vs[i]; }
    }
    return best || vs[0] || null;
  }
  // Instagram reacts to real pointer sequences, not bare .click(), on some controls.
  function press(el) {
    var o = { bubbles: true, cancelable: true, view: window };
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function (t) {
      el.dispatchEvent(t.indexOf('pointer') === 0 ? new PointerEvent(t, o) : new MouseEvent(t, o));
    });
  }
  function label(el) { return ((el.getAttribute('aria-label') || el.textContent || '') + '').trim(); }
  var unmuteTries = 0;
  // Held (a reel next to the one on screen, loaded ahead): Instagram's page starts its video by
  // itself, so stop anything that starts playing at once. It keeps buffering, and plays when let go.
  document.addEventListener('play', function (e) {
    if (window.__rcHold && e.target && e.target.tagName === 'VIDEO') e.target.pause();
  }, true);
  function tick() {
    ticks++;
    addCss();
    if (/^\\/accounts\\/(login|emailsignup)/.test(location.pathname)) return tell('login');
    // Pop-ups ("Save your login info?", notifications, open-in-app) pause the video: decline them.
    var dl = document.querySelector('[role=dialog]');
    if (dl) {
      var bs = dl.querySelectorAll('button,[role=button],[aria-label]'), no = null;
      for (var i = 0; i < bs.length; i++) if (/^(not now|close|cancel|dismiss)$/i.test(label(bs[i]))) no = bs[i];
      if (no) press(no);
    }
    var v = pickVideo();
    if (v) {
      if (!v.classList.contains('rc-v')) {
        v.classList.add('rc-v');
        // A transformed ancestor would trap position:fixed inside it.
        for (var p = v.parentElement; p; p = p.parentElement) {
          p.style.setProperty('transform', 'none', 'important');
          p.style.setProperty('filter', 'none', 'important');
          p.style.setProperty('contain', 'none', 'important');
        }
        v.addEventListener('click', function (e) {
          e.stopPropagation(); e.preventDefault();
          if (v.paused) { userPaused = false; v.play(); } else { userPaused = true; v.pause(); }
        }, true);
      }
      document.body.classList.add('rc-on');
      v.loop = true;
      // Sound on through Instagram's own audio button (setting v.muted gets undone).
      var muted = document.querySelector('[aria-label="Audio is muted"]');
      var tog = document.querySelector('[aria-label="Toggle audio"]');
      if (window.__rcHold) { if (!v.paused) v.pause(); return; }
      if (!window.__rcMuted && muted && tog && unmuteTries < 6) { unmuteTries++; press(tog); }
      if (v.paused && !userPaused && !window.__rcUserPaused && !dl && !window.__rcHold && !window.__rcPress) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); }
      if (!v.paused) tell('playing');
    } else if (ticks > 20) {
      var b = document.body ? (document.body.innerText || '') : '';
      if (/isn.t available|Page Not Found|may have been removed/i.test(b)) tell('gone');
      else if (/Log in/i.test(b) && /Sign up/i.test(b)) tell('login');
    }
  }
  setInterval(tick, 400);
  tick();
})();
true;
`;

function FullPlayer({ item, height, style, compact, paused, startAt }: { item: Item; height: number; style?: StyleProp<ViewStyle>; autoplay?: boolean; compact?: boolean; paused?: boolean; startAt?: number }) {
  const web = useHold(paused);
  const extras = usePlayerExtras(item, web, paused, startAt);
  const { setIgSignedIn, update } = useStore();
  const uri = reelPage(item);
  const [state, setState] = useState<'loading' | 'playing' | 'login' | 'gone'>('loading');
  return (
    <View style={[{ height, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000' }, style]}>
      <WebView
        ref={web}
        source={{ uri }}
        style={{ backgroundColor: '#000' }}
        webviewDebuggingEnabled={__DEV__}
        injectedJavaScriptBeforeContentLoaded={(web.heldAtStart ? 'window.__rcHold = true;' : '') + muteFlagJs() + FULL_JS}
        injectedJavaScript={NO_PINCH_JS + SWIPE_JS + gestureJs(true) + extras.js}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        setBuiltInZoomControls={false}
        scalesPageToFit={false}
        setSupportMultipleWindows={false}
        onMessage={(e) => {
          let d: { full?: 'playing' | 'login' | 'gone'; tick?: [number, number, number, number, number]; hlock?: number; muted?: number } = {};
          try {
            d = JSON.parse(e.nativeEvent.data);
          } catch {
            return;
          }
          if (d.tick) return extras.tick(d.tick);
          if (d.muted !== undefined) return setSoundOff(!!d.muted);
          if (d.hlock !== undefined) return holdForSwipe(!!d.hlock);
          if (!d.full) return;
          setState(d.full);
          if (d.full === 'login') setIgSignedIn(false); // signed out, or the session expired
          if (d.full === 'gone' && item.play !== 3) update(item.id, { play: 3 }).catch(() => {});
        }}
        onShouldStartLoadWithRequest={(req) => {
          // Stay on instagram.com web pages: never hand off to the Instagram app or a browser.
          if (req.isTopFrame === false) return true;
          return /^https:\/\/([a-z0-9-]+\.)?instagram\.com\//.test(req.url) || req.url.startsWith('about:');
        }}
      />
      {state === 'loading' ? (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' }}>
          {item.thumb ? <Image source={{ uri: item.thumb }} blurRadius={14} style={{ position: 'absolute', inset: 0, opacity: 0.45 }} resizeMode="cover" /> : null}
          <ActivityIndicator color="#fff" />
        </View>
      ) : null}
      {state === 'playing' && extras.seek.dur > 0 ? <SeekBar seek={extras.seek} /> : null}
      {state === 'playing' ? <SoundBtn /> : null}
      {state === 'login' ? <BlockedCard item={item} compact={compact} /> : null}
      {state === 'gone' ? <BlockedCard item={item} compact={compact} gone /> : null}
    </View>
  );
}

/**
 * Sign in to Instagram once, on Instagram's own page inside Recollect. Recollect never reads
 * or stores the password; the WebView keeps Instagram's session cookie like a browser would.
 */
export function IgLogin() {
  const { igLoginOpen, setIgLoginOpen, setIgSignedIn, showToast } = useStore();
  const insets = useSafeAreaInsets();
  const t = useTheme();
  const done = useRef(false);
  useEffect(() => {
    if (igLoginOpen) done.current = false;
  }, [igLoginOpen]);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    setIgSignedIn(true);
    setIgLoginOpen(false);
    showToast('Signed in. Licensed reels play here now 🎵');
  };
  return (
    <Modal visible={igLoginOpen} animationType="slide" onRequestClose={() => setIgLoginOpen(false)} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 8 }}>
          <Pressable onPress={() => setIgLoginOpen(false)} hitSlop={8} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="back" size={22} color={t.ink} stroke={2.2} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 16, color: t.ink }}>Sign in to Instagram</Text>
            <Text style={{ fontFamily: F.regular, fontSize: 12, color: t.muted }}>On Instagram's own page. Recollect never sees your password.</Text>
          </View>
        </View>
        {igLoginOpen ? (
          <WebView
            source={{ uri: 'https://www.instagram.com/accounts/login/' }}
            style={{ flex: 1 }}
            setSupportMultipleWindows={false}
            onNavigationStateChange={(nav) => {
              // Past the login, 2FA and checkpoint pages means the session cookie is set.
              const m = nav.url.match(/^https:\/\/www\.instagram\.com(\/[^?#]*)?/);
              if (!m || nav.loading) return;
              const path = m[1] || '/';
              if (!/^\/(accounts\/(login|emailsignup|password)|challenge|two_factor|auth_platform)/.test(path)) finish();
            }}
            onShouldStartLoadWithRequest={(req) => req.isTopFrame === false || /^https:\/\/([a-z0-9-]+\.)?(instagram|facebook)\.com\//.test(req.url) || req.url.startsWith('about:')}
          />
        ) : null}
        <View style={{ height: insets.bottom }} />
      </View>
    </Modal>
  );
}
