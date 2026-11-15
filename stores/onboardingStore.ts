import { create } from "zustand";

export interface OnboardingDraft {
  step: number;
  avatarUri: string | null;
  firstName: string;
  middleName: string;
  lastName: string;
  universityId: string;
  phone: string;
  address: string;
  email: string;
  emailVerified: boolean;
  idCardUri: string | null;
  selfieUris: string[];
  verificationStatus: "idle" | "capturing" | "submitting" | "pending" | "verified" | "rejected";
}

interface OnboardingState extends OnboardingDraft {
  set: (p: Partial<OnboardingDraft>) => void;
  next: () => void;
  back: () => void;
  reset: () => void;
}

const initial: OnboardingDraft = {
  step: 0,
  avatarUri: null,
  firstName: "", middleName: "", lastName: "",
  universityId: "", phone: "", address: "", email: "", emailVerified: false,
  idCardUri: null, selfieUris: [],
  verificationStatus: "idle",
};

export const useOnboardingStore = create<OnboardingState>((set) => ({
  ...initial,
  set: (p) => set(p),
  next: () => set((s) => ({ step: Math.min(s.step + 1, 7) })),
  back: () => set((s) => ({ step: Math.max(s.step - 1, 0) })),
  reset: () => set(initial),
}));
