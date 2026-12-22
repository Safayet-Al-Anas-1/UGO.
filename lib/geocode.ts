import { Platform } from "react-native";
import * as Location from "expo-location";
import type { LatLng } from "@/lib/dhaka";
import { callGeo, geoApiEnabled } from "@/lib/geoApi";

const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map<string, { label: string | null; at: number }>();

function cacheKey(p: LatLng): string {
  return `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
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

/**
 * Server-side reverse geocoding (the `geocode` Edge Function). Keeps providers,
 * keys and rate limits off the device; returns null so the caller can fall back.
 */
async function serverReverse(p: LatLng): Promise<string | null> {
  if (!geoApiEnabled) return null;
  const result = await callGeo<{ label?: string | null }>("geocode", {
    action: "reverse",
    lat: p.lat,
    lng: p.lng,
  });
  if (!result.ok) return null;
  return result.data.label ?? null;
}

// Fallback for a device with no server configured (or a signed-out session).
async function nominatimReverse(p: LatLng): Promise<string | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${p.lat}&lon=${p.lng}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    name?: string;
    address?: Record<string, string | undefined>;
  };
  const a = data.address ?? {};
  const street = [a.house_number, a.road].filter(Boolean).join(" ");
  return joinParts([
    data.name,
    street || a.road,
    a.neighbourhood ?? a.suburb ?? a.quarter,
    a.city_district ?? a.city ?? a.town,
  ]);
}

async function nativeReverse(p: LatLng): Promise<string | null> {
  const rows = await Location.reverseGeocodeAsync({ latitude: p.lat, longitude: p.lng });
  const r = rows[0];
  if (!r) return null;
  if (r.formattedAddress) return r.formattedAddress;
  const street = [r.streetNumber, r.street].filter(Boolean).join(" ");
  return joinParts([r.name && r.name !== street ? r.name : null, street, r.district, r.city]);
}

export async function reverseGeocode(p: LatLng): Promise<string | null> {
  const key = cacheKey(p);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.label;

  let label: string | null = null;
  try {
    label = await serverReverse(p);
    if (!label) {
      // Native devices can always ask the OS; the web build falls back to the
      // public Nominatim instance.
      label = Platform.OS === "web" ? await nominatimReverse(p) : await nativeReverse(p);
    }
  } catch {
    label = null;
  }
  cache.set(key, { label, at: Date.now() });
  return label;
}
