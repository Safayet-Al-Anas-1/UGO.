import { isSupabaseConfigured, supabase, supabaseAnonKey, supabaseUrl } from "./supabase";

/**
 * Thin client for the `geocode` and `route` Edge Functions.
 *
 * Place search, reverse geocoding and routing all run server-side so no map,
 * routing or geocoding key is bundled into the app. When Supabase is not
 * configured (offline demo mode) or the caller is signed out, `callGeo` reports
 * `ok: false` and the callers fall back to local data.
 */
export const geoApiEnabled = isSupabaseConfigured;

export type GeoResult<T> =
  | { ok: true; data: T }
  | { ok: false; limited?: number; aborted?: boolean; unauthorized?: boolean };

function isAbort(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { name?: string }).name === "AbortError";
}

type GeoFunction = "geocode" | "route";

export async function callGeo<T>(
  fn: GeoFunction,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<GeoResult<T>> {
  if (!geoApiEnabled) return { ok: false };

  let token: string | null = null;
  try {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token ?? null;
  } catch {
    token = null;
  }
  if (!token) return { ok: false, unauthorized: true };

  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/${fn}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      signal,
    });

    if (response.status === 429) {
      const payload = await response.json().catch(() => null);
      return { ok: false, limited: Number(payload?.retry_after ?? 30) };
    }
    if (!response.ok) return { ok: false };

    const payload = (await response.json().catch(() => null)) as
      | { status?: string; retry_after?: number }
      | null;
    if (!payload) return { ok: false };
    if (payload.status === "rate_limited") return { ok: false, limited: Number(payload.retry_after ?? 30) };
    return { ok: true, data: payload as T };
  } catch (error) {
    if (isAbort(error)) return { ok: false, aborted: true };
    return { ok: false };
  }
}
