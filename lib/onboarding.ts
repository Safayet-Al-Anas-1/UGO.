/**
 * Onboarding state that lives on the auth user.
 *
 * The six screens are:
 *   0 email -> 1 code -> 2 details -> 3 student ID -> 4 confirmed -> 5 picture
 *
 * `onboarding_completed` is the single source of truth for routing. The profile
 * gains names at the details screen, which is still inside onboarding, so the
 * app must never infer "onboarding finished" from a non-empty profile alone.
 * Accounts made before the flag existed fall back to a completed profile check.
 */
import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { loadProfile } from "./profile";
import { useAuthStore } from "@/stores/authStore";
import type { Profile } from "./types";

export const ONBOARDING_STEPS = 6;
export const ONBOARDING_COMPLETE_STEP = 6;

export const ONBOARDING_STEP_KEY = "onboarding_step";
export const ONBOARDING_COMPLETED_KEY = "onboarding_completed";
export const FULL_NAME_KEY = "full_name";
export const PHONE_KEY = "phone";
export const AVATAR_URL_KEY = "avatar_url";
export const AVATAR_DEFAULT_KEY = "avatar_default";
export const ID_FRONT_KEY = "id_front_path";
export const ID_BACK_KEY = "id_back_path";

export type OnboardingStep = 0 | 1 | 2 | 3 | 4 | 5;

type UserMetadata = Record<string, unknown>;

function metadataOf(user: User | null | undefined): UserMetadata {
  return (user?.user_metadata ?? {}) as UserMetadata;
}

export function metadataString(user: User | null | undefined, key: string): string {
  const value = metadataOf(user)[key];
  return typeof value === "string" ? value : "";
}

function metadataFlag(user: User | null | undefined, key: string): boolean | null {
  const value = metadataOf(user)[key];
  return typeof value === "boolean" ? value : null;
}

export function normalizeStep(value: unknown): OnboardingStep {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(5, Math.max(0, Math.floor(number))) as OnboardingStep;
}

/** The step stored on the account, clamped to a real onboarding screen. */
export function metadataStep(user: User | null | undefined): OnboardingStep {
  return normalizeStep(metadataOf(user)[ONBOARDING_STEP_KEY]);
}

export function profileHasName(profile: Profile | null | undefined): boolean {
  return Boolean(profile?.first_name?.trim() && profile?.last_name?.trim());
}

/**
 * New accounts carry an explicit flag. Only accounts that predate the flag may
 * be treated as finished from their profile names.
 */
export function isOnboardedUser(user: User | null | undefined, profile: Profile | null | undefined): boolean {
  const flag = metadataFlag(user, ONBOARDING_COMPLETED_KEY);
  if (flag !== null) return flag;
  return profileHasName(profile);
}

/** Split "Ayesha Rahman" into first name and last name (middle names stay in the first). */
export function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return {
    firstName: parts.slice(0, -1).join(" "),
    lastName: parts[parts.length - 1],
  };
}

export function fullNameOf(profile: Profile | null | undefined): string {
  if (!profile) return "";
  return [profile.first_name, profile.middle_name, profile.last_name].filter(Boolean).join(" ").trim();
}

/** A fresh user from the server, never the cached object on the session. */
export async function getFreshUser(): Promise<User> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw error ?? new Error("Not signed in");
  return data.user;
}

export type OnboardingSession = {
  user: User;
  profile: Profile | null;
  step: OnboardingStep;
  completed: boolean;
};

/** Read the current account and its onboarding state, or null when signed out. */
export async function loadOnboardingSession(): Promise<OnboardingSession | null> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return null;

  let user = data.session.user;
  try {
    user = await getFreshUser();
  } catch {
    // A cached session is still enough to resume; the server checks every write.
  }

  const profile = await loadProfile(user.id);
  return {
    user,
    profile,
    step: metadataStep(user),
    completed: isOnboardedUser(user, profile),
  };
}

/** Persist the current screen so a refresh resumes here instead of restarting. */
export async function saveOnboardingStep(step: number): Promise<void> {
  const value = normalizeStep(step);
  const { error } = await supabase.auth.updateUser({
    data: { [ONBOARDING_STEP_KEY]: value },
  });
  if (error) throw error;
}

/**
 * Finish onboarding. A null avatar means the student skipped the picture and
 * keeps the initials avatar the app draws for every account without one.
 */
export async function markOnboardingComplete(avatarUrl: string | null): Promise<void> {
  const user = await getFreshUser();

  const { error: profileError } = await supabase
    .from("profiles")
    .update({ avatar_path: avatarUrl })
    .eq("id", user.id);
  if (profileError) throw profileError;

  const { error } = await supabase.auth.updateUser({
    data: {
      [ONBOARDING_COMPLETED_KEY]: true,
      [ONBOARDING_STEP_KEY]: ONBOARDING_COMPLETE_STEP,
      [AVATAR_URL_KEY]: avatarUrl,
      [AVATAR_DEFAULT_KEY]: avatarUrl === null,
    },
  });
  if (error) throw error;

  useAuthStore.getState().setOnboardingCompleted(true);
  await loadProfile(user.id);
}
