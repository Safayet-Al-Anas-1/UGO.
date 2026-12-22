// Edge Function: geocode
//
// Place search, place details and reverse geocoding for the app. The Google
// Places key lives here as a secret and never reaches the device, so the web
// bundle (and every APK) can be opened without exposing a billable key.
//
// Deploy:
//   supabase functions deploy geocode
// Secrets:
//   supabase secrets set GOOGLE_MAPS_API_KEY=...        # optional, enables Google results
//   supabase secrets set GEOCODE_CONTACT="ops@yourdomain.com"   # Nominatim User-Agent
//   SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected by Supabase.
//
// Requests (POST, JSON, Authorization: Bearer <user access token>):
//   { action: "autocomplete", query: "mirpur", lat?: 23.81, lng?: 90.41 }
//     -> { status: "ok", source: "google" | "osm", results: [{ id, primary, secondary, lat?, lng? }] }
//   { action: "details", placeId: "ChIJ..." }
//     -> { status: "ok", place: { id, name, address, lat, lng } }
//   { action: "reverse", lat: 23.81, lng: 90.41 }
//     -> { status: "ok", label: "Road, Area, Dhaka" }
//   Any of the above may answer { status: "rate_limited", retry_after: 42 }
//   or { status: "error" }.
//
// Limits: 300 lookups per user per hour, counted in Postgres
// (supabase/migrations/0010_rate_limits.sql).

// deno-lint-ignore-file no-explicit-any

declare const Deno: any;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const GOOGLE_KEY = Deno.env.get("GOOGLE_MAPS_API_KEY") ?? "";
const CONTACT = Deno.env.get("GEOCODE_CONTACT") ?? "ops@ugo.app";

const RATE_BUCKET = "geocode";
const RATE_LIMIT = 300;
const RATE_WINDOW_SECONDS = 3600;

// Bangladesh, generously padded, so no result lands in another country.
const BD_BOUNDS = { south: 20.5, west: 88.0, north: 26.7, east: 92.7 };

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const JSON_HEADERS = { ...CORS_HEADERS, "Content-Type": "application/json" };
const USER_AGENT = `Ugo/1.0 (${CONTACT})`;

function reply(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function rateLimited(retryAfter: number): Response {
  return new Response(JSON.stringify({ status: "rate_limited", retry_after: retryAfter }), {
    status: 429,
    headers: { ...JSON_HEADERS, "Retry-After": String(retryAfter) },
  });
}

function inBangladesh(lat: number, lng: number): boolean {
  return lat >= BD_BOUNDS.south && lat <= BD_BOUNDS.north && lng >= BD_BOUNDS.west && lng <= BD_BOUNDS.east;
}

function userIdFrom(request: Request): string | null {
  // The platform already verified the signature before this code runs.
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
    // Fail open on infrastructure trouble; the provider still applies its own quota.
    console.error("consume_rate_limit failed", response.status, await response.text());
    return { allowed: true, retryAfter: 0 };
  }
  const rows = await response.json();
  const row = Array.isArray(rows) ? rows[0] : rows;
  return { allowed: row?.allowed !== false, retryAfter: Number(row?.retry_after ?? 30) };
}

// Small per-isolate cache: repeated typing of the same prefix costs nothing.
type CacheEntry = { at: number; value: unknown };
const CACHE_TTL_MS = 5 * 60 * 1000;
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

type Suggestion = {
  id: string;
  source: "google" | "osm";
  primary: string;
  secondary: string;
  lat?: number;
  lng?: number;
};

type GoogleSuggestion = {
  placePrediction?: {
    placeId?: string;
    text?: { text?: string };
    structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } };
  };
};

async function googleAutocomplete(query: string, lat: number, lng: number): Promise<Suggestion[]> {
  const response = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": GOOGLE_KEY },
    body: JSON.stringify({
      input: query,
      languageCode: "en",
      includedRegionCodes: ["bd"],
      locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 30000 } },
    }),
  });
  if (!response.ok) {
    console.error("places:autocomplete failed", response.status, await response.text());
    return [];
  }
  const payload = (await response.json()) as { suggestions?: GoogleSuggestion[] };
  const out: Suggestion[] = [];
  for (const row of payload.suggestions ?? []) {
    const p = row.placePrediction;
    if (!p?.placeId) continue;
    const primary = (p.structuredFormat?.mainText?.text ?? p.text?.text ?? "").trim();
    if (!primary) continue;
    out.push({
      id: p.placeId,
      source: "google",
      primary,
      secondary: (p.structuredFormat?.secondaryText?.text ?? "").trim(),
    });
  }
  return out;
}

type NominatimRow = { place_id?: number; name?: string; display_name?: string; lat?: string; lon?: string };

