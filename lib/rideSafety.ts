/**
 * Geometry and rules for live ride tracking and route-deviation detection.
 *
 * Pure functions only: they run identically in the app (demo backend) and are
 * mirrored by the SQL helpers in supabase/migrations/0013_live_ride_safety.sql.
 * All distances are metres.
 */
import { haversineKm, type LatLng } from "./dhaka";
import { RIDE_SAFETY } from "@/config/safety";

const METERS_PER_DEG_LAT = 110_574;

/** Straight-line distance in metres. */
export function metersBetween(a: LatLng, b: LatLng): number {
  return haversineKm(a, b) * 1000;
}

/** Local flat projection around a reference latitude (accurate over a few km). */
function projectMeters(p: LatLng, refLat: number): { x: number; y: number } {
  const scale = Math.cos((refLat * Math.PI) / 180);
  return { x: p.lng * 111_320 * scale, y: p.lat * METERS_PER_DEG_LAT };
}

/** Distance from a point to one route segment, in metres. */
export function distanceToSegmentM(p: LatLng, a: LatLng, b: LatLng): number {
  const q = projectMeters(p, p.lat);
  const s = projectMeters(a, p.lat);
  const e = projectMeters(b, p.lat);
  const dx = e.x - s.x;
  const dy = e.y - s.y;
  if (dx === 0 && dy === 0) return Math.hypot(q.x - s.x, q.y - s.y);
  let t = ((q.x - s.x) * dx + (q.y - s.y) * dy) / (dx * dx + dy * dy);
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(q.x - (s.x + t * dx), q.y - (s.y + t * dy));
}

/** Shortest distance from a point to a polyline (metres). Infinity for an empty line. */
export function distanceToRouteM(p: LatLng, route: LatLng[]): number {
  if (route.length === 0) return Number.POSITIVE_INFINITY;
  if (route.length === 1) return metersBetween(p, route[0]);
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < route.length - 1; i++) {
    best = Math.min(best, distanceToSegmentM(p, route[i], route[i + 1]));
  }
  return best;
}

/** True when a reading is accurate enough to judge a deviation with. */
export function readingIsReliable(accuracy: number | null | undefined): boolean {
  return typeof accuracy === "number" && accuracy > 0 && accuracy <= RIDE_SAFETY.deviation.maxAccuracyM;
}

export type DeviationDecision = {
  /** Metres from the planned route (Infinity when there is no route yet). */
  distanceM: number;
  /** Off-route streak after this reading. */
  streak: number;
  /** This reading should raise the alert. */
  fire: boolean;
};

/**
 * One reading → one decision. The caller keeps `streak` on the ride:
 *
 *   - only reliable readings count (accuracy ≤ 50 m)
 *   - nothing is judged during the first 30 s of the ride
 *   - 3 consecutive off-route readings (≈15 s at a 4 s cadence) trigger the alert
 *   - a 2-minute cooldown follows every alert, and at most 6 per ride
 */
export function evaluateDeviation(input: {
  point: LatLng;
  route: LatLng[] | null | undefined;
  accuracy: number | null | undefined;
  startedAt: string | null | undefined;
  streak: number | undefined;
  lastAlertAt: string | null | undefined;
  alertsSoFar: number;
  now: number;
}): DeviationDecision {
  const { point, route, accuracy, startedAt, streak = 0, lastAlertAt, alertsSoFar, now } = input;
  if (!route || route.length < 2) return { distanceM: Number.POSITIVE_INFINITY, streak: 0, fire: false };
  if (!readingIsReliable(accuracy)) return { distanceM: 0, streak: 0, fire: false };
  if (startedAt && now - new Date(startedAt).getTime() < RIDE_SAFETY.deviation.ignoreAfterStartMs) {
    return { distanceM: 0, streak: 0, fire: false };
  }

  const distanceM = distanceToRouteM(point, route);
  if (distanceM <= RIDE_SAFETY.deviation.thresholdM) return { distanceM, streak: 0, fire: false };

  const nextStreak = streak + 1;
  if (nextStreak < RIDE_SAFETY.deviation.consecutive) return { distanceM, streak: nextStreak, fire: false };
  if (alertsSoFar >= RIDE_SAFETY.deviation.maxPerRide) return { distanceM, streak: nextStreak, fire: false };
  if (lastAlertAt && now - new Date(lastAlertAt).getTime() < RIDE_SAFETY.deviation.cooldownMs) {
    return { distanceM, streak: nextStreak, fire: false };
  }
  return { distanceM, streak: 0, fire: true };
}

/** Ride statuses during which the two parties share their live location. */
export const SHARING_STATUSES = ["taken", "on_the_way", "in_progress", "picked_up"] as const;

export function isSharingStatus(status: string): boolean {
  return (SHARING_STATUSES as readonly string[]).includes(status);
}

/** The ride has started and the planned route is being followed. */
export function isRideInProgress(status: string): boolean {
  return status === "in_progress";
}

/** "Driver has arrived" / "Start ride" gate: within 100 m of the pickup. */
export function withinArrivalRadius(from: LatLng | null | undefined, to: LatLng | null | undefined): boolean {
  if (!from || !to) return false;
  return metersBetween(from, to) <= RIDE_SAFETY.proximity.radiusM;
}

/** Google Maps link used when sharing a live position with an emergency contact. */
export function mapsLink(point: LatLng): string {
  return `https://maps.google.com/?q=${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
}
