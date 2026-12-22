// Sign-in is one method: a 6-digit code the user types in the app.
//
// Supabase emails the code; nothing in the app ever opens a link or handles a
// token in a URL. Every entry point goes through this module:
//
//   email screen -> sendEmailCode()      (signInWithOtp, no redirect URL)
//   code screen  -> verifyEmailCode()    (verifyOtp, "email" then "signup")
//   resend       -> sendEmailCode()      (same call, 60s later)
//
// Only the public anon key is used; nothing here needs a server secret.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking, Platform } from "react-native";
import type { AuthError } from "@supabase/supabase-js";
import { classifyAuthError } from "./authErrors";
import { supabase } from "./supabase";

export const CODE_LENGTH = 6;
/** Wrong codes allowed before the boxes lock and a resend is required. */
export const MAX_CODE_ATTEMPTS = 5;
/** Resend button countdown; matches Supabase's minimum email interval. */
export const RESEND_COOLDOWN_SECONDS = 60;
/** Lifetime of an email code, matching SETUP.md's Supabase setting. */
export const OTP_EXPIRY_SECONDS = 600;

const LAST_EMAIL_KEY = "ugo.auth.lastEmail";

/** Remember the address so the code screen (and a reload) can show it again. */
export async function rememberEmail(email: string): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_EMAIL_KEY, email);
  } catch {
    // Storage is best-effort; only the "Change email" prefill needs it.
  }
}

export async function lastEmail(): Promise<string> {
  try {
    return (await AsyncStorage.getItem(LAST_EMAIL_KEY)) ?? "";
  } catch {
    return "";
  }
}

function syntheticError(message: string): AuthError {
  return { name: "AuthError", message, status: 400 } as AuthError;
}

export type EmailSendResult = { ok: true } | { ok: false; error: AuthError };

/**
 * Sends a 6-digit sign-in code, creating the account when the address is new.
 * Deliberately no `emailRedirectTo`: the email contains a code, never a link.
 */
export async function sendEmailCode(email: string): Promise<EmailSendResult> {
  await rememberEmail(email);
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true },
  });
  return error ? { ok: false, error } : { ok: true };
}

export type CodeVerifyResult = { ok: true } | { ok: false; error: AuthError };

/**
 * Sends a 6-digit code for "Forgot password?" without creating an account:
 * an unknown address gets the same answer, and no user row is made.
 */
export async function sendResetCode(email: string): Promise<EmailSendResult> {
  await rememberEmail(email);
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  });
  return error ? { ok: false, error } : { ok: true };
}

export type VerifyOptions = {
  /**
   * Create-account screen only. A genuinely new address receives a "signup"
   * token from signInWithOtp, while an existing address receives the normal
   * "email" token. The screen tries "email" first and may fall back to
   * "signup" only for the token-level rejection Supabase returns when the type
   * does not match.
   */
  signupFlow?: boolean;
  /** When the code was requested (ms). Keeps a stale fallback from running. */
  requestedAt?: number | null;
};

/** True only for the error Supabase returns when a token is unknown or stale. */
function isTokenRejection(error: AuthError): boolean {
  const message = (error.message ?? "").toLowerCase();
  const code = ((error as { code?: string | null }).code ?? "").toLowerCase();
  return (
    code === "otp_expired" ||
    message.includes("token has expired") ||
    message.includes("token is invalid") ||
    message.includes("invalid token")
  );
}

/**
 * Verifies a typed code. On the sign-in screens the app must not reveal whether
 * an address is registered, so both token types are tried there. On the
 * create-account screen the fallback is deliberately narrow: it runs only for a
 * fresh code whose "email" response says the token is wrong, never for a rate
 * limit, network failure, or an actually old code.
 */
export async function verifyEmailCode(
  email: string,
  token: string,
  options: VerifyOptions = {},
): Promise<CodeVerifyResult> {
  const first = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (!first.error) return { ok: true };

  if (options.signupFlow) {
    const kind = classifyAuthError(first.error);
    const fresh =
      !options.requestedAt ||
      Date.now() - options.requestedAt <= OTP_EXPIRY_SECONDS * 1000;
    const canTrySignup =
      fresh &&
      (kind === "incorrect" || kind === "expired") &&
      isTokenRejection(first.error);

    if (!canTrySignup) return { ok: false, error: first.error };

    const second = await supabase.auth.verifyOtp({ email, token, type: "signup" });
    return second.error ? { ok: false, error: second.error } : { ok: true };
  }

  // A rate limit applies to the address, not the token type: stop here.
  if (classifyAuthError(first.error) === "rate_limited") {
    return { ok: false, error: first.error };
  }

  const second = await supabase.auth.verifyOtp({ email, token, type: "signup" });
  if (!second.error) return { ok: true };
  return { ok: false, error: second.error ?? syntheticError("Verification failed") };
}

/** Digits from the clipboard, for the "Paste code" button. */
export async function readClipboardCode(): Promise<string> {
  try {
    const { getStringAsync } = await import("expo-clipboard");
    const text = await getStringAsync();
    return (text ?? "").replace(/\D/g, "").slice(0, CODE_LENGTH);
  } catch {
    return "";
  }
}

/** Opens the device mail app. Returns false when there is nothing to open. */
export async function openMailApp(): Promise<boolean> {
  const urls = Platform.OS === "ios" ? ["message://", "mailto:"] : ["mailto:"];
  for (const url of urls) {
    try {
      await Linking.openURL(url);
      return true;
    } catch {
      // Try the next scheme.
    }
  }
  return false;
}