async function nominatimAutocomplete(query: string): Promise<Suggestion[]> {
  const url =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&countrycodes=bd&q=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
  });
  if (!response.ok) {
    console.error("nominatim search failed", response.status);
    return [];
  }
  const rows = (await response.json()) as NominatimRow[];
  const out: Suggestion[] = [];
  for (const row of rows) {
    const lat = Number(row.lat);
    const lng = Number(row.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inBangladesh(lat, lng)) continue;
    const display = (row.display_name ?? "").trim();
    const primary = (row.name ?? "").trim() || display.split(",")[0]?.trim() || "Place";
    out.push({
      id: `osm:${lat.toFixed(6)},${lng.toFixed(6)}`,
      source: "osm",
      primary,
      secondary: display.split(",").slice(1).join(",").trim(),
      lat,
      lng,
    });
  }
  return out;
}

function dedupe(list: Suggestion[]): Suggestion[] {
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  for (const item of list) {
    const key = `${item.primary.toLowerCase()}|${item.lat?.toFixed(3) ?? ""}|${item.lng?.toFixed(3) ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

async function placeDetails(placeId: string) {
  const url =
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}` +
    `?fields=id,displayName,formattedAddress,location&languageCode=en`;
  const response = await fetch(url, { headers: { "X-Goog-Api-Key": GOOGLE_KEY } });
  if (!response.ok) {
    console.error("places:details failed", response.status, await response.text());
    return null;
  }
  const data = (await response.json()) as {
    displayName?: { text?: string };
    formattedAddress?: string;
    location?: { latitude?: number; longitude?: number };
  };
  const lat = data.location?.latitude;
  const lng = data.location?.longitude;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  return {
    id: placeId,
    name: data.displayName?.text ?? "Place",
    address: data.formattedAddress ?? "",
    lat,
    lng,
  };
}

function joinParts(parts: (string | null | undefined)[]): string | null {
  const out: string[] = [];
  for (const part of parts) {
    const value = part?.trim();
    if (value && !out.includes(value)) out.push(value);
    if (out.length === 3) break;
  }
  return out.length > 0 ? out.join(", ") : null;
}

async function reverse(lat: number, lng: number): Promise<string | null> {
  const url =
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${lat}&lon=${lng}`;
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
  });
  if (!response.ok) {
    console.error("nominatim reverse failed", response.status);
    return null;
  }
  const data = (await response.json()) as { name?: string; address?: Record<string, string | undefined> };
  const a = data.address ?? {};
  const street = [a.house_number, a.road].filter(Boolean).join(" ");
  return joinParts([
    data.name,
    street || a.road,
    a.neighbourhood ?? a.suburb ?? a.quarter,
    a.city_district ?? a.city ?? a.town,
  ]);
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

  const action = payload?.action;
  const limit = await consumeRateLimit(userId);
  if (!limit.allowed) return rateLimited(limit.retryAfter);

  try {
    if (action === "autocomplete") {
      const query = typeof payload?.query === "string" ? payload.query.trim() : "";
      if (query.length < 2) return reply({ status: "ok", results: [] });
      const lat = Number(payload?.lat);
      const lng = Number(payload?.lng);
      const bias = {
        lat: Number.isFinite(lat) ? lat : 23.8103,
        lng: Number.isFinite(lng) ? lng : 90.4125,
      };

      const key = `ac:${query.toLowerCase()}|${bias.lat.toFixed(2)},${bias.lng.toFixed(2)}|${GOOGLE_KEY ? "g" : "o"}`;
      const cached = cacheGet<{ source: string; results: Suggestion[] }>(key);
      if (cached) return reply({ status: "ok", ...cached });

      let list: Suggestion[] = [];
      let source: "google" | "osm" = "osm";
      if (GOOGLE_KEY) {
        list = await googleAutocomplete(query, bias.lat, bias.lng);
        if (list.length > 0) source = "google";
      }
      if (list.length === 0) {
        list = dedupe(await nominatimAutocomplete(query)).slice(0, 8);
        source = "osm";
      }
      const value = { source, results: list };
      if (list.length > 0) cacheSet(key, value);
      return reply({ status: "ok", ...value });
    }

    if (action === "details") {
      const placeId = typeof payload?.placeId === "string" ? payload.placeId.trim() : "";
      if (!placeId) return reply({ status: "invalid_request" }, 400);
      if (!GOOGLE_KEY) return reply({ status: "not_configured" }, 501);
      const place = await placeDetails(placeId);
      if (!place) return reply({ status: "not_found" }, 404);
      return reply({ status: "ok", place });
    }

    if (action === "reverse") {
      const lat = Number(payload?.lat);
      const lng = Number(payload?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return reply({ status: "invalid_request" }, 400);
      const key = `rev:${lat.toFixed(5)},${lng.toFixed(5)}`;
      const cached = cacheGet<{ label: string | null }>(key);
      if (cached) return reply({ status: "ok", ...cached });
      const label = await reverse(lat, lng);
      cacheSet(key, { label });
      return reply({ status: "ok", label });
    }

    return reply({ status: "invalid_request" }, 400);
  } catch (error) {
    console.error("geocode error", error);
    return reply({ status: "error" }, 500);
  }
});
