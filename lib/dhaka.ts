export type LatLng = { lat: number; lng: number };

export const DHAKA_CENTER: LatLng = { lat: 23.8103, lng: 90.4125 };

// Greater Dhaka bounding box (south-west → north-east).
export const DHAKA_BOUNDS = {
  south: 23.68,
  west: 90.30,
  north: 23.92,
  east: 90.48,
};

export function inDhaka(p: LatLng): boolean {
  return p.lat >= DHAKA_BOUNDS.south && p.lat <= DHAKA_BOUNDS.north && p.lng >= DHAKA_BOUNDS.west && p.lng <= DHAKA_BOUNDS.east;
}

// Bangladesh, padded: used to drop search results from other countries.
export const BANGLADESH_BOUNDS = { south: 20.5, west: 88.0, north: 26.7, east: 92.7 };

export function inBangladesh(p: LatLng): boolean {
  return p.lat >= BANGLADESH_BOUNDS.south && p.lat <= BANGLADESH_BOUNDS.north && p.lng >= BANGLADESH_BOUNDS.west && p.lng <= BANGLADESH_BOUNDS.east;
}

export function clampToDhaka(p: LatLng): LatLng {
  return {
    lat: Math.min(DHAKA_BOUNDS.north, Math.max(DHAKA_BOUNDS.south, p.lat)),
    lng: Math.min(DHAKA_BOUNDS.east, Math.max(DHAKA_BOUNDS.west, p.lng)),
  };
}

export type Place = { id: string; name: string; area: string; lat: number; lng: number };

// Curated Dhaka places used for destination autocomplete (restricted to Dhaka).
export const DHAKA_PLACES: Place[] = [
  { id: "gulshan", name: "Gulshan 1", area: "Gulshan", lat: 23.7806, lng: 90.4142 },
  { id: "gulshan2", name: "Gulshan 2", area: "Gulshan", lat: 23.7925, lng: 90.4078 },
  { id: "banani", name: "Banani", area: "Banani", lat: 23.7937, lng: 90.4066 },
  { id: "dhanmondi", name: "Dhanmondi 27", area: "Dhanmondi", lat: 23.7561, lng: 90.3742 },
  { id: "dhanmondi32", name: "Dhanmondi 32", area: "Dhanmondi", lat: 23.7515, lng: 90.3787 },
  { id: "uttara", name: "Uttara Sector 7", area: "Uttara", lat: 23.8679, lng: 90.3986 },
  { id: "uttara10", name: "Uttara Sector 10", area: "Uttara", lat: 23.8759, lng: 90.3903 },
  { id: "mirpur", name: "Mirpur 10", area: "Mirpur", lat: 23.8069, lng: 90.3687 },
  { id: "mirpur1", name: "Mirpur 1", area: "Mirpur", lat: 23.7983, lng: 90.3536 },
  { id: "motijheel", name: "Motijheel", area: "Motijheel", lat: 23.7330, lng: 90.4172 },
  { id: "farmgate", name: "Farmgate", area: "Farmgate", lat: 23.7583, lng: 90.3894 },
  { id: "karwan", name: "Karwan Bazar", area: "Karwan Bazar", lat: 23.7516, lng: 90.3934 },
  { id: "mohakhali", name: "Mohakhali", area: "Mohakhali", lat: 23.7786, lng: 90.4008 },
  { id: "bashundhara", name: "Bashundhara R/A", area: "Bashundhara", lat: 23.8180, lng: 90.4272 },
  { id: "badda", name: "Badda", area: "Badda", lat: 23.7806, lng: 90.4258 },
  { id: "rampura", name: "Rampura", area: "Rampura", lat: 23.7612, lng: 90.4203 },
  { id: "malibagh", name: "Malibagh", area: "Malibagh", lat: 23.7484, lng: 90.4119 },
  { id: "shahbagh", name: "Shahbagh", area: "Shahbagh", lat: 23.7389, lng: 90.3958 },
  { id: "newmarket", name: "New Market", area: "New Market", lat: 23.7337, lng: 90.3858 },
  { id: "lalbagh", name: "Lalbagh Fort", area: "Old Dhaka", lat: 23.7196, lng: 90.3883 },
  { id: "sadarghat", name: "Sadarghat", area: "Old Dhaka", lat: 23.7099, lng: 90.4110 },
  { id: "kamalapur", name: "Kamalapur Station", area: "Motijheel", lat: 23.7343, lng: 90.4256 },
  { id: "airport", name: "Hazrat Shahjalal Airport", area: "Uttara", lat: 23.8475, lng: 90.4028 },
  { id: "ulab", name: "ULAB — Permanent Campus", area: "Mohammadpur", lat: 23.7646, lng: 90.3590 },
  { id: "mohammadpur", name: "Mohammadpur", area: "Mohammadpur", lat: 23.7658, lng: 90.3587 },
  { id: "tejgaon", name: "Tejgaon", area: "Tejgaon", lat: 23.7639, lng: 90.3958 },
  { id: "hatirjheel", name: "Hatirjheel", area: "Hatirjheel", lat: 23.7566, lng: 90.4044 },
];

export function searchPlaces(query: string): Place[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return DHAKA_PLACES.filter(
    (p) => p.name.toLowerCase().includes(q) || p.area.toLowerCase().includes(q),
  ).slice(0, 6);
}

const R = 6371; // km
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Road distance is longer than straight-line; Dhaka traffic ~18 km/h average.
export function estimateRoute(a: LatLng, b: LatLng) {
  const straight = haversineKm(a, b);
  const distanceKm = Math.round(straight * 1.35 * 10) / 10;
  const durationMin = Math.max(4, Math.round((distanceKm / 18) * 60));
  return { distanceKm, durationMin };
}

// Build a gentle multi-stop polyline so the route reads like a road, not a chord.
export function routePath(a: LatLng, b: LatLng): LatLng[] {
  const mid1 = { lat: a.lat + (b.lat - a.lat) * 0.33, lng: a.lng + (b.lng - a.lng) * 0.22 };
  const mid2 = { lat: a.lat + (b.lat - a.lat) * 0.66, lng: a.lng + (b.lng - a.lng) * 0.78 };
  return [a, mid1, mid2, b];
}

export function formatBdt(amount: number): string {
  return `৳${Math.round(amount).toLocaleString("en-BD")}`;
}

export function nearestPlaceLabel(p: LatLng): string {
  let best: Place | null = null;
  let bestD = Infinity;
  for (const place of DHAKA_PLACES) {
    const d = haversineKm(p, place);
    if (d < bestD) { bestD = d; best = place; }
  }
  return best && bestD < 1.2 ? best.name : "Selected location";
}