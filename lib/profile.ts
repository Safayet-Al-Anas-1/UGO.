import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/authStore";
import type { Profile } from "@/lib/types";

export async function loadProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) {
    useAuthStore.getState().setProfileError(error.message);
    useAuthStore.getState().setProfile(null);
    return null;
  }
  const row = data as Profile | null;
  const complete = !!row?.first_name?.trim() && !!row?.last_name?.trim();
  useAuthStore.getState().setProfile(complete && row ? row : null);
  return row;
}