import { create } from "zustand";

type VideoState = {
  /** Speaker choice shared by every video, so unmuting one unmutes the rest. */
  muted: boolean;
  /** Id of the single video allowed to play, so two never play at once. */
  activeId: string | null;
  toggleMuted: () => void;
  setActive: (id: string | null) => void;
};

export const useVideoStore = create<VideoState>((set) => ({
  muted: false,
  activeId: null,
  toggleMuted: () => set((s) => ({ muted: !s.muted })),
  setActive: (activeId) => set({ activeId }),
}));
