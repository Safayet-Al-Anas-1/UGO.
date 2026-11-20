import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { Platform } from "react-native";
import { create } from "zustand";
import { haversineKm, type LatLng } from "@/lib/dhaka";
import { reverseGeocode } from "@/lib/geocode";

const TRACKING_KEY = "ugo.location.tracking";
const LABEL_DISTANCE_KM = 0.2;
const FIX_TIMEOUT_MS = 12000;

export type LocationPermission = "unknown" | "granted" | "denied" | "undetermined";

type LocationState = {
  coords: LatLng | null;
  accuracy: number | null;
  label: string | null;
  permission: LocationPermission;
  tracking: boolean;
  locating: boolean;
  initialized: boolean;
  error: "unavailable" | "watch-failed" | null;
  init: () => Promise<void>;
  locate: () => Promise<LatLng | null>;
  watch: () => Promise<boolean>;
  setTracking: (on: boolean) => Promise<boolean>;
  refreshLabel: (p: LatLng) => Promise<void>;
};

type SetState = (partial: Partial<LocationState>) => void;

let watchSub: { remove: () => void } | null = null;
let labeledAt: LatLng | null = null;
let initPromise: Promise<void> | null = null;

function toLatLng(loc: Location.LocationObject): LatLng {
  return { lat: loc.coords.latitude, lng: loc.coords.longitude };
}

function permissionFrom(perm: Location.LocationPermissionResponse): LocationPermission {
  if (perm.granted) return "granted";
  return perm.canAskAgain ? "undetermined" : "denied";
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

async function getPermission(ask: boolean): Promise<Location.LocationPermissionResponse> {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted || !ask) return current;
  return Location.requestForegroundPermissionsAsync();
}

function applyFix(loc: Location.LocationObject, set: SetState) {
  const p = toLatLng(loc);
  set({ coords: p, accuracy: loc.coords.accuracy ?? null, error: null });
  if (!labeledAt || haversineKm(p, labeledAt) > LABEL_DISTANCE_KM) {
    labeledAt = p;
    void reverseGeocode(p).then((label) => {
      if (label) set({ label });
    });
  }
}

async function stopWatch() {
  watchSub?.remove();
  watchSub = null;
}

// expo-location's web watch mixes up its subscription id with the browser's watch id,
// so callbacks can be dropped. Native uses the expo subscription.
async function startWatch(set: SetState) {
  await stopWatch();
  if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.geolocation) {
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        applyFix(
          {
            coords: {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              altitude: pos.coords.altitude,
              accuracy: pos.coords.accuracy,
              altitudeAccuracy: pos.coords.altitudeAccuracy,
              heading: pos.coords.heading,
              speed: pos.coords.speed,
            },
            timestamp: pos.timestamp,
          },
          set,
        );
      },
      undefined,
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    watchSub = { remove: () => navigator.geolocation.clearWatch(id) };
    return;
  }
  watchSub = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.High, distanceInterval: 10, timeInterval: 5000 },
    (loc) => applyFix(loc, set),
  );
}

async function beginTracking(set: SetState): Promise<boolean> {
  set({ locating: true, error: null });
  try {
    const perm = await getPermission(true);
    if (!perm.granted) {
      set({ permission: "denied", tracking: false, locating: false });
      return false;
    }
    set({ permission: "granted" });

    const last = await Location.getLastKnownPositionAsync().catch(() => null);
    if (last) applyFix(last, set);
    const current = await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      FIX_TIMEOUT_MS,
    );
    if (current) applyFix(current, set);
    try {
      await startWatch(set);
    } catch {
      set({ error: "watch-failed" });
    }
    set({ tracking: true, locating: false });
    void AsyncStorage.setItem(TRACKING_KEY, "on").catch(() => {});
    return true;
  } catch {
    set({ locating: false, error: "unavailable" });
    return false;
  }
}

export const useLocationStore = create<LocationState>((set, get) => ({
  coords: null,
  accuracy: null,
  label: null,
  permission: "unknown",
  tracking: false,
  locating: false,
  initialized: false,
  error: null,

  init: async () => {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      let stored: string | null = null;
      try {
        stored = await AsyncStorage.getItem(TRACKING_KEY);
      } catch {
        stored = null;
      }
      const enabled = stored !== "off";
      if (!enabled) {
        set({ initialized: true, tracking: false });
        try {
          set({ permission: permissionFrom(await Location.getForegroundPermissionsAsync()) });
        } catch {
          set({ permission: "unknown" });
        }
        return;
      }
      await beginTracking(set);
      set({ initialized: true });
    })();
    return initPromise;
  },

  locate: async () => {
    set({ locating: true, error: null });
    try {
      const perm = await getPermission(true);
      if (!perm.granted) {
        set({ permission: "denied", locating: false });
        return null;
      }
      set({ permission: "granted" });
      const loc = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        FIX_TIMEOUT_MS,
      );
      if (loc) applyFix(loc, set);
      if (get().tracking && !watchSub) {
        try {
          await startWatch(set);
        } catch {
          set({ error: "watch-failed" });
        }
      }
      set({ locating: false });
      return loc ? toLatLng(loc) : get().coords;
    } catch {
      set({ locating: false, error: "unavailable" });
      return null;
    }
  },

  // Follow the device while a trip is active without changing the saved tracking preference.
  watch: async () => {
    if (watchSub) return true;
    try {
      const perm = await getPermission(false);
      if (!perm.granted) return false;
      set({ permission: "granted" });
      await startWatch(set);
      return true;
    } catch {
      set({ error: "watch-failed" });
      return false;
    }
  },

  setTracking: async (on) => {
    if (!on) {
      await stopWatch();
      set({ tracking: false });
      void AsyncStorage.setItem(TRACKING_KEY, "off").catch(() => {});
      return true;
    }
    const ok = await beginTracking(set);
    if (!ok) void AsyncStorage.setItem(TRACKING_KEY, "off").catch(() => {});
    return ok;
  },

  refreshLabel: async (p) => {
    const label = await reverseGeocode(p);
    if (label) set({ label });
  },
}));
