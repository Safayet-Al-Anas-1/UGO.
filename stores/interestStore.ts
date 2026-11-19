import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Moment, Post } from "@/lib/types";
import {
  EMPTY_INTEREST,
  applyDwell,
  applyInteraction,
  applyMomentView,
  type InteractionKind,
  type InterestProfile,
} from "@/lib/recommend";

const keyFor = (userId: string) => `ugo.interest.${userId}`;

type InterestState = {
  userId: string | null;
  profile: InterestProfile;
  load: (userId: string) => Promise<void>;
  reset: () => void;
  record: (kind: InteractionKind, post: Post) => void;
  recordDwell: (post: Post, ms: number) => void;
  recordMoment: (moment: Moment, completed: boolean) => void;
};

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function persist(userId: string | null, profile: InterestProfile) {
  if (!userId) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    void AsyncStorage.setItem(keyFor(userId), JSON.stringify(profile));
  }, 400);
}

export const useInterestStore = create<InterestState>((set, get) => ({
  userId: null,
  profile: EMPTY_INTEREST,

  load: async (userId) => {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    let profile = EMPTY_INTEREST;
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<InterestProfile>;
        profile = {
          topics: parsed.topics ?? {},
          authors: parsed.authors ?? {},
          dwellMs: parsed.dwellMs ?? {},
          moments: parsed.moments ?? {},
        };
      } catch {
        profile = EMPTY_INTEREST;
      }
    }
    set({ userId, profile });
  },

  reset: () => set({ userId: null, profile: EMPTY_INTEREST }),

  record: (kind, post) => {
    const { userId, profile } = get();
    set({ profile: applyInteraction(profile, post, kind) });
    persist(userId, get().profile);
  },

  recordDwell: (post, ms) => {
    const { userId, profile } = get();
    const next = applyDwell(profile, post, ms);
    if (next === profile) return;
    set({ profile: next });
    persist(userId, next);
  },

  recordMoment: (moment, completed) => {
    const { userId, profile } = get();
    const next = applyMomentView(profile, moment, completed);
    if (next === profile) return;
    set({ profile: next });
    persist(userId, next);
  },
}));
