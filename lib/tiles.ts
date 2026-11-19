import type { LatLng } from "@/lib/dhaka";

export const TILE_SIZE = 256;
export const MIN_ZOOM = 3;
export const MAX_ZOOM = 19;
const MAX_MERCATOR_LAT = 85.05112878;

export type WorldPoint = { x: number; y: number };

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom)));
}

/** Keeps fractional zoom for smooth pinch gestures (tiles are still fetched per integer level). */
export function clampZoomFloat(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function lngToWorldX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * TILE_SIZE * 2 ** zoom;
}

export function latToWorldY(lat: number, zoom: number): number {
  const clamped = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
  const s = Math.sin((clamped * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE_SIZE * 2 ** zoom;
}

export function project(p: LatLng, zoom: number): WorldPoint {
  return { x: lngToWorldX(p.lng, zoom), y: latToWorldY(p.lat, zoom) };
}

export function unproject(x: number, y: number, zoom: number): LatLng {
  const scale = TILE_SIZE * 2 ** zoom;
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

export function metersPerPixel(lat: number, zoom: number): number {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
}

export type Tile = { key: string; url: string; left: number; top: number; size: number };

export type TileProvider = {
  id: string;
  attribution: string;
  url: (zoom: number, x: number, y: number) => string;
};

function wrapTileX(x: number, zoom: number): number {
  const max = 2 ** zoom;
  return ((x % max) + max) % max;
}

function clampTileY(y: number, zoom: number): number {
  return Math.max(0, Math.min(2 ** zoom - 1, y));
}

// Keyless hosts only: Esri's CDN first, then two OpenStreetMap mirrors.
export const TILE_PROVIDERS: TileProvider[] = [
  {
    id: "esri-street",
    attribution: "Tiles © Esri — HERE, Garmin, © OpenStreetMap contributors",
    url: (zoom, x, y) =>
      `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${zoom}/${clampTileY(y, zoom)}/${wrapTileX(x, zoom)}`,
  },
  {
    id: "osm-de",
    attribution: "© OpenStreetMap contributors",
    url: (zoom, x, y) =>
      `https://tile.openstreetmap.de/${zoom}/${wrapTileX(x, zoom)}/${clampTileY(y, zoom)}.png`,
  },
  {
    id: "osm",
    attribution: "© OpenStreetMap contributors",
    url: (zoom, x, y) =>
      `https://tile.openstreetmap.org/${zoom}/${wrapTileX(x, zoom)}/${clampTileY(y, zoom)}.png`,
  },
];

export function tileUrl(zoom: number, x: number, y: number, providerId = TILE_PROVIDERS[0].id): string {
  const provider = TILE_PROVIDERS.find((p) => p.id === providerId) ?? TILE_PROVIDERS[0];
  return provider.url(zoom, x, y);
}

export function viewportTiles(
  center: LatLng,
  zoom: number,
  width: number,
  height: number,
  providerId = TILE_PROVIDERS[0].id,
): Tile[] {
  if (width <= 0 || height <= 0) return [];
  const smooth = clampZoomFloat(zoom);
  const z = Math.floor(smooth);
  const scale = 2 ** (smooth - z);
  const tileSize = TILE_SIZE * scale;
  const c = project(center, smooth);
  const left = c.x - width / 2;
  const top = c.y - height / 2;
  const maxIndex = 2 ** z;
  const minX = Math.floor(left / tileSize);
  const maxX = Math.floor((left + width) / tileSize);
  const minY = Math.max(0, Math.floor(top / tileSize));
  const maxY = Math.min(maxIndex - 1, Math.floor((top + height) / tileSize));
  const tiles: Tile[] = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      tiles.push({
        key: `${z}/${x}/${y}`,
        url: tileUrl(z, x, y, providerId),
        left: Math.round(x * tileSize - left),
        top: Math.round(y * tileSize - top),
        size: Math.ceil(tileSize) + 1,
      });
    }
  }
  return tiles;
}

export function screenPoint(p: LatLng, center: LatLng, zoom: number, width: number, height: number): WorldPoint {
  const z = clampZoomFloat(zoom);
  const c = project(center, z);
  const q = project(p, z);
  return { x: q.x - c.x + width / 2, y: q.y - c.y + height / 2 };
}
