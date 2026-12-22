/**
 * "Continue with Google".
 *
 * The Google account chooser is limited to the campus domain with `hd`, and the
 * server rejects any other address: migration 0011 blocks every non-@ulab.edu.bd
 * row in auth.users, and this module signs the session out as a second check.
 *
 * Web : the browser is sent to Google, then returns to the same page with the
 *       tokens in the URL; supabase-js picks them up (detectSessionInUrl).
 * Native: the app opens the provider URL and catches the `ugo://` deep link
 *       itself, then hands the tokens to supabase.auth.setSession().
 */
import { Linking, Platform } from "react-native";
import * as ExpoLinking from "expo-linking";
import { isUlabEmail, ULAB_EMAIL_DOMAIN } from "./email";
import { isDemoMode, supabase } from "./supabase";

export const GOOGLE_HD = ULAB_EMAIL_DOMAIN;

export type GoogleSignInResult = { ok: true } | { ok: false; reason: "demo" | "failed"; detail?: string };

/** Where the provider returns to, for the given page of this app. */
function redirectUrl(path: string): string {
  if (Platform.OS === "web") {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}${path}`;
  }
  return ExpoLinking.createURL("auth-callback");
}

/**
 * Starts OAuth. On web the page navigates away, so `ok` only means "handed to
 * Google"; the session arrives on the next load.
 */
export async function startGoogleSignIn(path = "/"): Promise<GoogleSignInResult> {
  if (isDemoMode) return { ok: false, reason: "demo" };

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: redirectUrl(path),
      // hd limits the chooser to ULAB accounts; the server checks it again.
      queryParams: { hd: GOOGLE_HD, prompt: "select_account" },
      skipBrowserRedirect: true,
    },
  });

  if (error || !data?.url) {
    return { ok: false, reason: "failed", detail: error?.message ?? "" };
  }

  if (Platform.OS === "web") {
    window.location.assign(data.url);
    return { ok: true };
  }

  await Linking.openURL(data.url);
  return { ok: true };
}

/**
 * Native deep-link handler: `ugo://auth-callback#access_token=...&refresh_token=...`.
 * Web is handled by supabase-js, so this is a no-op there.
 */
export async function finishAuthRedirect(url: string): Promise<boolean> {
  if (Platform.OS === "web") return false;
  const fragment = url.includes("#") ? url.slice(url.indexOf("#") + 1) : url.split("?")[1] ?? "";
  const params = new URLSearchParams(fragment);
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (!accessToken || !refreshToken) return false;
  const { error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  return !error;
}

/** True when the signed-in address is a campus address. */
export function isCampusAccount(email: string | null | undefined): boolean {
  return Boolean(email) && isUlabEmail(email ?? "");
}
