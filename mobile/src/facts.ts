// "Did you know?" — surfaces saves that carry a useful, unusual piece of information
// (a government website to check something, a right you have, a money trick, a strange fact).
// Only real caption text is shown, never invented. Pure (testable on a PC).

type Src = { id: number; caption: string; creator: string; cats: string[] };

const CUES: [RegExp, number][] = [
  [/\b(government|govt|sarkari|ministry|official)\b/i, 2.5],
  [/\b(scheme|yojana|subsidy|pension|ration|aadhaa?r|pan card|passport|voter id|digilocker|umang|epfo?|uan|irctc|rto|challan|fastag)\b/i, 2.5],
  [/\b(your rights?|consumer|court|legal(ly)?|law|illegal|police|fir|complaint|refund|compensation|rules? say)\b/i, 2],
  [/\b(unclaimed|inherit(ance)?|property|insurance claim|lost money|forgotten (money|account)s?)\b/i, 3],
  [/\b(check (if|whether|your)|find out|track|verify|know (if|whether))\b/i, 1.5],
  [/\b(website|portal|\.gov\.in|gov\.in|app)\b/i, 1],
  [/\b(free|without paying|for free)\b/i, 0.8],
  [/\b(did you know|most people (don'?t|do not)|nobody (tells|knows)|few people know|you didn'?t know|hidden|secret|little[- ]known)\b/i, 2],
  [/\b(fact|facts|science|psychology|history|study (shows|found)|research (shows|found))\b/i, 1.2],
  [/\b(scam|fraud|cheat(ing|ed)?|beware|alert)\b/i, 1.5],
  [/\b(tax|itr|bank|loan|emi|credit score|cibil|interest|gold|mutual funds?|sip|ppf|nps|fd)\b/i, 1],
  [/\b(trick|hack|tip|shortcut|feature)\b/i, 0.6],
  [/\*\d+#|\b1800[- ]?\d{3}[- ]?\d{4}\b|\b\d{3,5}\b helpline/i, 1.5], // USSD codes / helplines
];

const PENALTY: [RegExp, number][] = [
  [/\bcomment\b[^.\n]{0,40}\b(link|dm|guide|course|send|get)\b/i, 2.5],
  [/\b(link in (my )?bio|dm me|follow (me )?for (more|part))\b/i, 1.5],
  [/\b(hiring|we are hiring|apply now|job opening|vacancy)\b/i, 2],
  [/\b(giveaway|discount code|use code|sponsored|ad)\b/i, 1.5],
  [/\b[Cc]omment\s+((karo|kar do|kare|kijiye|below|the word)\s+)?["“'‘]?[A-Z]{2,}\b|\bDM\b|\b(comment|dm) (karo|kar do|kijiye|kare)\b/, 2.5],
  [/\b(before we start|i'll (teach|send|show) you|save (this|it) for later|part \d+)\b/i, 2],
  [/\b(read the caption|underground|secret (ai |websites?|tools?)|won'?t find anywhere|mind[- ]?blowing)\b/i, 2],
];

/** The caption as readable text: no hashtags, mentions-only or emoji-only lines. */
export function factText(caption: string, max = 300): string {
  const lines: string[] = [];
  for (const raw of caption.split('\n')) {
    const line = raw
      .replace(/#[^\s#]+/g, '')
      .replace(/(^|\s)@[A-Za-z0-9._]+/g, '$1')
      .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (line.replace(/[\s\W_]/g, '').length < 3) continue;
    if (/^(follow|like|share|save|comment|tag)\b/i.test(line) && line.length < 60) continue;
    // Calls to action ("Comment HOW and I'll send…", "Before we start…") are not facts.
    if (/\b[Cc]omment\s+((karo|kar do|kare|kijiye|below|the word)\s+)?["“'‘]?[A-Z]{2,}\b|\bDM\b|\b(comment|dm) (karo|kar do|kijiye|kare)\b/.test(line) || /^before we start\b/i.test(line)) continue;
    if (/^read the caption\W*$/i.test(line.replace(/[^\w\s]/g, '').trim())) continue;
    lines.push(line);
    if (lines.join(' ').length > max) break;
  }
  let text = lines.join(' ');
  if (text.length > max) {
    const cut = text.slice(0, max);
    const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
    text = stop > max * 0.5 ? cut.slice(0, stop + 1) : cut.trimEnd() + '…';
  }
  return text;
}

export function factScore(it: Src, min = 0): number {
  if (it.caption.length < 50) return 0;
  // Cheap signals first: if they can't reach the bar, skip the costly clean-up and penalty checks.
  let s = 0;
  for (const [re, w] of CUES) if (re.test(it.caption)) s += w;
  if (it.cats.some((c) => c === 'govt' || c === 'fun' || c === 'money' || c === 'health' || c === 'security')) s += 1;
  if (s < min) return 0;
  const text = factText(it.caption, 600);
  if (text.length < 50) return 0;
  for (const [re, w] of PENALTY) if (re.test(it.caption)) s -= w;
  if (it.cats.includes('jobs')) s -= 1.5;
  // Very short or very long captions explain less well in a card.
  if (text.length < 90) s -= 1;
  return Math.max(0, s);
}

/**
 * The same as factPool, but scores in small batches and lets the screen draw in between, so a big
 * library never freezes the app. Returns the ids of the best candidates, strongest first.
 */
export async function factPoolIds<T extends Src>(items: T[], size = 60, batch = 150): Promise<number[]> {
  const scored: { id: number; s: number }[] = [];
  for (let i = 0; i < items.length; i += batch) {
    const end = Math.min(items.length, i + batch);
    for (let k = i; k < end; k++) {
      const s = factScore(items[k], 3);
      if (s >= 3) scored.push({ id: items[k].id, s });
    }
    await new Promise((r) => setTimeout(r, 0));
  }
  scored.sort((a, b) => b.s - a.s);
  return scored.slice(0, size).map((x) => x.id);
}

/** The best candidates, strongest first. */
export function factPool<T extends Src>(items: T[], size = 150): T[] {
  return items
    .map((it) => ({ it, s: factScore(it, 3) }))
    .filter((x) => x.s >= 3)
    .sort((a, b) => b.s - a.s)
    .slice(0, size)
    .map((x) => x.it);
}
