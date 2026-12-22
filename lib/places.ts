import { DHAKA_CENTER, inBangladesh, searchPlaces, type LatLng } from "@/lib/dhaka";
import { callGeo, geoApiEnabled } from "@/lib/geoApi";

/**
 * Place search and place details.
 *
 * The Google Places key is NOT in this file (or anywhere in the bundle) any more:
 * search runs through the `geocode` Edge Function, which holds the key as a secret
 * and applies a per-user rate limit. Without a configured server the app falls
 * back to the curated Dhaka list plus the public Nominatim instance, so the demo
 * keeps working offline.
 */
export const isRemotePlaceSearch = geoApiEnabled;

export type PlaceSource = "google" | "osm" | "local";

export type PlaceSuggestion = {
  id: string;
  source: PlaceSource;
  primary: string;
  secondary: string;
  lat?: number;
  lng?: number;
};

export type PlaceDetails = {
  id: string;
  source: PlaceSource;
  name: string;
  address: string;
  lat: number;
  lng: number;
};

/** `limited` is the number of seconds to wait when the server rate limit is hit. */
export type PlaceSearchOutcome = {
  rows: PlaceSuggestion[];
  limited: number | null;
};

const CACHE_TTL = 5 * 60 * 1000;
const CACHE_MAX = 60;
const cache = new Map<string, { at: number; rows: PlaceSuggestion[] }>();

type GooglePrediction = {
  placePrediction?: {
    placeId?: string;
    text?: { text?: string };
    structuredFormat?: {
      mainText?: { text?: string };
      secondaryText?: { text?: string };
    };
  };
};

export function parseGoogleSuggestions(payload: unknown): PlaceSuggestion[] {
  const rows = (payload as { suggestions?: GooglePrediction[] } | null)?.suggestions ?? [];
  const out: PlaceSuggestion[] = [];
  for (const row of rows) {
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

type NominatimRow = {
  place_id?: number;
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
};

export function parseNominatimPlaces(payload: unknown): PlaceSuggestion[] {
  const rows = Array.isArray(payload) ? (payload as NominatimRow[]) : [];
  const out: PlaceSuggestion[] = [];
  for (const row of rows) {
    const lat = Number(row.lat);
    const lng = Number(row.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (!inBangladesh({ lat, lng })) continue;
    const display = (row.display_name ?? "").trim();
    const primary = (row.name ?? "").trim() || display.split(",")[0]?.trim() || "Place";
    const secondary = display.split(",").slice(1).join(",").trim();
    out.push({
      id: `osm:${lat.toFixed(6)},${lng.toFixed(6)}`,
      source: "osm",
      primary,
      secondary,
      lat,
      lng,
    });
  }
  return out;
}

export function localSuggestions(query: string): PlaceSuggestion[] {
  return searchPlaces(query).map((p) => ({
    id: `local:${p.id}`,
    source: "local" as const,
    primary: p.name,
    secondary: p.area,
    lat: p.lat,
    lng: p.lng,
  }));
}

function dedupe(list: PlaceSuggestion[]): PlaceSuggestion[] {
  const seen = new Set<string>();
  const out: PlaceSuggestion[] = [];
  for (const item of list) {
    const key = `${item.primary.toLowerCase()}|${item.lat?.toFixed(3) ?? ""}|${item.lng?.toFixed(3) ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

type ServerSuggestion = {
  id?: string;
  source?: string;
  primary?: string;
  secondary?: string;
  lat?: number;
  lng?: number;
};

function fromServer(rows: ServerSuggestion[]): PlaceSuggestion[] {
  const out: PlaceSuggestion[] = [];
  for (const row of rows) {
    const id = typeof row.id === "string" ? row.id.trim() : "";
    const primary = typeof row.primary === "string" ? row.primary.trim() : "";
    if (!id || !primary) continue;
    const lat = Number(row.lat);
    const lng = Number(row.lng);
    const hasPoint = Number.isFinite(lat) && Number.isFinite(lng) && inBangladesh({ lat, lng });
    if (typeof row.lat === "number" && typeof row.lng === "number" && !hasPoint) continue;
    out.push({
      id,
      source: row.source === "google" ? "google" : "osm",
      primary,
      secondary: typeof row.secondary === "string" ? row.secondary.trim() : "",
      ...(hasPoint ? { lat, lng } : {}),
    });
  }
  return out;
}

// Keyless fallback used only when the server is not configured.
async function nominatimAutocomplete(query: string, signal?: AbortSignal): Promise<PlaceSuggestion[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=bd&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal });
  if (!res.ok) return [];
  return parseNominatimPlaces(await res.json());
}

function cacheGet(key: string): PlaceSuggestion[] | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL) {
    cache.delete(key);
    return null;
  }
  return hit.rows;
}

function cacheSet(key: string, rows: PlaceSuggestion[]): void {
  if (rows.length === 0) return;
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), rows });
}

export async function autocompletePlaces(
  query: string,
  bias: LatLng = DHAKA_CENTER,
  signal?: AbortSignal,
): Promise<PlaceSearchOutcome> {
  const q = query.trim();
  if (q.length < 2) return { rows: [], limited: null };

  const key = `${q.toLowerCase()}|${bias.lat.toFixed(2)},${bias.lng.toFixed(2)}`;
  const cached = cacheGet(key);
  if (cached) return { rows: cached, limited: null };

  if (isRemotePlaceSearch) {
    const result = await callGeo<{ results?: ServerSuggestion[] }>(
      "geocode",
      { action: "autocomplete", query: q, lat: bias.lat, lng: bias.lng },
      signal,
    );
    if (result.ok) {
      const rows = dedupe(fromServer(result.data.results ?? [])).slice(0, 8);
      if (rows.length > 0) {
        cacheSet(key, rows);
        return { rows, limited: null };
      }
    } else if (result.limited) {
      // Keep the typed query useful: show the built-in Dhaka list and a note.
      return { rows: localSuggestions(q), limited: result.limited };
    }
  }

  const local = localSuggestions(q);
  let remote: PlaceSuggestion[] = [];
  try {
    remote = await nominatimAutocomplete(q, signal);
  } catch {
    remote = [];
  }
  const rows = dedupe([...local, ...remote]).slice(0, 8);
  cacheSet(key, rows);
  return { rows, limited: null };
}

export async function resolvePlace(place: PlaceSuggestion): Promise<PlaceDetails | null> {
  if (place.source === "google" && isRemotePlaceSearch) {
    const result = await callGeo<{ place?: { id?: string; name?: string; address?: string; lat?: number; lng?: number } }>(
      "geocode",
      { action: "details", placeId: place.id },
    );
    const found = result.ok ? result.data.place : null;
    const lat = Number(found?.lat);
    const lng = Number(found?.lng);
    if (found && Number.isFinite(lat) && Number.isFinite(lng)) {
      return {
        id: found.id ?? place.id,
        source: "google",
        name: found.name ?? place.primary,
        address: found.address ?? place.secondary,
        lat,
        lng,
      };
    }
  }
  if (typeof place.lat === "number" && typeof place.lng === "number") {
    return {
      id: place.id,
      source: place.source,
      name: place.primary,
      address: place.secondary || place.primary,
      lat: place.lat,
      lng: place.lng,
    };
  }
  return null;
}
