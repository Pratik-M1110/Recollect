// Topics: Recollect's own sorting, by what a reel is about (not where it was saved).
// On-device rules over the caption, hashtags and the old Instagram folder name.
// Later this can be replaced by an AI pass; the rest of the app only sees topic ids.
// Pure (no phone APIs) so it can be tested on a PC.
import { classify, explain, train } from './fit';

export type Topic = { id: string; name: string; emoji: string; words: string[]; weight?: number }; // weight < 1: broad topic, specific ones win

/** Order matters only for ties. Keywords: plain words match whole words; hashtags also match inside (#interviewtips → interview). */
export const TOPICS: Topic[] = [
  { id: 'dsa', name: 'DSA & coding interviews', emoji: '🧩', words: ['dsa', 'leetcode', 'algorithm', 'algorithms', 'datastructure', 'datastructures', 'data structures', 'linked list', 'linkedlist', 'binary search', 'dynamic programming', 'recursion', 'array', 'arrays', 'graph', 'graphs', 'tree', 'trees', 'faang', 'maang', 'striver', 'neetcode', 'codeforces', 'codechef', 'competitive programming', 'time complexity', 'big o', 'sorting', 'hashmap', 'sliding window', 'two pointer', 'gfg', 'geeksforgeeks', 'hackerrank'] },
  { id: 'jobs', name: 'Jobs & hiring', emoji: '💼', words: ['hiring', 'jobs', 'job', 'jobsearch', 'vacancy', 'vacancies', 'opening', 'openings', 'referral', 'internship', 'internships', 'freshers', 'fresher', 'offcampus', 'apply', 'remote', 'remotejobs', 'wfh', 'work from home', 'recruiter', 'recruiters', 'hr emails', 'job portal', 'job portals', 'naukri', 'placement', 'placements', 'ctc', 'lpa'] },
  { id: 'interview', name: 'Interviews & career', emoji: '🎤', words: ['interview', 'interviews', 'interviewtips', 'interviewprep', 'resume', 'cv', 'ats', 'linkedin', 'career', 'careeradvice', 'careergrowth', 'salary', 'negotiation', 'negotiate', 'appraisal', 'promotion', 'manager', 'tell me about yourself', 'hr round', 'portfolio', 'corporate'] },
  { id: 'ai', name: 'AI tools & agents', emoji: '🤖', words: ['ai', 'chatgpt', 'claude', 'claudecode', 'gemini', 'llm', 'llms', 'gpt', 'openai', 'anthropic', 'aitools', 'agent', 'agents', 'aiagents', 'prompt', 'prompts', 'automation', 'automate', 'n8n', 'genai', 'vibecoding', 'cursor', 'copilot', 'midjourney', 'perplexity', 'deepseek', 'machinelearning', 'machine learning', 'deep learning', 'mcp', 'rag', 'artificialintelligence'] },
  { id: 'websites', name: 'Useful websites & apps', emoji: '🌐', weight: 0.8, words: ['website', 'websites', 'usefulwebsites', 'app', 'apps', 'extension', 'extensions', 'chrome', 'tool', 'tools', 'free tools', 'secretwebsite', 'cureboredom', 'websitestocureboredom', 'android', 'iphone', 'software', 'alternative', 'alternatives'] },
  { id: 'webdev', name: 'Web development', emoji: '🎨', words: ['html', 'css', 'javascript', 'js', 'react', 'reactjs', 'nextjs', 'frontend', 'webdev', 'webdevelopment', 'webdesign', 'tailwind', 'ui', 'ux', 'figma', 'animation', 'animations', 'typescript', 'vue', 'angular', 'webdeveloper', 'landing page', 'csstricks', 'portfolio website'] },
  { id: 'backend', name: 'Backend & system design', emoji: '🏗️', words: ['backend', 'backenddeveloper', 'systemdesign', 'system design', 'java', 'springboot', 'spring boot', 'kafka', 'sql', 'database', 'databases', 'postgres', 'mysql', 'mongodb', 'redis', 'api', 'apis', 'microservices', 'scalability', 'scaling', 'load balancer', 'caching', 'node', 'nodejs', 'golang', 'distributed', 'javaprogramming', 'lld', 'hld'] },
  { id: 'devops', name: 'DevOps, cloud & Git', emoji: '☁️', words: ['devops', 'aws', 'docker', 'kubernetes', 'k8s', 'linux', 'cloud', 'azure', 'gcp', 'terraform', 'cicd', 'ci/cd', 'jenkins', 'git', 'github actions', 'nginx', 'deployment', 'deploy', 'serverless', 'devopsengineer'] },
  { id: 'opensource', name: 'GitHub & open source', emoji: '🐙', words: ['github', 'opensource', 'open source', 'repo', 'repository', 'repos', 'stars', 'self hosted', 'selfhosted'] },
  { id: 'code', name: 'Programming & CS', emoji: '💻', weight: 0.5, words: ['coding', 'programming', 'python', 'developer', 'programmer', 'code', 'computerscience', 'computer science', 'softwareengineer', 'softwareengineering', 'softwaredeveloper', 'vscode', 'projects', 'project', 'cpp', 'c++', 'rust', 'operating system', 'networking', 'oops', 'learntocode', 'engineering', 'sde', 'btech', 'college'] },
  { id: 'security', name: 'Cyber security', emoji: '🛡️', words: ['cybersecurity', 'hacking', 'hacker', 'hackers', 'ethicalhacking', 'bugbounty', 'pentest', 'pentesting', 'infosec', 'privacy', 'phishing', 'malware', 'kali', 'osint', 'password', 'passwords'] },
  { id: 'money', name: 'Money & investing', emoji: '💰', words: ['finance', 'invest', 'investing', 'investment', 'investments', 'sip', 'mutualfund', 'mutual fund', 'mutual funds', 'stock', 'stocks', 'stockmarket', 'share market', 'trading', 'tax', 'taxes', 'incometax', 'itr', 'bank', 'banks', 'loan', 'loans', 'gold', 'creditcard', 'credit card', 'credit score', 'cibil', 'insurance', 'nps', 'ppf', 'epf', 'pf', 'savings', 'budget', 'emi', 'fd', 'personalfinance', 'money', 'wealth', 'crypto'] },
  { id: 'business', name: 'Business & side hustles', emoji: '🚀', words: ['business', 'startup', 'startups', 'entrepreneur', 'entrepreneurship', 'sidehustle', 'side hustle', 'passiveincome', 'passive income', 'marketing', 'sales', 'freelance', 'freelancing', 'buildinpublic', 'saas', 'ycombinator', 'founder', 'founders', 'clients', 'brand', 'branding', 'ecommerce', 'dropshipping', 'make money', 'makemoney', 'makemoneyonline', 'onlinebusiness', 'revenue', 'mrr'] },
  { id: 'govt', name: 'Govt, legal & life hacks', emoji: '🏛️', words: ['government', 'govt', 'sarkari', 'scheme', 'schemes', 'yojana', 'aadhaar', 'aadhar', 'pan card', 'passport', 'voter', 'rights', 'law', 'laws', 'legal', 'consumer', 'court', 'police', 'rto', 'traffic', 'challan', 'property', 'inheritance', 'unclaimed', 'portal', 'gov', 'fir', 'complaint', 'refund', 'scam', 'scams', 'fraud', 'lifehacks', 'life hacks', 'hacks', 'subsidy', 'pension', 'certificate', 'ration', 'electricity', 'gst'] },
  { id: 'health', name: 'Health & fitness', emoji: '💪', words: ['health', 'healthy', 'fitness', 'workout', 'gym', 'exercise', 'exercises', 'yoga', 'mobility', 'posture', 'stretch', 'stretching', 'diet', 'nutrition', 'protein', 'weightloss', 'fatloss', 'skincare', 'sleep', 'backpain', 'pain', 'muscle', 'doctor', 'disease', 'vitamin', 'vitamins', 'healthylifestyle', 'mentalhealth', 'oralcare', 'hair', 'hairfall'] },
  { id: 'mindset', name: 'Mindset & productivity', emoji: '🧠', words: ['motivation', 'motivational', 'discipline', 'productivity', 'productive', 'habit', 'habits', 'mindset', 'selfimprovement', 'self improvement', 'studytips', 'study', 'success', 'successmindset', 'psychology', 'routine', 'focus', 'goals', 'selflove', 'confidence', 'communication', 'books', 'book', 'reading', 'stoic', 'stoicism', 'lifelessons', 'personalgrowth'] },
  { id: 'food', name: 'Food & recipes', emoji: '🍳', words: ['food', 'foodie', 'foodies', 'recipe', 'recipes', 'cooking', 'cook', 'chef', 'kitchen', 'bake', 'baking', 'cake', 'cakes', 'dessert', 'desserts', 'snack', 'snacks', 'breakfast', 'lunch', 'dinner', 'meal', 'meals', 'mealprep', 'microwave', 'airfryer', 'air fryer', 'homemade', 'easyrecipe', 'easyrecipes', 'quickrecipe', 'quickrecipes', 'tasty', 'delicious', 'yummy', 'chocolate', 'paneer', 'curry', 'biryani', 'maggi', 'pasta', 'pizza', 'sandwich', 'salad', 'smoothie', 'coffee', 'paratha', 'dosa', 'idli', 'chutney', 'masala', 'sabzi', 'noodles', 'how to make', 'indianfood', 'vegrecipes', 'healthyrecipes'] },
  { id: 'travel', name: 'Travel & places', emoji: '✈️', words: ['travel', 'trip', 'trips', 'travelguide', 'cafe', 'cafes', 'restaurant', 'restaurants', 'places', 'place', 'trek', 'trekking', 'beach', 'hotel', 'hotels', 'flight', 'flights', 'visa', 'itinerary', 'goa', 'manali', 'pune', 'mumbai', 'bangalore', 'street food'] },
  { id: 'gadgets', name: 'Gadgets, shopping & cars', emoji: '🛍️', words: ['gadget', 'gadgets', 'techgadgets', 'amazonfinds', 'amazon', 'flipkart', 'shopping', 'gift', 'gifts', 'car', 'cars', 'bike', 'bikes', 'dji', 'drone', 'camera', 'headphones', 'earbuds', 'laptop', 'laptops', 'phone', 'smartwatch', 'setup', 'desk setup', 'luxury', 'deal', 'deals', 'unboxing'] },
  { id: 'fun', name: 'Facts & fun', emoji: '✨', words: ['facts', 'fact', 'science', 'universe', 'space', 'history', 'didyouknow', 'did you know', 'funny', 'meme', 'memes', 'comedy', 'trolls', 'games', 'game', 'gaming', 'puzzle', 'riddle', 'knowledge', 'amazing', 'mystery'] },
];

