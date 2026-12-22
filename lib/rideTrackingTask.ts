/**
 * Background ride tracking (native only).
 *
 * While a ride is active the app registers a foreground-service location task,
 * so the driver's/passenger's position keeps updating when the screen turns off
 * or the app is in the background. Android shows the required notification
 * ("ULAB GO! is sharing your ride location"); iOS uses the `location`
 * background mode (app.json).
 *
 * Stopping is guaranteed: the ride screen stopping sharing, a completed/
 * cancelled ride (the store closes the ride), or the next app start clearing a
 * stale ride id all stop the task.
 *
 * Expo Go cannot run background tasks — every call here is wrapped, so the app
 * simply keeps the foreground watch instead of crashing.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { RIDE_SAFETY } from "@/config/safety";
import { backend } from "./backend";
import type { LatLng } from "./dhaka";

export const RIDE_LOCATION_TASK = "ugo-ride-location";
const RIDE_KEY = "ugo.ride.active";
const ACTOR_KEY = "ugo.ride.actor";

const native = Platform.OS === "android" || Platform.OS === "ios";

// Defined once per JS context. The task runs even when no screen is mounted, so
// it reads the ride id from storage and publishes straight to the backend.
if (native && !TaskManager.isTaskDefined(RIDE_LOCATION_TASK)) {
  TaskManager.defineTask(RIDE_LOCATION_TASK, async ({ data, error }) => {
    if (error) return;
    const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations ?? [];
    const last = locations[locations.length - 1];
    if (!last) return;
    const [rideId, actorId] = await Promise.all([
      AsyncStorage.getItem(RIDE_KEY),
      AsyncStorage.getItem(ACTOR_KEY),
    ]);
    if (!rideId || !actorId) return;
    if (last.coords.accuracy != null && last.coords.accuracy > RIDE_SAFETY.share.minAccuracyM) return;
    const point: LatLng = { lat: last.coords.latitude, lng: last.coords.longitude };
    await backend
      .publishLiveLocation(actorId, rideId, {
        location: point,
        accuracy: last.coords.accuracy,
        speed: last.coords.speed,
        heading: last.coords.heading,
      })
      .catch(() => undefined);
  });
}

export async function startRideTracking(rideId: string, actorId: string): Promise<boolean> {
  if (!native) return false;
  try {
    const { status } = await Location.getBackgroundPermissionsAsync();
    if (status !== "granted") {
      // Never block the ride on this: foreground sharing still works.
      const asked = await Location.requestBackgroundPermissionsAsync().catch(() => null);
      if (asked?.status !== "granted") return false;
    }
    await AsyncStorage.multiSet([
      [RIDE_KEY, rideId],
      [ACTOR_KEY, actorId],
    ]);
    const already = await Location.hasStartedLocationUpdatesAsync(RIDE_LOCATION_TASK).catch(() => false);
    if (already) return true;
    await Location.startLocationUpdatesAsync(RIDE_LOCATION_TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: RIDE_SAFETY.share.intervalMovingMs,
      distanceInterval: RIDE_SAFETY.share.minMoveM,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: "ULAB GO!",
        notificationBody: "Sharing your ride location with the other person on this ride.",
        notificationColor: "#1E56C8",
        killServiceOnDestroy: false,
      },
    });
    return true;
  } catch {
    // Expo Go / permission denied / platform without background tasks.
    return false;
  }
}

export async function stopRideTracking(): Promise<void> {
  if (!native) return;
  try {
    await AsyncStorage.multiRemove([RIDE_KEY, ACTOR_KEY]);
    const started = await Location.hasStartedLocationUpdatesAsync(RIDE_LOCATION_TASK).catch(() => false);
    if (started) await Location.stopLocationUpdatesAsync(RIDE_LOCATION_TASK);
  } catch {
    // Nothing to stop.
  }
}
