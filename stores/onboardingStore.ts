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
  password: string;
  /** ULAB student card, front and back. No selfie or face photo is collected. */
  idFrontUri: string | null;
  idBackUri: string | null;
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
  universityId: "", phone: "", address: "", email: "", emailVerified: false, password: "",
  idFrontUri: null, idBackUri: null,
};

export const useOnboardingStore = create<OnboardingState>((set) => ({
  ...initial,
  set: (p) => set(p),
  next: () => set((s) => ({ step: Math.min(s.step + 1, 7) })),
  back: () => set((s) => ({ step: Math.max(s.step - 1, 0) })),
  reset: () => set(initial),
}));
