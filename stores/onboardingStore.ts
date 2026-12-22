import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Draft state for the six onboarding screens. Only the parts that survive a
 * refresh are written to AsyncStorage: the password stays in the details
 * screen's own state and is never stored.
 */
export interface OnboardingDraft {
  step: number;
  email: string;
  fullName: string;
  phone: string;
  /** When the current code was requested (ms), for the resend countdown. */
  otpSentAt: number;
  /** Private storage paths, saved after each side uploads. */
  idFrontPath: string | null;
  idBackPath: string | null;
  /** Local previews for this session only (blob/file uris do not survive a reload). */
  idFrontUri: string | null;
  idBackUri: string | null;
  /** A picture already uploaded before the app closed, from user metadata. */
  savedAvatarUrl: string | null;
}

interface OnboardingState extends OnboardingDraft {
  hydrated: boolean;
  set: (patch: Partial<OnboardingDraft>) => void;
  hydrate: () => Promise<void>;
  reset: () => Promise<void>;
}

const DRAFT_KEY = "ugo.onboarding.draft.v2";

const initial: OnboardingDraft = {
  step: 0,
  email: "",
  fullName: "",
  phone: "",
  otpSentAt: 0,
  idFrontPath: null,
  idBackPath: null,
  idFrontUri: null,
  idBackUri: null,
  savedAvatarUrl: null,
};

type Persisted = Pick<
  OnboardingDraft,
  "step" | "email" | "fullName" | "phone" | "otpSentAt" | "idFrontPath" | "idBackPath"
>;

function snapshot(state: OnboardingDraft): Persisted {
  return {
    step: state.step,
    email: state.email,
    fullName: state.fullName,
    phone: state.phone,
    otpSentAt: state.otpSentAt,
    idFrontPath: state.idFrontPath,
    idBackPath: state.idBackPath,
  };
}

async function persist(state: OnboardingDraft): Promise<void> {
  try {
    await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(snapshot(state)));
  } catch {
    // A full or disabled local store must not stop the flow.
  }
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function path(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

export const useOnboardingStore = create<OnboardingState>((set, get) => ({
  ...initial,
  hydrated: false,
  set: (patch) => {
    set(patch);
    void persist(get());
  },
  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(DRAFT_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        const step = Number(saved.step);
        set({
          step: Number.isFinite(step) ? Math.min(5, Math.max(0, Math.floor(step))) : 0,
          email: text(saved.email),
          fullName: text(saved.fullName),
          phone: text(saved.phone),
          otpSentAt: Number.isFinite(Number(saved.otpSentAt)) ? Number(saved.otpSentAt) : 0,
          idFrontPath: path(saved.idFrontPath),
          idBackPath: path(saved.idBackPath),
        });
      }
    } catch {
      // Corrupt draft: start from the email screen.
    } finally {
      set({ hydrated: true });
    }
  },
  reset: async () => {
    await AsyncStorage.removeItem(DRAFT_KEY).catch(() => undefined);
    set({ ...initial, hydrated: true });
  },
}));