export const OTHER: Topic = { id: 'other', name: 'Everything else', emoji: '📦', words: [] };
export const ALL_TOPICS: Topic[] = [...TOPICS, OTHER];
export const topicById = (id: string): Topic => ALL_TOPICS.find((t) => t.id === id) ?? OTHER;

/** Hashtags that say nothing about the topic. */
const NOISE = new Set(['reels', 'reel', 'viral', 'viralreels', 'trending', 'trendingreels', 'explore', 'explorepage', 'fyp', 'foryou', 'foryoupage', 'instagram', 'instagood', 'insta', 'reelsinstagram', 'reelkarofeelkaro', 'india', 'tech', 'techreels', 'techtips', 'love', 'follow', 'share', 'save']);

const weightOf = new Map(TOPICS.map((t) => [t.id, t.weight ?? 1]));

type Index = { word: Map<string, string[]>; phrase: { p: string; topic: string }[]; sub: { w: string; topic: string }[] };
let index: Index | null = null;
function getIndex(): Index {
  if (index) return index;
  const word = new Map<string, string[]>();
  const phrase: Index['phrase'] = [];
  const sub: Index['sub'] = [];
  for (const t of TOPICS) {
    for (const w of t.words) {
      if (w.includes(' ') || /[^a-z0-9]/.test(w)) phrase.push({ p: w, topic: t.id });
      else word.set(w, [...(word.get(w) ?? []), t.id]);
      if (w.length >= 4 && !w.includes(' ')) sub.push({ w, topic: t.id });
    }
  }
  index = { word, phrase, sub };
  return index;
}

