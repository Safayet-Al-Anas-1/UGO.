import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { backend } from "@/lib/backend";
import type {
  AppNotification,
  CommentLike,
  Conversation,
  Message,
  Moment,
  Post,
  PostComment,
  PostLike,
  Profile,
  RideRequest,
  UserSettings,
} from "@/lib/types";

export type ConversationSummary = {
  conversation: Conversation;
  members: Profile[];
  lastMessage: Message | null;
  unread: number;
};

type DataState = {
  actorId: string | null;
  ready: boolean;
  profiles: Profile[];
  requests: RideRequest[];
  moments: Moment[];
  seenMomentIds: string[];
  posts: Post[];
  likes: PostLike[];
  comments: PostComment[];
  commentLikes: CommentLike[];
  notifications: AppNotification[];
  conversations: ConversationSummary[];
  settings: UserSettings | null;
  communitySeenAt: number;
  init: (actorId: string) => Promise<void>;
  refresh: () => Promise<void>;
  markCommunitySeen: () => void;
};

let unsubscribe: (() => void) | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;

export const useDataStore = create<DataState>((set, get) => ({
  actorId: null,
  ready: false,
  profiles: [],
  requests: [],
  moments: [],
  seenMomentIds: [],
  posts: [],
  likes: [],
  comments: [],
  commentLikes: [],
  notifications: [],
  conversations: [],
  settings: null,
  communitySeenAt: 0,

  init: async (actorId) => {
    await backend.ensureSeeded();
    const seenRaw = await AsyncStorage.getItem(`ugo.communitySeen.${actorId}`);
    set({ actorId, communitySeenAt: seenRaw ? Number(seenRaw) : 0 });
    if (unsubscribe) unsubscribe();
    unsubscribe = backend.subscribe((e) => {
      if (e.scope.startsWith("typing:")) return;
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => void get().refresh(), 40);
    });
    await get().refresh();
    set({ ready: true });
  },

  refresh: async () => {
    const actorId = get().actorId;
    if (!actorId) return;
    const [profiles, requests, moments, seen, posts, likes, comments, commentLikes, notifications, conversations, settings] = await Promise.all([
      backend.listProfiles(),
      backend.listRequests(),
      backend.listMoments(),
      backend.listSeenMomentIds(actorId),
      backend.listPosts(),
      backend.listLikes(),
      backend.listComments(),
      backend.listCommentLikes(),
      backend.listNotifications(actorId),
      backend.listConversations(actorId),
      backend.getSettings(actorId),
    ]);
    set({ profiles, requests, moments, seenMomentIds: seen, posts, likes, comments, commentLikes, notifications, conversations, settings });
  },

  markCommunitySeen: () => {
    const actorId = get().actorId;
    const ts = Date.now();
    set({ communitySeenAt: ts });
    if (actorId) void AsyncStorage.setItem(`ugo.communitySeen.${actorId}`, String(ts));
  },
}));

export const profileById = (profiles: Profile[], id: string | null | undefined): Profile | null =>
  profiles.find((p) => p.id === id) ?? null;

export const unreadNotificationCount = (notifications: AppNotification[]): number =>
  notifications.filter((n) => !n.read).length;

export const unreadChatCount = (conversations: ConversationSummary[]): number =>
  conversations.reduce((sum, c) => sum + c.unread, 0);

export const openRequests = (requests: RideRequest[]): RideRequest[] =>
  requests.filter((r) => r.status === "open");

export const communityBadge = (
  posts: Post[],
  moments: Moment[],
  actorId: string | null,
  seenAt: number,
): number => {
  const newPosts = posts.filter((p) => p.user_id !== actorId && new Date(p.created_at).getTime() > seenAt).length;
  const newMoments = moments.filter((m) => m.user_id !== actorId && new Date(m.created_at).getTime() > seenAt).length;
  return newPosts + newMoments;
};