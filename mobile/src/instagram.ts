// Turning whatever Instagram (or anything else) shares into a stable key.
// Spike finding: a reel share is just "https://www.instagram.com/reel/<code>/?<random>=..."
// and the query part changes on every share, so we key on the shortcode.

export type Kind = 'reel' | 'post' | 'link';

export type ParsedShare = {
  key: string; // unique: "ig:<shortcode>" or the cleaned URL
  kind: Kind;
  url: string; // canonical URL to open later
  shortcode: string | null;
  creator: string | null;
};

const IG_RE =
  /https?:\/\/(?:www\.|m\.)?instagram\.com\/(?:([A-Za-z0-9._]+)\/)?(reels?|p|tv)\/([A-Za-z0-9_-]+)/i;
const URL_RE = /https?:\/\/[^\s]+/i;

export function parseShare(text: string | null | undefined, webUrl?: string | null): ParsedShare | null {
  const source = (webUrl || text || '').trim();
  if (!source) return null;

  const m = source.match(IG_RE) || (text ?? '').match(IG_RE);
  if (m) {
    const [, user, type, code] = m;
    const isPost = type.toLowerCase() === 'p';
    const kind: Kind = isPost ? 'post' : 'reel';
    const url = `https://www.instagram.com/${isPost ? 'p' : 'reel'}/${code}/`;
    const creator = user && !['reel', 'reels', 'p', 'tv'].includes(user.toLowerCase()) ? user : null;
    return { key: `ig:${code}`, kind, url, shortcode: code, creator };
  }

  const u = source.match(URL_RE)?.[0];
  if (!u) return null;
  let clean = u;
  try {
    const parsed = new URL(u);
    // Drop tracking parameters; keep the rest.
    ['utm_source', 'utm_medium', 'utm_campaign', 'igsh', 'igshid', 'si'].forEach((p) =>
      parsed.searchParams.delete(p),
    );
    clean = parsed.toString();
  } catch {
    // keep as-is
  }
  return { key: clean, kind: 'link', url: clean, shortcode: null, creator: null };
}

// Since late 2026 Instagram often shares a short link instead: "https://www.instagram.com/share/<id>"
// (sometimes "/share/reel/<id>"). It carries no shortcode. Asked by a plain HTTP client (not a
// browser), Instagram answers with a redirect to the real "/reel/<shortcode>/" or "/p/<shortcode>/".
const SHARE_RE = /https?:\/\/(?:www\.|m\.)?instagram\.com\/share\/(?:(?:reels?|p)\/)?[A-Za-z0-9_-]+/i;

export const isShareLink = (url: string) => SHARE_RE.test(url);

/** Follows an Instagram short share link to the reel or post it points at. null when offline or unknown. */
export async function resolveShareLink(url: string): Promise<ParsedShare | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10000);
  try {
    // A browser user agent gets a page that redirects with JavaScript; a plain client gets a 302.
    const res = await fetch(url.match(SHARE_RE)![0], { method: 'HEAD', headers: { 'User-Agent': 'okhttp/4.12.0' }, signal: ctl.signal });
    const final = res.url || '';
    let decoded = final;
    try {
      decoded = decodeURIComponent(final); // a login wall keeps the reel in "?next=/reel/<code>/"
    } catch {
      // keep as-is
    }
    const p = parseShare(decoded);
    return p && p.kind !== 'link' ? p : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function embedUrl(kind: Kind, shortcode: string | null): string | null {
  if (!shortcode || kind === 'link') return null;
  // "/captioned/" includes the caption under the player; plain "/embed/" leaves it out.
  return `https://www.instagram.com/${kind === 'post' ? 'p' : 'reel'}/${shortcode}/embed/captioned/`;
}
