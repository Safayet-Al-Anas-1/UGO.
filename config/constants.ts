// TODO: confirm exact ULAB campus lat/lng.
export const ULAB_CAMPUS = { latitude: 23.7465, longitude: 90.3762 };

export const DHAKA_BOUNDS = {
  minLat: 23.6, maxLat: 23.92,
  minLng: 90.3, maxLng: 90.52,
};

export const DEFAULT_ZOOM_DELTA = 0.01;

export const isInsideDhaka = (lat: number, lng: number): boolean =>
  lat >= DHAKA_BOUNDS.minLat && lat <= DHAKA_BOUNDS.maxLat &&
  lng >= DHAKA_BOUNDS.minLng && lng <= DHAKA_BOUNDS.maxLng;
