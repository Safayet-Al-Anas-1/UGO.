import { create } from "zustand";
import type { Session } from "@supabase/supabase-js";
import type { Profile } from "@/lib/types";

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  profileError: string | null;
  loading: boolean;
  /** null until the boot check has resolved; false keeps the user in onboarding. */
  onboardingCompleted: boolean | null;
  setSession: (s: Session | null) => void;
  setProfile: (p: Profile | null) => void;
  setProfileError: (message: string | null) => void;
  setLoading: (b: boolean) => void;
  setOnboardingCompleted: (value: boolean | null) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  session: null,
  profile: null,
  profileError: null,
  loading: true,
  onboardingCompleted: null,
  setSession: (session) => set({ session }),
  setProfile: (profile) => set({ profile, profileError: null }),
  setProfileError: (profileError) => set({ profileError }),
  setLoading: (loading) => set({ loading }),
  setOnboardingCompleted: (onboardingCompleted) => set({ onboardingCompleted }),
}));
