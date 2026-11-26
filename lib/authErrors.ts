import type { AuthError } from "@supabase/supabase-js";

export type AuthErrorLike =
  | AuthError
  | { message?: string | null; status?: number | null; code?: string | null }
  | null
  | undefined;

export type AuthErrorKind = "incorrect" | "expired" | "rate_limited" | "email_not_confirmed" | "network" | "unknown";

/**
 * Supabase returns an HTTP status plus a message/code. Map the ones the UI has
 * wording for, and leave everything else as "unknown" so the screen can show
 * the server's own text instead of a generic line.
 */
export function classifyAuthError(error: AuthErrorLike): AuthErrorKind {
  if (!error) return "unknown";
  const message = (error.message ?? "").toLowerCase();
  const code = ((error as { code?: string | null }).code ?? "").toLowerCase();
  const status = (error as { status?: number | null }).status ?? 0;

  if (
    status === 429 ||
    code.includes("rate_limit") ||
    code.includes("over_email") ||
    message.includes("rate limit") ||
    message.includes("too many requests") ||
    message.includes("only request this after")
  ) {
    return "rate_limited";
  }
  if (message.includes("expired") || code.includes("expired")) return "expired";
  if (message.includes("not confirmed")) return "email_not_confirmed";
  if (message.includes("network") || message.includes("failed to fetch")) return "network";
  if (
    status === 401 ||
    status === 403 ||
    code.includes("otp") ||
    message.includes("invalid") ||
    message.includes("incorrect") ||
    message.includes("token")
  ) {
    return "incorrect";
  }
  return "unknown";
}

/** The untouched server text, for the secondary line under the friendly label. */
export function authErrorDetail(error: AuthErrorLike): string {
  return (error?.message ?? "").trim();
}

/** Seconds Supabase asks us to wait, when it says so ("only request this after 42 seconds"). */
export function retryAfterSeconds(error: AuthErrorLike): number | null {
  const message = error?.message ?? "";
  const match = /after (\d+) seconds?/i.exec(message);
  if (match) return Number(match[1]);
  if (classifyAuthError(error) === "rate_limited") return 60;
  return null;
}
