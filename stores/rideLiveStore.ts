/**
 * Live ride tracking, client side.
 *
 * One store per open ride screen:
 *   - publishes this device's position while the ride is active (4 s while
 *     moving, 12 s while still, only with a good fix, never after the rider
 *     turned sharing off),
 *   - polls the ride's live state (latest positions + short trail + safety
 *     alerts) so both phones see each other move,
 *   - stops everything when the ride completes, is cancelled, or the screen
 *     closes.
 *
 * The server (demo backend today, Supabase + RLS after the migration) is the
 * only place that decides who may read or write a ride's location: a third
 * account gets an empty answer, not an error.
 */
import { Platform } from "react-native";
import { create } from "zustand";
import { RIDE_SAFETY } from "@/config/safety";
import { backend } from "@/lib/backend";
import type { LatLng } from "@/lib/dhaka";
import { distanceToRouteM, metersBetween } from "@/lib/rideSafety";
import type { RideLivePosition, RideLocationTrail, RideSafetyEvent } from "@/lib/types";
import { startRideTracking, stopRideTracking } from "@/lib/rideTrackingTask";
import { useDataStore } from "@/stores/dataStore";
import { useLocationStore } from "@/stores/locationStore";

const POLL_MS = 4000;

export type RideLiveSnapshot = {
  positions: RideLivePosition[];
  trail: RideLocationTrail[];
  events: RideSafetyEvent[];
  alert: { at: string; respondedByMe: boolean; respondedByOther: boolean } | null;
  sharing: boolean;
  loading: boolean;
  error: "rate_limited" | "accuracy" | "offline" | null;
  /** This device is currently publishing. */
  publishing: boolean;
  /** The rider switched sharing off. */
  paused: boolean;
  /** Web only: the tab is hidden, so the browser pauses GPS. */
  backgrounded: boolean;
  /** Metres from the planned route, when the ride is in progress. */
  offRouteM: number | null;
};

const EMPTY: RideLiveSnapshot = {
  positions: [],
  trail: [],
  events: [],
  alert: null,
  sharing: false,
  loading: true,
  error: null,
  publishing: false,
  paused: false,
  backgrounded: false,
  offRouteM: null,
};

type LiveState = {
  rides: Record<string, RideLiveSnapshot>;
  /** Start sharing + polling for a ride this device is part of. */
  open: (rideId: string) => void;
  /** Stop sharing + polling (screen closed or ride finished). */
  close: (rideId: string) => void;
  /** "Stop sharing" / "Share again". */
  setPaused: (rideId: string, paused: boolean) => Promise<void>;
  refresh: (rideId: string) => Promise<void>;
  setBackgrounded: (rideId: string, hidden: boolean) => void;
};

const timers = new Map<string, ReturnType<typeof setInterval>>();
const publishers = new Map<string, ReturnType<typeof setInterval>>();
const lastSent = new Map<string, { point: LatLng; at: number }>();

function rideOf(rideId: string) {
  return useDataStore.getState().requests.find((r) => r.id === rideId) ?? null;
}

function isActive(status: string | undefined): boolean {
  return status === "taken" || status === "on_the_way" || status === "in_progress" || status === "picked_up";
}

