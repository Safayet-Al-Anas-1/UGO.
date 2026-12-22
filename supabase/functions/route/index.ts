// Edge Function: route
//
// Road distance, duration and polyline between two points. Uses OpenRouteService
// when its key is configured (kept here as a secret, never in the app bundle) and
// otherwise answers with the same cheap estimate the app uses offline, so the
// function is safe to call before an ORS account exists.
//
// Deploy:
//   supabase functions deploy route
// Secrets:
//   supabase secrets set ORS_API_KEY=...        # optional
//   supabase secrets set ORS_PROFILE=driving-car  # optional: driving-car | cycling-regular | foot-walking
//
// Request (POST, JSON, Authorization: Bearer <user access token>):
//   { from: { lat, lng }, to: { lat, lng } }
//   -> { status: "ok", source: "ors" | "estimate", distance_km, duration_min, path: [{ lat, lng }] }
//   or { status: "rate_limited", retry_after }
//
// Limits: 120 routes per user per hour (supabase/migrations/0010_rate_limits.sql).

// deno-lint-ignore-file no-explicit-any

declare const Deno: any;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ORS_KEY = Deno.env.get("ORS_API_KEY") ?? "";
const ORS_PROFILE = Deno.env.get("ORS_PROFILE") ?? "driving-car";

const RATE_BUCKET = "route";
const RATE_LIMIT = 120;
const RATE_WINDOW_SECONDS = 3600;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const JSON_HEADERS = { ...CORS_HEADERS, "Content-Type": "application/json" };

type LatLng = { lat: number; lng: number };

function reply(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function rateLimited(retryAfter: number): Response {
  return new Response(JSON.stringify({ status: "rate_limited", retry_after: retryAfter }), {
    status: 429,
    headers: { ...JSON_HEADERS, "Retry-After": String(retryAfter) },
  });
}

function userIdFrom(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(normalized + "=".repeat((4 - (normalized.length % 4)) % 4)));
    return typeof json?.sub === "string" ? json.sub : null;
  } catch {
    return null;
  }
}

async function consumeRateLimit(userId: string): Promise<{ allowed: boolean; retryAfter: number }> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/consume_rate_limit`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    },
    body: JSON.stringify({
      p_user: userId,
      p_bucket: RATE_BUCKET,
      p_limit: RATE_LIMIT,
      p_window_seconds: RATE_WINDOW_SECONDS,
    }),
  });
  if (!response.ok) {
    console.error("consume_rate_limit failed", response.status, await response.text());
    return { allowed: true, retryAfter: 0 };
  }
  const rows = await response.json();
  const row = Array.isArray(rows) ? rows[0] : rows;
  return { allowed: row?.allowed !== false, retryAfter: Number(row?.retry_after ?? 30) };
}

const R = 6371;

function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Same maths as lib/dhaka.ts estimateRoute, so the app behaves identically when
// this function is unreachable.
function estimate(a: LatLng, b: LatLng) {
  const distanceKm = Math.round(haversineKm(a, b) * 1.35 * 10) / 10;
  const durationMin = Math.max(4, Math.round((distanceKm / 18) * 60));
  return { distanceKm, durationMin };
}

function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    result = 0;
    shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

type OrsResponse = {
  routes?: {
    summary?: { distance?: number; duration?: number };
    geometry?: string;
    segments?: { distance?: number; duration?: number }[];
  }[];
};

async function orsRoute(from: LatLng, to: LatLng) {
  const response = await fetch(`https://api.openrouteservice.org/v2/directions/${ORS_PROFILE}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, application/geo+json",
      Authorization: ORS_KEY,
    },
    body: JSON.stringify({
      coordinates: [
        [from.lng, from.lat],
        [to.lng, to.lat],
      ],
      instructions: false,
    }),
  });
  if (!response.ok) {
    console.error("ors directions failed", response.status, await response.text());
    return null;
  }
  const data = (await response.json()) as OrsResponse;
  const route = data.routes?.[0];
  const distanceM = route?.summary?.distance;
  const durationS = route?.summary?.duration;
  if (typeof distanceM !== "number" || typeof durationS !== "number") return null;
  const path = route?.geometry ? decodePolyline(route.geometry) : [];
  return {
    distanceKm: Math.round((distanceM / 1000) * 10) / 10,
    durationMin: Math.max(1, Math.round(durationS / 60)),
    path,
  };
}

type CacheEntry = { at: number; value: unknown };
const CACHE_TTL_MS = 2 * 60 * 1000;
const CACHE_MAX = 200;
const cache = new Map<string, CacheEntry>();

function cacheGet<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.value as T;
}

function cacheSet(key: string, value: unknown): void {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), value });
}

function parsePoint(value: any): LatLng | null {
  const lat = Number(value?.lat);
  const lng = Number(value?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 85 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (request.method !== "POST") return reply({ status: "method_not_allowed" }, 405);

  const userId = userIdFrom(request);
  if (!userId) return reply({ status: "unauthorized" }, 401);

  let payload: any;
  try {
    payload = await request.json();
  } catch {
    return reply({ status: "invalid_request" }, 400);
  }

  const from = parsePoint(payload?.from);
  const to = parsePoint(payload?.to);
  if (!from || !to) return reply({ status: "invalid_request" }, 400);

  const limit = await consumeRateLimit(userId);
  if (!limit.allowed) return rateLimited(limit.retryAfter);

  const key = `${from.lat.toFixed(4)},${from.lng.toFixed(4)}->${to.lat.toFixed(4)},${to.lng.toFixed(4)}|${ORS_KEY ? ORS_PROFILE : "est"}`;
  const cached = cacheGet<Record<string, unknown>>(key);
  if (cached) return reply({ status: "ok", ...cached });

  try {
    if (ORS_KEY) {
      const road = await orsRoute(from, to);
      if (road) {
        const value = { source: "ors", ...road };
        cacheSet(key, value);
        return reply({ status: "ok", ...value });
      }
    }
    const est = estimate(from, to);
    const value = { source: "estimate", ...est, path: [from, to] };
    cacheSet(key, value);
    return reply({ status: "ok", ...value });
  } catch (error) {
    console.error("route error", error);
    const est = estimate(from, to);
    return reply({ status: "ok", source: "estimate", ...est, path: [from, to] });
  }
});
