import type { Moment, Post } from "./types";

export type InterestProfile = {
  topics: Record<string, number>;
  authors: Record<string, number>;
  /** Total ms each post stayed on screen, used for the "watched for a while" boost. */
  dwellMs: Record<string, number>;
  /** Moment ids watched to the end. */
  moments: Record<string, number>;
};

export const EMPTY_INTEREST: InterestProfile = { topics: {}, authors: {}, dwellMs: {}, moments: {} };

// Lightweight on-device topic model: hashtags plus a small keyword vocabulary,
// enough to learn "more posts like this" without sending text to a server.
const KEYWORDS: Record<string, string[]> = {
  food: ["food", "foods", "lunch", "dinner", "breakfast", "cafe", "cafeteria", "coffee", "tea", "biryani", "kacchi", "snack", "recipe", "খাবার", "বিরিয়ানি", "ক্যাফে", "রেসিপি"],
  rides: ["ride", "rides", "bike", "bikes", "car", "cars", "uber", "pathao", "traffic", "road trip", "রাইড", "বাইক", "গাড়ি", "যাত্রা", "রাস্তা"],
  study: ["exam", "exams", "class", "classes", "lecture", "lectures", "study", "assignment", "assignments", "midterm", "finals", "quiz", "cse", "পড়া", "পরীক্ষা", "ক্লাস", "অ্যাসাইনমেন্ট"],
  campus: ["ulab", "campus", "university", "club", "clubs", "ক্যাম্পাস", "বিশ্ববিদ্যালয়", "ক্লাব"],
  sports: ["cricket", "football", "match", "matches", "gym", "tournament", "ক্রিকেট", "ফুটবল", "খেলা", "জিম"],
  music: ["music", "song", "songs", "concert", "band", "playlist", "গান", "কনসার্ট", "মিউজিক"],
  tech: ["code", "coding", "programming", "ai", "app", "apps", "laptop", "software", "কোড", "প্রোগ্রামিং", "টেক"],
  events: ["event", "events", "workshop", "seminar", "fest", "competition", "ইভেন্ট", "ওয়ার্কশপ", "উৎসব", "প্রতিযোগিতা"],
  photography: ["photo", "photos", "photography", "camera", "sunset", "ছবি", "ফটো", "ক্যামেরা"],
  travel: ["travel", "trip", "trips", "tour", "cox", "sylhet", "beach", "ভ্রমণ", "ট্যুর", "সমুদ্র"],
  health: ["health", "workout", "sleep", "doctor", "fitness", "স্বাস্থ্য", "ব্যায়াম", "ফিটনেস"],
  shopping: ["sale", "selling", "discount", "market", "shopping", "deal", "কেনাকাটা", "ডিসকাউন্ট", "বাজার"],
};

const MAX_TOPICS = 80;
const MAX_AUTHORS = 80;
const MAX_WEIGHT = 60;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Whole-word matching stops "finally" from counting as the "final" exam keyword.
// Bengali keywords have no ASCII word boundaries, so those stay substring checks.
const KEYWORD_RULES = Object.entries(KEYWORDS).map(([topic, words]) => ({
  topic,
  patterns: words.map((word) =>
    /[^\x00-\x7F]/.test(word)
      ? word
      : new RegExp(`(^|[^a-z0-9])${escapeRegExp(word)}(?=$|[^a-z0-9])`),
  ),
}));

