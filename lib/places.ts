import { DHAKA_CENTER, searchPlaces, type LatLng } from "@/lib/dhaka";

const apiKey = (process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? "").trim();

export const isGooglePlacesConfigured = apiKey.length > 10;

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

const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map<string, { at: number; list: PlaceSuggestion[] }>();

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

async function googleAutocomplete(query: string, bias: LatLng): Promise<PlaceSuggestion[]> {
  const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey },
    body: JSON.stringify({
      input: query,
      languageCode: "en",
      includedRegionCodes: ["bd"],
      locationBias: { circle: { center: { latitude: bias.lat, longitude: bias.lng }, radius: 30000 } },
    }),
  });
  if (!res.ok) return [];
  return parseGoogleSuggestions(await res.json());
}

async function nominatimAutocomplete(query: string): Promise<PlaceSuggestion[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=bd&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) return [];
  return parseNominatimPlaces(await res.json());
}

export async function autocompletePlaces(query: string, bias: LatLng = DHAKA_CENTER): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const key = `${q.toLowerCase()}|${bias.lat.toFixed(2)},${bias.lng.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.list;

  let list: PlaceSuggestion[] = [];
  if (isGooglePlacesConfigured) {
    try {
      list = await googleAutocomplete(q, bias);
    } catch {
      list = [];
    }
  }
  if (list.length === 0) {
    const local = localSuggestions(q);
    let remote: PlaceSuggestion[] = [];
    try {
      remote = await nominatimAutocomplete(q);
    } catch {
      remote = [];
    }
    list = dedupe([...local, ...remote]).slice(0, 8);
  }

  if (list.length > 0) cache.set(key, { at: Date.now(), list });
  return list;
}

export async function resolvePlace(place: PlaceSuggestion): Promise<PlaceDetails | null> {
  if (place.source === "google") {
    try {
      const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(place.id)}?fields=id,displayName,formattedAddress,location&languageCode=en`;
      const res = await fetch(url, { headers: { "X-Goog-Api-Key": apiKey } });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude?: number; longitude?: number };
      };
      const lat = data.location?.latitude;
      const lng = data.location?.longitude;
      if (typeof lat !== "number" || typeof lng !== "number") return null;
      return {
        id: place.id,
        source: "google",
        name: data.displayName?.text ?? place.primary,
        address: data.formattedAddress ?? place.secondary,
        lat,
        lng,
      };
    } catch {
      return null;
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
