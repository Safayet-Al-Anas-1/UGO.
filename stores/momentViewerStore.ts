import { create } from "zustand";

type ViewerState = {
  open: boolean;
  userId: string | null;
  momentId: string | null;
  openViewer: (userId: string, momentId?: string | null) => void;
  close: () => void;
};

export const useMomentViewerStore = create<ViewerState>((set) => ({
  open: false,
  userId: null,
  momentId: null,
  openViewer: (userId, momentId = null) => set({ open: true, userId, momentId }),
  close: () => set({ open: false, userId: null, momentId: null }),
}));