/**
 * Release metadata: reading it, comparing versions, opening the APK.
 *
 * The published copy lives at `downloads/release.json` in Supabase Storage and
 * is written by `node scripts/release.mjs <apk>` after every build. The bundled
 * copy in config/release.ts is the offline fallback.
 */
import { useEffect, useState } from "react";
import { Linking, Platform } from "react-native";
import Constants from "expo-constants";
import {
  ANDROID_VERSION_CODE,
  APP_VERSION,
  BUNDLED_RELEASE,
  RELEASE_METADATA_URL,
  type ReleaseInfo,
} from "@/config/release";

export type { ReleaseInfo };

function parseVersion(value: string): number[] {
  return value
    .split(/[.+-]/)
    .map((part) => Number.parseInt(part, 10))
    .filter((part) => Number.isFinite(part));
}

/** 1 when a > b, -1 when a < b, 0 when equal. Tolerates "1.2" vs "1.2.0". */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const x = left[i] ?? 0;
    const y = right[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/** True when `latest` is a newer install than `installed` (version, then versionCode). */
export function isNewerRelease(
  latest: { version: string; versionCode?: number },
  installed: { version: string; versionCode?: number },
): boolean {
  const byName = compareVersions(latest.version || "0", installed.version || "0");
  if (byName !== 0) return byName > 0;
  const latestCode = latest.versionCode ?? 0;
  const installedCode = installed.versionCode ?? 0;
  return latestCode > installedCode;
}

/** The version/code actually installed on this device or in this bundle. */
export function installedAppInfo(): { version: string; versionCode: number } {
  const config = Constants.expoConfig;
  return {
    version: config?.version ?? APP_VERSION,
    versionCode: config?.android?.versionCode ?? ANDROID_VERSION_CODE,
  };
}

function pickString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function pickNumber(value: unknown): number {
  const parsed = typeof value === "string" ? Number.parseFloat(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Turns untrusted JSON from the network into a ReleaseInfo, refusing anything
 * that is not an HTTPS download link. Keys that are missing keep the bundled
 * value, so a partial release.json is still useful.
 */
export function normalizeRelease(raw: unknown): ReleaseInfo | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const version = pickString(record.version);
  const remoteUrl = pickString(record.downloadUrl);
  const downloadUrl = /^https:\/\//i.test(remoteUrl) ? remoteUrl : "";

  if (!version && !downloadUrl) return null;

  return {
    version: version || BUNDLED_RELEASE.version,
    versionCode: pickNumber(record.versionCode) || BUNDLED_RELEASE.versionCode,
    platform: "android",
    downloadUrl: downloadUrl || BUNDLED_RELEASE.downloadUrl,
    fileSize: pickNumber(record.fileSize),
    releaseDate: pickString(record.releaseDate),
    sha256: pickString(record.sha256).toLowerCase(),
    notes: pickString(record.notes) || undefined,
  };
}

/**
 * Fetches release.json. Never throws: null means "use the bundled copy".
 * One request per minute is shared by every caller (the download page and the
 * update notice can both ask at the same moment).
 */
const CACHE_TTL_MS = 60_000;
let cachedRelease: { at: number; release: ReleaseInfo | null } | null = null;
let inFlightRelease: Promise<ReleaseInfo | null> | null = null;

export function fetchLatestRelease(timeoutMs = 6000): Promise<ReleaseInfo | null> {
  if (!RELEASE_METADATA_URL) return Promise.resolve(null);
  if (cachedRelease && Date.now() - cachedRelease.at < CACHE_TTL_MS) {
    return Promise.resolve(cachedRelease.release);
  }
  if (inFlightRelease) return inFlightRelease;
  inFlightRelease = requestRelease(timeoutMs).then((release) => {
    cachedRelease = { at: Date.now(), release };
    inFlightRelease = null;
    return release;
  });
  return inFlightRelease;
}

async function requestRelease(timeoutMs: number): Promise<ReleaseInfo | null> {
  const controller = typeof AbortController === "undefined" ? null : new AbortController();
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const init = {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: controller?.signal,
    } as unknown as Parameters<typeof fetch>[1];
    const response = await fetch(RELEASE_METADATA_URL, init);
    if (!response.ok) return null;
    return normalizeRelease(await response.json());
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Bundled metadata immediately, remote metadata as soon as it arrives. */
export function useLatestRelease(): { release: ReleaseInfo; checking: boolean } {
  const [release, setRelease] = useState<ReleaseInfo>(BUNDLED_RELEASE);
  const [checking, setChecking] = useState(Boolean(RELEASE_METADATA_URL));

  useEffect(() => {
    if (!RELEASE_METADATA_URL) return;
    let alive = true;
    void fetchLatestRelease().then((next) => {
      if (!alive) return;
      if (next) setRelease(next);
      setChecking(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  return { release, checking };
}

/** "48.2 MB" — 0/unset renders as an em dash. */
export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "—";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** First 12 hex characters, enough to eyeball against the full checksum. */
export function shortSha(sha: string): string {
  if (!sha) return "";
  return sha.length > 20 ? `${sha.slice(0, 12)}…${sha.slice(-6)}` : sha;
}

/** ISO date → "20 Jan 2026". Falls back to the raw string. */
export function formatReleaseDate(value: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** Opens a URL in the browser (web) or the system browser/app store (native). */
export async function openExternal(url: string): Promise<boolean> {
  if (!url) return false;
  if (Platform.OS === "web") {
    if (typeof window === "undefined" || typeof window.location?.assign !== "function") return false;
    window.location.assign(url);
    return true;
  }
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

