#!/usr/bin/env node
/**
 * Release preflight — run before every store build:
 *   npm run release:check
 *
 * It reads app.json, eas.json and .env and reports anything that would make the
 * Play Store / App Store build fail or ship without a real backend.
 * Nothing is uploaded and nothing is changed; it is a checklist with exit codes.
 */
import fs from "node:fs";
import path from "node:path";

const strict = process.argv.includes("--production");
const root = process.cwd();
const problems = [];
const warnings = [];
const passes = [];

const ok = (message) => passes.push(message);
const warn = (message) => warnings.push(message);
const fail = (message) => problems.push(message);

function readJson(file) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) {
    fail(`${file} is missing`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(full, "utf8"));
  } catch (error) {
    fail(`${file} is not valid JSON (${error.message})`);
    return null;
  }
}

/** Reads a PNG's real pixel size from its header, no image library needed. */
function pngSize(file) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) return null;
  const buffer = fs.readFileSync(full);
  if (buffer.length < 24 || buffer.slice(1, 4).toString() !== "PNG") return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function readEnvFile() {
  const values = {};
  for (const name of [".env", ".env.local"]) {
    const full = path.join(root, name);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!match) continue;
      values[match[1]] = match[2].replace(/^["']|["']$/g, "").trim();
    }
  }
  return values;
}

console.log("\nUgo! release preflight\n======================");

// ---- 1. Store identity -------------------------------------------------------
const app = readJson("app.json")?.expo;
if (app) {
  app.version ? ok(`app version ${app.version}`) : fail("app.json is missing expo.version");
  app.slug ? ok(`slug "${app.slug}"`) : fail("app.json is missing expo.slug");

  const androidPackage = app.android?.package;
  if (!androidPackage) fail("app.json is missing expo.android.package (the Play Store id)");
  else if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(androidPackage)) fail(`android.package "${androidPackage}" is not a valid id`);
  else ok(`android package ${androidPackage}`);

  const versionCode = app.android?.versionCode;
  if (typeof versionCode !== "number" || versionCode < 1) fail("expo.android.versionCode must be 1 or more");
  else ok(`android.versionCode ${versionCode}`);

  if (!app.ios?.bundleIdentifier) fail("app.json is missing expo.ios.bundleIdentifier");
  else ok(`ios bundle ${app.ios.bundleIdentifier}`);
  if (!app.ios?.buildNumber) warn("expo.ios.buildNumber is not set (App Store needs it)");

  // ---- 2. Icons and splash -------------------------------------------------
  for (const key of [app.icon, app.android?.adaptiveIcon?.foregroundImage]) {
    if (!key) {
      fail("an icon is not configured in app.json");
      continue;
    }
    const size = pngSize(key);
    if (!size) fail(`${key} is missing or not a PNG`);
    else if (size.width < 1024 || size.height < 1024) fail(`${key} is ${size.width}x${size.height}; the stores need 1024x1024`);
    else ok(`${key} ${size.width}x${size.height}`);
  }
  const splash = (app.plugins ?? []).find((p) => Array.isArray(p) && p[0] === "expo-splash-screen");
  if (!splash) warn("expo-splash-screen plugin is not configured");
  else ok("splash screen configured through the expo-splash-screen plugin");
}

// ---- 3. Build profiles -------------------------------------------------------
const eas = readJson("eas.json");
if (eas) {
  const production = eas.build?.production;
  if (!production) fail("eas.json has no production build profile");
  else {
    ok("eas.json production profile present");
    if (production.android?.buildType && production.android.buildType !== "app-bundle") {
      fail("Play Store needs android.buildType \"app-bundle\" in the production profile");
    }
  }
  if (!eas.cli?.appVersionSource) warn("eas.json cli.appVersionSource is not set (add \"local\" to keep app.json authoritative)");
}

// ---- 4. Environment ----------------------------------------------------------
const env = { ...readEnvFile(), ...process.env };
const supabaseUrl = env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const anonKey = env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

if (!supabaseUrl.startsWith("https://")) {
  (strict ? fail : warn)("EXPO_PUBLIC_SUPABASE_URL is empty — the app will run the offline demo backend");
} else {
  ok(`SUPABASE_URL set (${new URL(supabaseUrl).host})`);
  if (anonKey.length < 20) (strict ? fail : warn)("EXPO_PUBLIC_SUPABASE_ANON_KEY looks empty");
  else ok("SUPABASE_ANON_KEY set");
  if (/YOUR|CHANGE|xxxx/i.test(anonKey)) fail("SUPABASE_ANON_KEY still contains a placeholder");
}
// Map, geocoding and routing keys belong to the Edge Functions, never the bundle.
if (env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || env.EXPO_PUBLIC_ORS_API_KEY) {
  fail(
    "EXPO_PUBLIC_GOOGLE_MAPS_API_KEY / EXPO_PUBLIC_ORS_API_KEY are bundled into the app. " +
      "Remove them from .env and set GOOGLE_MAPS_API_KEY / ORS_API_KEY as Supabase secrets",
  );
} else {
  ok("no map or routing key in the client bundle");
}

// ---- 5. Backend reality check -----------------------------------------------
const backendFile = path.join(root, "lib", "backend.ts");
if (fs.existsSync(backendFile)) {
  const source = fs.readFileSync(backendFile, "utf8");
  if (/export const backend = demoBackend/.test(source)) {
    warn("lib/backend.ts still points every action at the on-device demo backend " +
      "(rides, chat, posts and notifications are stored per phone, not on the server)");
  } else {
    ok("lib/backend.ts is wired to a server backend");
  }
}

// ---- Report ------------------------------------------------------------------
console.log("");
for (const message of passes) console.log(`  ok   ${message}`);
for (const message of warnings) console.log(`  warn ${message}`);
for (const message of problems) console.log(`  FAIL ${message}`);

console.log("");
console.log(`${passes.length} passed · ${warnings.length} warning(s) · ${problems.length} problem(s)`);
if (problems.length > 0) {
  console.log("\nFix the FAIL lines before building for a store. See LAUNCH.md.\n");
  process.exit(1);
}
console.log(strict ? "\nReady for a production build.\n" : "\nDev checks fine. Use --production before a store build.\n");
