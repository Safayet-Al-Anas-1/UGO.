/**
 * Ride safety + live tracking configuration.
 *
 * Every threshold the ride-safety features use lives here, so the app and the
 * SQL functions can be tuned without hunting through screens. The same numbers
 * are documented in supabase/migrations/0013_live_ride_safety.sql.
 */
export const RIDE_SAFETY = {
  /** Bangladesh national emergency number. One place to change it. */
  emergencyNumber: "999",

  /** Live location sharing. */
  share: {
    /** Normal cadence while moving (the requirement is 3–5 s). */
    intervalMovingMs: 4000,
    /** Slower cadence while standing still, to spare the battery. */
    intervalStillMs: 12000,
    /** A fix must be at least this accurate (metres) to be shared. */
    minAccuracyM: 60,
    /** Below this speed (km/h) the device counts as standing still. */
    stillSpeedKmh: 2,
    /** A move of at least this many metres counts as movement. */
    minMoveM: 12,
    /** Server-side write limit per user per ride, per minute. */
    writesPerMinute: 30,
  },

  /** Route-deviation detection. */
  deviation: {
    /** Distance from the planned route that counts as off-route (metres). */
    thresholdM: 150,
    /** Consecutive off-route readings needed before alerting. */
    consecutive: 3,
    /** Readings worse than this accuracy are ignored (metres). */
    maxAccuracyM: 50,
    /** No alerts during the first 30 s of the ride. */
    ignoreAfterStartMs: 30_000,
    /** No second alert within 2 minutes of a response. */
    cooldownMs: 120_000,
    /** One alert at a time; at most this many per ride. */
    maxPerRide: 6,
  },

  /** Arrival detection and the unanswered-alert escalation. */
  proximity: {
    /** "Driver has arrived" / "Start ride" / "Have you arrived?" radius (metres). */
    radiusM: 100,
  },
  escalation: {
    /** Re-send once if nobody answers within 60 s. */
    resendAfterMs: 60_000,
  },

  /** Trail rows are deleted when the ride ends, and in any case after 24 h. */
  trailRetentionHours: 24,
} as const;

/** True when a reading is accurate enough to judge a deviation with. */
export function accuracyOk(accuracy: number | null | undefined): boolean {
  return typeof accuracy === "number" && accuracy > 0 && accuracy <= RIDE_SAFETY.deviation.maxAccuracyM;
}