export function extractTopics(text: string | null | undefined): string[] {
  if (!text) return [];
  const lower = text.toLowerCase();
  const found = new Set<string>();
  for (const { topic, patterns } of KEYWORD_RULES) {
    if (patterns.some((p) => (typeof p === "string" ? lower.includes(p) : p.test(lower)))) found.add(topic);
  }
  for (const match of lower.matchAll(/#([a-z0-9_]{2,24})/g)) found.add(`#${match[1]}`);
  return [...found].slice(0, 6);
}

function trimMap(map: Record<string, number>, maxKeys: number): Record<string, number> {
  const entries = Object.entries(map)
    .filter(([, v]) => v > 0.01)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxKeys);
  return Object.fromEntries(entries);
}

function bump(
  profile: InterestProfile,
  topics: string[],
  authorId: string,
  topicWeight: number,
  authorWeight: number,
): InterestProfile {
  const nextTopics = { ...profile.topics };
  if (topics.length > 0) {
    const share = topicWeight / topics.length;
    for (const topic of topics) nextTopics[topic] = Math.min(MAX_WEIGHT, (nextTopics[topic] ?? 0) + share);
  }
  const nextAuthors = { ...profile.authors };
  if (authorWeight > 0) {
    nextAuthors[authorId] = Math.min(MAX_WEIGHT, (nextAuthors[authorId] ?? 0) + authorWeight);
  }
  return {
    ...profile,
    topics: trimMap(nextTopics, MAX_TOPICS),
    authors: trimMap(nextAuthors, MAX_AUTHORS),
  };
}

export type InteractionKind = "like" | "comment" | "share" | "unlike";

const INTERACTION_WEIGHT: Record<InteractionKind, number> = {
  like: 3,
  comment: 4,
  share: 5,
  unlike: -2,
};

/** Learns from an explicit action (reaction, comment, share). */
export function applyInteraction(profile: InterestProfile, post: Post, kind: InteractionKind): InterestProfile {
  const w = INTERACTION_WEIGHT[kind];
  return bump(profile, extractTopics(post.text), post.user_id, w, w * 0.5);
}

/** Learns from time spent on a post; every full minute is worth an interaction. */
export function applyDwell(profile: InterestProfile, post: Post, ms: number): InterestProfile {
  if (ms <= 0) return profile;
  const before = profile.dwellMs[post.id] ?? 0;
  const after = before + ms;
  const next: InterestProfile = { ...profile, dwellMs: { ...profile.dwellMs, [post.id]: after } };
  const minutesBefore = Math.floor(before / 60000);
  const minutesAfter = Math.min(3, Math.floor(after / 60000));
  const gained = Math.max(0, minutesAfter - minutesBefore);
  if (gained === 0) return next;
  // Dwell teaches the topic, not the author: the point is "more posts like this",
  // not replaying the same person's feed.
  return bump(next, extractTopics(post.text), post.user_id, gained * 2, 0);
}

/** Learns from a moment; watching to the end counts as a strong signal. */
export function applyMomentView(profile: InterestProfile, moment: Moment, completed: boolean): InterestProfile {
  if (profile.moments[moment.id]) return profile;
  const label = [moment.text, moment.caption].filter(Boolean).join(" ");
  const weight = completed ? 3 : 1;
  const next = bump(profile, extractTopics(label), moment.user_id, weight, weight * 0.5);
  return { ...next, moments: completed ? { ...next.moments, [moment.id]: 1 } : next.moments };
}

export type Engagement = Record<string, { likes: number; comments: number }>;

function jitter(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
  return (h / 997) * 1.5;
}

export function scorePost(
  post: Post,
  profile: InterestProfile,
  engagement: Engagement,
  now: number = Date.now(),
): number {
  const ageHours = Math.max(0, (now - new Date(post.created_at).getTime()) / 3600000);
  const recency = 40 * Math.exp(-ageHours / 72);
  const topics = extractTopics(post.text);
  const topicScore = Math.min(16, topics.reduce((sum, t) => sum + (profile.topics[t] ?? 0), 0) * 2);
  const authorScore = Math.min(12, (profile.authors[post.user_id] ?? 0) * 3);
  const e = engagement[post.id] ?? { likes: 0, comments: 0 };
  const engagementScore = Math.min(10, e.likes + e.comments * 1.5);
  const seenPenalty = Math.min(8, ((profile.dwellMs[post.id] ?? 0) / 60000) * 2);
  const media = post.image_paths.length > 0 ? 2 : 0;
  return recency + topicScore + authorScore + engagementScore + media - seenPenalty + jitter(post.id);
}

/** "For you" ordering: freshness + learned topic/author interest + community engagement. */
export function rankForYou(
  posts: Post[],
  profile: InterestProfile,
  engagement: Engagement = {},
  now: number = Date.now(),
): Post[] {
  return [...posts].sort(
    (a, b) => scorePost(b, profile, engagement, now) - scorePost(a, profile, engagement, now) || b.created_at.localeCompare(a.created_at),
  );
}

export function rankLatest(posts: Post[]): Post[] {
  return [...posts].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function buildEngagement(
  likes: { post_id: string }[],
  comments: { post_id: string }[],
): Engagement {
  const map: Engagement = {};
  for (const l of likes) {
    map[l.post_id] ??= { likes: 0, comments: 0 };
    map[l.post_id].likes += 1;
  }
  for (const c of comments) {
    map[c.post_id] ??= { likes: 0, comments: 0 };
    map[c.post_id].comments += 1;
  }
  return map;
}