const singular = (w: string) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

export type TopicPick = { topics: string[]; why: string[]; score: number };

/**
 * Scores every topic: hashtag 2, caption word or phrase 1 (each keyword once),
 * Instagram folder name 2. Picks the best, plus a close second.
 */
export function topicsFor(input: { caption: string; title?: string; note?: string; folders?: string[] }): TopicPick {
  const ix = getIndex();
  const text = `${input.title ?? ''}\n${input.note ?? ''}\n${input.caption}`.toLowerCase();
  const tags = [...new Set((text.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((h) => h.slice(1)))].filter((h) => !NOISE.has(h));
  const plain = text.replace(/#[\p{L}\p{N}_]+/gu, ' ').replace(/https?:\/\/\S+/g, ' ');
  const words = new Set((plain.match(/[\p{L}\p{N}+/]+/gu) ?? []).map(singular));
  const folderText = (input.folders ?? []).join(' ').toLowerCase();
  const folderWords = new Set((folderText.match(/[\p{L}\p{N}]+/gu) ?? []).map(singular));

  const score = new Map<string, number>();
  const why = new Map<string, Set<string>>();
  const hit = (topic: string, kw: string, pts: number, seen: Set<string>) => {
    const k = topic + '|' + kw;
    if (seen.has(k)) return;
    seen.add(k);
    score.set(topic, (score.get(topic) ?? 0) + pts * (weightOf.get(topic) ?? 1));
    const s = why.get(topic) ?? new Set<string>();
    s.add(kw);
    why.set(topic, s);
  };
  const seenTag = new Set<string>();
  for (const h of tags) {
    for (const t of ix.word.get(h) ?? ix.word.get(singular(h)) ?? []) hit(t, '#' + h, 2, seenTag);
    for (const { w, topic } of ix.sub) if (h !== w && h.length > w.length && h.includes(w)) hit(topic, '#' + h, 1.5, seenTag);
  }
  const seenWord = new Set<string>();
  for (const w of words) for (const t of ix.word.get(w) ?? []) hit(t, w, 1, seenWord);
  for (const { p, topic } of ix.phrase) if (plain.includes(p)) hit(topic, p, 1.5, seenWord);
  const seenFolder = new Set<string>();
  for (const w of folderWords) for (const t of ix.word.get(w) ?? []) hit(t, 'folder ' + w, 3, seenFolder);
  for (const { p, topic } of ix.phrase) if (folderText.includes(p)) hit(topic, 'folder ' + p, 3, seenFolder);

  const ranked = [...score].sort((a, b) => b[1] - a[1] || TOPICS.findIndex((t) => t.id === a[0]) - TOPICS.findIndex((t) => t.id === b[0]));
  if (!ranked.length || ranked[0][1] < 1.5) return { topics: [OTHER.id], why: [], score: 0 };
  const [best, bestScore] = ranked[0];
  const topics = [best];
  if (ranked[1] && ranked[1][1] >= 3 && ranked[1][1] >= bestScore * 0.75) topics.push(ranked[1][0]);
  return { topics, why: [...(why.get(best) ?? [])].slice(0, 4), score: bestScore };
}

/* ---------- assigning topics to every reel ---------- */

type Assignable = { id: number; caption: string; creator: string; title: string; note: string; folders: string[]; cats: string[]; filedBy: string };

/** filedBy prefix for reels Claude sorted (claude.ts sortLeftovers): kept until the rules find a topic themselves. */
export const AI_FILED = 'Claude: ';

/** Bump when the rules change: the store then re-sorts every reel you haven't sorted yourself. */
export const TOPIC_RULES_VERSION = 2;

/**
 * Topics for every reel you didn't pick yourself. Keyword rules first; reels they can't place
 * get a second look from a model trained on the reels the rules did place (fit.ts).
 * Returns only the reels whose topics change.
 */
export function assignTopics(items: Assignable[]): { id: number; cats: string[]; filedBy: string }[] {
  const picks = new Map<number, { cats: string[]; filedBy: string }>();
  const labelled: { id: number; cats: string[]; caption: string; creator: string; title: string; note: string }[] = [];
  for (const it of items) {
    if (it.filedBy === 'you') {
      labelled.push({ id: it.id, cats: it.cats, caption: it.caption, creator: it.creator, title: it.title, note: it.note });
      continue;
    }
    const p = topicsFor({ caption: it.caption, title: it.title, note: it.note, folders: it.folders });
    if (p.topics[0] === OTHER.id && it.filedBy.startsWith(AI_FILED) && it.cats[0] !== OTHER.id) {
      labelled.push({ id: it.id, cats: it.cats, caption: it.caption, creator: it.creator, title: it.title, note: it.note });
      continue;
    }
    picks.set(it.id, { cats: p.topics, filedBy: p.why.length ? `Mentions ${p.why.join(', ')}` : '' });
    if (p.topics[0] !== OTHER.id) labelled.push({ id: it.id, cats: p.topics, caption: it.caption, creator: it.creator, title: it.title, note: it.note });
  }
  const rest = items.filter((it) => picks.get(it.id)?.cats[0] === OTHER.id && (it.caption.trim() || it.creator));
  if (rest.length && labelled.length >= 30) {
    const m = train(labelled, TOPICS.map((t) => t.id));
    for (const it of rest) {
      const sc = classify(m, { id: it.id, cats: [], caption: `${it.caption} ${it.folders.join(' ')}`, creator: it.creator, title: it.title, note: it.note })[0];
      if (sc && sc.p >= 0.6) picks.set(it.id, { cats: [sc.cat], filedBy: `Like your other ${topicById(sc.cat).name} reels: ${explain(sc.top)}` });
    }
  }
  const out: { id: number; cats: string[]; filedBy: string }[] = [];
  for (const it of items) {
    const p = picks.get(it.id);
    if (!p) continue;
    if (p.cats.join() !== it.cats.join() || p.filedBy !== it.filedBy) out.push({ id: it.id, ...p });
  }
  return out;
}

/** A muted accent per topic: the soft glow on its cards and the colour of its progress bar. */
export const TOPIC_TINT: Record<string, string> = {
  dsa: '#7c8cff', jobs: '#e0a458', interview: '#c084fc', ai: '#8b7bff', websites: '#4fb3d9', webdev: '#f472b6',
  backend: '#60a5fa', devops: '#38bdf8', opensource: '#a3a3b5', code: '#6ee7b7', security: '#f87171', money: '#facc15',
  business: '#fb923c', govt: '#94a3b8', health: '#4ade80', mindset: '#f0abfc', travel: '#2dd4bf', food: '#fbbf77', gadgets: '#fda4af', fun: '#fde68a',
};
export const tintFor = (id: string): string => TOPIC_TINT[id] ?? '#8b8b9a';
