/**
 * Distribution configuration — the single source of truth for the download page
 * and the in-app update checker.
 *
 * Nothing else in the app may contain a literal APK URL. Change the bucket, the
 * object name or the metadata location here and every screen follows.
 *
 * Values are resolved at build time:
 *   EXPO_PUBLIC_SUPABASE_URL              https://<ref>.supabase.co  (already required)
 *   EXPO_PUBLIC_APK_DOWNLOAD_URL          optional override of the APK URL
 *   EXPO_PUBLIC_RELEASE_METADATA_URL      optional override of the release.json URL
 *   EXPO_PUBLIC_IOS_TESTFLIGHT_URL        optional TestFlight public link
 *   EXPO_PUBLIC_IOS_APP_STORE_URL         optional App Store link
 *
 * EXPO_PUBLIC_* values are compiled into the JavaScript bundle and are public by
 * definition. They must never hold a service_role key, an SMTP password or any
 * other secret — only URLs that anonymous students may read.
 */
import appJson from "../app.json";

const expo = appJson.expo;

/** Version installed in this build (app.json → expo.version). */
export const APP_VERSION: string = expo.version;
/** Android versionCode of this build (app.json → expo.android.versionCode). */
export const ANDROID_VERSION_CODE: number = expo.android.versionCode;

/** Public Supabase Storage bucket that holds the APK and release.json. */
export const DOWNLOADS_BUCKET = "downloads";
/** Object name of the published APK inside that bucket. */
export const APK_OBJECT_NAME = "ulab-go-latest.apk";
/** Object name of the machine-readable release metadata. */
export const RELEASE_METADATA_NAME = "release.json";

const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
const STORAGE_BASE = SUPABASE_URL
  ? `${SUPABASE_URL}/storage/v1/object/public/${DOWNLOADS_BUCKET}`
  : "";

/**
 * Public URL of the APK. Derived from the Supabase project URL so it cannot drift
 * from the app's own backend; EXPO_PUBLIC_APK_DOWNLOAD_URL wins when a custom
 * domain or a CDN is used instead.
 */
export const APK_DOWNLOAD_URL: string =
  (process.env.EXPO_PUBLIC_APK_DOWNLOAD_URL ?? "").trim() ||
  (STORAGE_BASE ? `${STORAGE_BASE}/${APK_OBJECT_NAME}` : "");

/**
 * Public URL of release.json, read at runtime by the update checker and the
 * download page. Update this file after every build — no app release needed.
 */
export const RELEASE_METADATA_URL: string =
  (process.env.EXPO_PUBLIC_RELEASE_METADATA_URL ?? "").trim() ||
  (STORAGE_BASE ? `${STORAGE_BASE}/${RELEASE_METADATA_NAME}` : "");

/** Optional native iOS channels. Empty means "not available yet". */
export const IOS_TESTFLIGHT_URL: string = (process.env.EXPO_PUBLIC_IOS_TESTFLIGHT_URL ?? "").trim();
export const IOS_APP_STORE_URL: string = (process.env.EXPO_PUBLIC_IOS_APP_STORE_URL ?? "").trim();

/** The one public entry point for installation. */
export const DOWNLOAD_PAGE_PATH = "/download" as const;

/** Metadata shape stored in `downloads/release.json` and bundled as a fallback. */
export interface ReleaseInfo {
  version: string;
  versionCode: number;
  platform: "android";
  downloadUrl: string;
  /** Bytes. 0 means "not published yet". */
  fileSize: number;
  /** ISO-8601 date, e.g. 2026-01-20. */
  releaseDate: string;
  /** Lowercase hex SHA-256 of the APK. */
  sha256: string;
  /** Optional short release note shown on the download page. */
  notes?: string;
}

/**
 * Bundled fallback. Used when release.json cannot be reached (offline, blocked
 * network) so the download page still offers the correct link and version.
 */
export const BUNDLED_RELEASE: ReleaseInfo = {
  version: APP_VERSION,
  versionCode: ANDROID_VERSION_CODE,
  platform: "android",
  downloadUrl: APK_DOWNLOAD_URL,
  fileSize: 0,
  releaseDate: "",
  sha256: "",
};
