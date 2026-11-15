import { useCallback } from "react";
import { DHAKA_CENTER, type LatLng } from "@/lib/dhaka";
import { useLocationStore } from "@/stores/locationStore";

const FALLBACK: LatLng = DHAKA_CENTER;

export function useLocation() {
  const coords = useLocationStore((s) => s.coords);
  const accuracy = useLocationStore((s) => s.accuracy);
  const label = useLocationStore((s) => s.label);
  const permission = useLocationStore((s) => s.permission);
  const tracking = useLocationStore((s) => s.tracking);
  const locating = useLocationStore((s) => s.locating);

  const locate = useCallback(() => useLocationStore.getState().locate(), []);

  return {
    location: coords ?? FALLBACK,
    coords,
    accuracy,
    label,
    permission,
    tracking,
    precision: coords ? ("gps" as const) : ("approx" as const),
    locating,
    locate,
  };
}
