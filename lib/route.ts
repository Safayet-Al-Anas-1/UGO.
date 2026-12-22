import { estimateRoute, inBangladesh, type LatLng } from "./dhaka";
import { callGeo, geoApiEnabled } from "./geoApi";

/**
 * Route distance/time for a trip.
 *
 * Fares are always based on a distance, so the app can price a trip instantly with
 * `estimateRoute` (straight line × 1.35 at 18 km/h) and let `loadRoute` replace it
 * with a real road route when the `route` Edge Function answers. The routing key
 * (OpenRouteService) lives in the Edge Function, never in the bundle.
 */
export type RouteEstimate = {
  distanceKm: number;
  durationMin: number;
  source: "ors" | "estimate";
  path?: LatLng[];
};

const CACHE_TTL = 2 * 60 * 1000;
const CACHE_MAX = 40;
const cache = new Map<string, { at: number; value: RouteEstimate }>();

function cacheKey(from: LatLng, to: LatLng): string {
  return `${from.lat.toFixed(4)},${from.lng.toFixed(4)}->${to.lat.toFixed(4)},${to.lng.toFixed(4)}`;
}

/** Local, offline result. Always available. */
export function localRoute(from: LatLng, to: LatLng): RouteEstimate {
  const { distanceKm, durationMin } = estimateRoute(from, to);
  return { distanceKm, durationMin, source: "estimate", path: [from, to] };
}

/**
 * Server route (OpenRouteService when the secret is set, otherwise the same
 * estimate computed server-side). Returns null when the app should keep using
 * `localRoute` — no Supabase, signed out, offline, rate limited.
 */
export async function loadRoute(
  from: LatLng,
  to: LatLng,
  signal?: AbortSignal,
): Promise<RouteEstimate | null> {
  if (!geoApiEnabled) return null;

  const key = cacheKey(from, to);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) {
    return { ...hit.value, path: hit.value.path?.length ? hit.value.path : [from, to] };
  }

  const result = await callGeo<{
    source?: string;
    distance_km?: number;
    duration_min?: number;
    path?: { lat?: number; lng?: number }[];
  }>("route", { from, to }, signal);

  if (!result.ok) return null;
  const distanceKm = Number(result.data.distance_km);
  const durationMin = Number(result.data.duration_min);
  if (!Number.isFinite(distanceKm) || distanceKm <= 0 || !Number.isFinite(durationMin) || durationMin <= 0) {
    return null;
  }

  const path = (result.data.path ?? [])
    .map((p) => ({ lat: Number(p?.lat), lng: Number(p?.lng) }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && inBangladesh(p));

  const value: RouteEstimate = {
    distanceKm,
    durationMin,
    source: result.data.source === "ors" ? "ors" : "estimate",
    path: path.length >= 2 ? path : [from, to],
  };

  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), value });
  return value;
}
