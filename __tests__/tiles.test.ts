import {
  TILE_SIZE,
  MIN_ZOOM,
  MAX_ZOOM,
  clampZoom,
  latToWorldY,
  lngToWorldX,
  metersPerPixel,
  project,
  screenPoint,
  tileUrl,
  unproject,
  viewportTiles,
} from "@/lib/tiles";
import { DHAKA_CENTER } from "@/lib/dhaka";

describe("mercator projection", () => {
  it("round-trips Dhaka coordinates", () => {
    for (const zoom of [10, 15, 17, 19]) {
      const p = project(DHAKA_CENTER, zoom);
      const back = unproject(p.x, p.y, zoom);
      expect(back.lat).toBeCloseTo(DHAKA_CENTER.lat, 8);
      expect(back.lng).toBeCloseTo(DHAKA_CENTER.lng, 8);
    }
  });

  it("places the equator/prime meridian at the world centre", () => {
    expect(lngToWorldX(0, 0)).toBe(TILE_SIZE / 2);
    expect(latToWorldY(0, 0)).toBeCloseTo(TILE_SIZE / 2, 6);
  });

  it("clamps zoom to the supported range", () => {
    expect(clampZoom(1)).toBe(MIN_ZOOM);
    expect(clampZoom(30)).toBe(MAX_ZOOM);
    expect(clampZoom(15.4)).toBe(15);
  });
});

describe("meters per pixel", () => {
  it("matches the web mercator constant at zoom 0", () => {
    expect(metersPerPixel(0, 0)).toBeCloseTo(156543.03, 1);
  });

  it("halves every zoom level and shrinks away from the equator", () => {
    expect(metersPerPixel(0, 16)).toBeCloseTo(metersPerPixel(0, 15) / 2, 6);
    expect(metersPerPixel(23.8, 16)).toBeLessThan(metersPerPixel(0, 16));
  });
});

describe("tile urls", () => {
  it("defaults to the Esri street basemap", () => {
    expect(tileUrl(15, 24000, 13800)).toBe(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/15/13800/24000",
    );
  });

  it("builds OpenStreetMap urls for the fallback providers", () => {
    expect(tileUrl(15, 24000, 13800, "osm")).toBe("https://tile.openstreetmap.org/15/24000/13800.png");
    expect(tileUrl(15, 24000, 13800, "osm-de")).toBe("https://tile.openstreetmap.de/15/24000/13800.png");
  });

  it("wraps x around the world and clamps y", () => {
    expect(tileUrl(3, 8, 4, "osm")).toBe("https://tile.openstreetmap.org/3/0/4.png");
    expect(tileUrl(3, -1, 4, "osm")).toBe("https://tile.openstreetmap.org/3/7/4.png");
    expect(tileUrl(3, 2, -5, "osm")).toBe("https://tile.openstreetmap.org/3/2/0.png");
    expect(tileUrl(3, 2, 99, "osm")).toBe("https://tile.openstreetmap.org/3/2/7.png");

    expect(tileUrl(3, 8, 4)).toMatch(/\/tile\/3\/4\/0$/);
    expect(tileUrl(3, -1, 4)).toMatch(/\/tile\/3\/4\/7$/);
    expect(tileUrl(3, 2, -5)).toMatch(/\/tile\/3\/0\/2$/);
    expect(tileUrl(3, 2, 99)).toMatch(/\/tile\/3\/7\/2$/);
  });

  it("falls back to the first provider for an unknown id", () => {
    expect(tileUrl(10, 1, 2, "nope")).toBe(tileUrl(10, 1, 2));
  });
});

describe("viewport tiles", () => {
  it("returns nothing before layout", () => {
    expect(viewportTiles(DHAKA_CENTER, 15, 0, 0)).toEqual([]);
  });

  it("covers the whole viewport", () => {
    const width = 390;
    const height = 640;
    const tiles = viewportTiles(DHAKA_CENTER, 15, width, height);
    expect(tiles.length).toBeGreaterThan(0);
    for (const t of tiles) {
      expect(t.left).toBeLessThan(width);
      expect(t.top).toBeLessThan(height);
      expect(t.left + t.size).toBeGreaterThan(0);
      expect(t.top + t.size).toBeGreaterThan(0);
      expect(t.url).toContain("/ArcGIS/rest/services/World_Street_Map/MapServer/tile/15/");
    }
    const left = Math.min(...tiles.map((t) => t.left));
    const top = Math.min(...tiles.map((t) => t.top));
    expect(left).toBeLessThanOrEqual(0);
    expect(top).toBeLessThanOrEqual(0);
    expect(Math.max(...tiles.map((t) => t.left + t.size))).toBeGreaterThanOrEqual(width);
    expect(Math.max(...tiles.map((t) => t.top + t.size))).toBeGreaterThanOrEqual(height);
  });

  it("uses the requested provider", () => {
    const tiles = viewportTiles(DHAKA_CENTER, 15, 390, 640, "osm");
    expect(tiles[0].url.startsWith("https://tile.openstreetmap.org/15/")).toBe(true);
  });

  it("keeps tile keys unique", () => {
    const tiles = viewportTiles(DHAKA_CENTER, 16, 800, 600);
    expect(new Set(tiles.map((t) => t.key)).size).toBe(tiles.length);
  });
});

describe("screen points", () => {
  it("puts the centre in the middle of the view", () => {
    const q = screenPoint(DHAKA_CENTER, DHAKA_CENTER, 15, 400, 300);
    expect(q.x).toBeCloseTo(200, 6);
    expect(q.y).toBeCloseTo(150, 6);
  });

  it("moves east and south for larger lng/lat", () => {
    const east = screenPoint({ lat: DHAKA_CENTER.lat, lng: DHAKA_CENTER.lng + 0.01 }, DHAKA_CENTER, 15, 400, 300);
    const south = screenPoint({ lat: DHAKA_CENTER.lat - 0.01, lng: DHAKA_CENTER.lng }, DHAKA_CENTER, 15, 400, 300);
    expect(east.x).toBeGreaterThan(200);
    expect(east.y).toBeCloseTo(150, 6);
    expect(south.y).toBeGreaterThan(150);
    expect(south.x).toBeCloseTo(200, 6);
  });
});