export const useRideLiveStore = create<LiveState>((set, get) => ({
  rides: {},

  open: (rideId) => {
    if (timers.has(rideId)) return;
    const patch = (next: Partial<RideLiveSnapshot>) =>
      set((s) => ({ rides: { ...s.rides, [rideId]: { ...(s.rides[rideId] ?? EMPTY), ...next } } }));
    patch({});

    const poll = async () => {
      const actorId = useDataStore.getState().actorId;
      const ride = rideOf(rideId);
      if (!actorId || !ride) return;
      if (!isActive(ride.status)) {
        // Ride over: stop everything and flush the snapshot.
        get().close(rideId);
        return;
      }
      const snapshot = await backend.getRideLiveState(actorId, rideId);
      if (!snapshot.ok) {
        patch({ loading: false, error: "offline" });
        return;
      }
      const mine = snapshot.positions.find((p) => p.user_id === actorId) ?? null;
      const route = ride.route_polyline ?? null;
      patch({
        positions: snapshot.positions,
        trail: snapshot.trail,
        events: snapshot.events,
        alert: snapshot.alert,
        sharing: snapshot.sharing,
        loading: false,
        error: null,
        publishing: !!mine && !get().rides[rideId]?.paused,
        offRouteM:
          route && mine && mine.accuracy !== null
            ? Math.round(distanceToRouteM(mine.location, route))
            : null,
      });
    };
    void poll();
    timers.set(rideId, setInterval(() => void poll(), POLL_MS));

    // Publisher: the same cadence as the requirement — 3–5 s while moving.
    const publish = async () => {
      const state = get().rides[rideId];
      if (state?.paused) return;
      const actorId = useDataStore.getState().actorId;
      const ride = rideOf(rideId);
      const { coords, accuracy } = useLocationStore.getState();
      if (!actorId || !ride || !isActive(ride.status) || !coords) return;
      if (ride.requester_id !== actorId && ride.acceptor_id !== actorId) return;
      if (accuracy === null || accuracy > RIDE_SAFETY.share.minAccuracyM) return;

      const previous = lastSent.get(rideId);
      const moved = previous ? metersBetween(previous.point, coords) : Infinity;
      const elapsed = previous ? Date.now() - previous.at : Infinity;
      const interval =
        moved < RIDE_SAFETY.share.minMoveM ? RIDE_SAFETY.share.intervalStillMs : RIDE_SAFETY.share.intervalMovingMs;
      if (elapsed < interval) return;

      lastSent.set(rideId, { point: coords, at: Date.now() });
      const result = await backend.publishLiveLocation(actorId, rideId, { location: coords, accuracy });
      if (!result.ok) {
        if (result.reason === "rate_limited") patch({ error: "rate_limited" });
        else if (result.reason === "accuracy") patch({ error: "accuracy" });
      }
    };
    publishers.set(rideId, setInterval(() => void publish(), 2000));

    // Make sure a watch is running so there is something to publish.
    void useLocationStore.getState().watch();

    // Native: keep publishing with the screen off (foreground service).
    // Web: no-op — the browser pauses GPS in a hidden tab, and the panel says so.
    const actor = useDataStore.getState().actorId;
    if (actor) void startRideTracking(rideId, actor);
  },

  close: (rideId) => {
    const poll = timers.get(rideId);
    if (poll) clearInterval(poll);
    const publish = publishers.get(rideId);
    if (publish) clearInterval(publish);
    timers.delete(rideId);
    publishers.delete(rideId);
    lastSent.delete(rideId);
    void stopRideTracking();
    set((s) => {
      const next = { ...s.rides };
      delete next[rideId];
      return { rides: next };
    });
  },

  setPaused: async (rideId, paused) => {
    const actorId = useDataStore.getState().actorId;
    set((s) => ({
      rides: { ...s.rides, [rideId]: { ...(s.rides[rideId] ?? EMPTY), paused } },
    }));
    if (!actorId) return;
    if (paused) {
      await backend.stopSharingLocation(actorId, rideId);
      lastSent.delete(rideId);
    } else {
      void useLocationStore.getState().watch();
    }
  },

  refresh: async (rideId) => {
    const actorId = useDataStore.getState().actorId;
    if (!actorId) return;
    const snapshot = await backend.getRideLiveState(actorId, rideId);
    if (!snapshot.ok) return;
    set((s) => ({
      rides: {
        ...s.rides,
        [rideId]: {
          ...(s.rides[rideId] ?? EMPTY),
          positions: snapshot.positions,
          trail: snapshot.trail,
          events: snapshot.events,
          alert: snapshot.alert,
          sharing: snapshot.sharing,
          loading: false,
        },
      },
    }));
  },

  setBackgrounded: (rideId, hidden) => {
    set((s) => ({
      rides: { ...s.rides, [rideId]: { ...(s.rides[rideId] ?? EMPTY), backgrounded: hidden } },
    }));
  },
}));

/** True when this platform pauses GPS in a hidden tab (web only). */
export const backgroundTrackingRisk = Platform.OS === "web";

/** Called once by the ride screen: opens the ride and follows tab visibility. */
export function useRideLive(rideId: string | undefined) {
  const snapshot = useRideLiveStore((s) => (rideId ? s.rides[rideId] : undefined)) ?? EMPTY;
  return { ...snapshot, backgroundTrackingRisk };
}
