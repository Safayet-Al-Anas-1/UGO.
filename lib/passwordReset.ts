/**
 * Last step of "Forgot password?": sets the new password.
 *
 * Live mode: the `reset-password` Edge Function checks the fresh email-code
 * session, compares the phone with the profile and writes the password with the
 * admin API. The app never writes a password itself.
 *
 * Demo mode: the local demo store (no server, __DEV__ only).
 */
import { backend } from "./backend";
import { edgeResetPassword } from "./authEdge";
import { isDemoMode } from "./supabase";
import { normalizePhone } from "./phone";

export type ResetOutcome =
  | { status: "ok" }
  | { status: "invalid" }
  | { status: "weak_password" }
  | { status: "rate_limited"; retryAfter: number }
  | { status: "error" };

/** "+880 1712 345678" and "01712345678" must be the same number. */
function last10(value: string): string {
  return value.replace(/\D/g, "").slice(-10);
}

async function demoReset(phone: string, password: string): Promise<ResetOutcome> {
  const full = normalizePhone(phone);
  const profiles = await backend.listProfiles();
  const match = profiles.find((p) => last10(p.phone ?? "") === last10(full));
  if (!match) return { status: "invalid" };
  if (password.length < 8) return { status: "weak_password" };
  await backend.setPassword(match.id, password);
  return { status: "ok" };
}

export async function resetPasswordWithPhone(
  phone: string,
  password: string,
): Promise<ResetOutcome> {
  if (!last10(phone)) return { status: "invalid" };
  if (isDemoMode) return demoReset(phone, password);

  const result = await edgeResetPassword(normalizePhone(phone), password);
  switch (result.status) {
    case "ok":
      return { status: "ok" };
    case "invalid":
      return { status: "invalid" };
    case "weak_password":
      return { status: "weak_password" };
    case "rate_limited":
      return { status: "rate_limited", retryAfter: result.retry_after };
    default:
      return { status: "error" };
  }
}
