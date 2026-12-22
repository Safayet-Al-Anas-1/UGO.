/**
 * Calls to the two auth Edge Functions. Only the public anon key travels here;
 * the service role key stays in the function secrets.
 *
 *   login           Student ID + password -> session tokens (no email)
 *   reset-password  phone + new password, with the email-code session -> password set
 */
import { supabase, supabaseAnonKey, supabaseUrl } from "./supabase";

const TIMEOUT_MS = 15000;

export type EdgeLoginResult =
  | { status: "ok"; access_token: string; refresh_token: string }
  | { status: "invalid" }
  | { status: "inactive" }
  | { status: "rate_limited"; retry_after: number }
  | { status: "error" };

export type EdgeResetResult =
  | { status: "ok" }
  | { status: "invalid" }
  | { status: "weak_password" }
  | { status: "rate_limited"; retry_after: number }
  | { status: "unauthorized" }
  | { status: "error" };

async function call(
  name: string,
  body: Record<string, unknown>,
  accessToken?: string,
): Promise<Record<string, unknown> | null> {
  if (!supabaseUrl) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      apikey: supabaseAnonKey,
    };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const response = await fetch(`${supabaseUrl}/functions/v1/${name}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    return data ?? { status: "error" };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Student ID + password. The function looks the ID up and signs in server-side. */
export async function edgeLogin(studentId: string, password: string): Promise<EdgeLoginResult> {
  const data = await call("login", { student_id: studentId, password });
  if (!data) return { status: "error" };
  switch (data.status) {
    case "ok":
      return {
        status: "ok",
        access_token: String(data.access_token ?? ""),
        refresh_token: String(data.refresh_token ?? ""),
      };
    case "invalid":
      return { status: "invalid" };
    case "inactive":
      return { status: "inactive" };
    case "rate_limited":
      return { status: "rate_limited", retry_after: Number(data.retry_after ?? 300) };
    default:
      return { status: "error" };
  }
}

/** Sets the new password with the session the email code just created. */
export async function edgeResetPassword(phone: string, password: string): Promise<EdgeResetResult> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { status: "unauthorized" };

  const payload = await call("reset-password", { phone, password }, token);
  if (!payload) return { status: "error" };
  switch (payload.status) {
    case "ok":
      return { status: "ok" };
    case "invalid":
    case "weak_password":
    case "unauthorized":
      return { status: payload.status };
    case "rate_limited":
      return { status: "rate_limited", retry_after: Number(payload.retry_after ?? 3600) };
    default:
      return { status: "error" };
  }
}
