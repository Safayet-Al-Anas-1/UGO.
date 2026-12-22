#!/usr/bin/env node
/**
 * Generates the PWA icons from the app icon.
 *
 *   node scripts/make-icons.mjs
 *
 * Reads assets/ugo-icon.png (1024×1024, the single source of truth for the
 * brand mark) and writes public/icons/icon-192.png, icon-512.png and
 * apple-touch-icon.png (180×180 for iOS Home Screen).
 *
 * Uses pngjs, which is already installed as a dependency of the Expo toolchain,
 * so no new package is added to the project.
 */
import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";

const ROOT = process.cwd();
const SOURCE = path.join(ROOT, "assets", "ugo-icon.png");
const OUT_DIR = path.join(ROOT, "public", "icons");
const TARGETS = [
  { name: "icon-192.png", size: 192 },
  { name: "icon-512.png", size: 512 },
  { name: "apple-touch-icon.png", size: 180 },
  { name: "favicon-32.png", size: 32 },
];

/** Premultiplied box filter — clean downscaling without an image library. */
function areaResize(source, size) {
  const out = new PNG({ width: size, height: size });
  const stepX = source.width / size;
  const stepY = source.height / size;

  for (let y = 0; y < size; y += 1) {
    const y0 = y * stepY;
    const y1 = y0 + stepY;
    for (let x = 0; x < size; x += 1) {
      const x0 = x * stepX;
      const x1 = x0 + stepX;
      let r = 0;
      let g = 0;
      let b = 0;
      let alphaSum = 0;
      let weightSum = 0;

      for (let py = Math.floor(y0); py < Math.ceil(y1); py += 1) {
        const wy = Math.min(py + 1, y1) - Math.max(py, y0);
        if (wy <= 0) continue;
        for (let px = Math.floor(x0); px < Math.ceil(x1); px += 1) {
          const wx = Math.min(px + 1, x1) - Math.max(px, x0);
          if (wx <= 0) continue;
          const weight = wx * wy;
          const index = (source.width * py + px) << 2;
          const alpha = source.data[index + 3] / 255;
          r += source.data[index] * alpha * weight;
          g += source.data[index + 1] * alpha * weight;
          b += source.data[index + 2] * alpha * weight;
          alphaSum += alpha * weight;
          weightSum += weight;
        }
      }

      const index = (size * y + x) << 2;
      const alpha = weightSum > 0 ? alphaSum / weightSum : 0;
      out.data[index] = alpha > 0 ? Math.round(r / alphaSum) : 0;
      out.data[index + 1] = alpha > 0 ? Math.round(g / alphaSum) : 0;
      out.data[index + 2] = alpha > 0 ? Math.round(b / alphaSum) : 0;
      out.data[index + 3] = Math.round(alpha * 255);
    }
  }

  return out;
}

if (!fs.existsSync(SOURCE)) {
  console.error(`Missing ${path.relative(ROOT, SOURCE)}`);
  process.exit(1);
}

const source = PNG.sync.read(fs.readFileSync(SOURCE));
fs.mkdirSync(OUT_DIR, { recursive: true });

for (const target of TARGETS) {
  const resized = areaResize(source, target.size);
  fs.writeFileSync(path.join(OUT_DIR, target.name), PNG.sync.write(resized));
  console.log(`wrote public/icons/${target.name} (${target.size}x${target.size})`);
}
