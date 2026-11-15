import { create } from "zustand";
import type { Session } from "@supabase/supabase-js";
import type { Profile } from "@/lib/types";

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  profileError: string | null;
  loading: boolean;
  setSession: (s: Session | null) => void;
  setProfile: (p: Profile | null) => void;
  setProfileError: (message: string | null) => void;
  setLoading: (b: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  session: null,
  profile: null,
  profileError: null,
  loading: true,
  setSession: (session) => set({ session }),
  setProfile: (profile) => set({ profile, profileError: null }),
  setProfileError: (profileError) => set({ profileError }),
  setLoading: (loading) => set({ loading }),
}));