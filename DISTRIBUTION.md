# ULAB GO! — distribution runbook

One public page, `/download`, gives every visitor the right installation path:
Android gets the APK, iPhone/iPad get the Safari "Add to Home Screen" flow,
desktop gets both. The same release metadata powers the non-blocking in-app
update notice.

| What | Where |
| --- | --- |
| Release metadata + every public URL | `config/release.ts` (single source of truth) |
| Download page | `app/download.tsx` |
| Device detection | `lib/device.ts` |
| Version compare, fetch, open APK | `lib/release.ts` |
| Update notice | `components/UpdateNotice.tsx` |
| Metadata generator (size + SHA-256) | `scripts/release.mjs` |
| Public bucket + policies | `supabase/downloads.sql` |
| PWA manifest / service worker / icons | `public/manifest.webmanifest`, `public/sw.js`, `public/icons/` |
| Splash colours + timeline | `config/branding.ts` |
| Splash implementations | `components/SplashScreen.tsx` (native), `public/index.html` + `app/+html.tsx` (web) |

---

## 1. One-time setup

```bash
# 1. Expo account + EAS
npx eas-cli@latest login
npx eas-cli@latest init          # links the project, writes extra.eas.projectId

# 2. Build profile check (already configured: preview → APK, production → AAB)
cat eas.json
```

`app.json` already has `android.package = "bd.edu.ulab.ugo"`, `ios.bundleIdentifier =
"bd.edu.ulab.ugo"`, `version = "1.0.0"` and `android.versionCode = 1`. Never change
the package id after the first Play upload — it is the app's permanent identity.

### Environment variables

Only two values are needed, and both are public (they are compiled into the bundle
and the APK):

```
EXPO_PUBLIC_SUPABASE_URL
EXPO_PUBLIC_SUPABASE_ANON_KEY
```

Optional: `EXPO_PUBLIC_APK_DOWNLOAD_URL`, `EXPO_PUBLIC_RELEASE_METADATA_URL`,
`EXPO_PUBLIC_IOS_TESTFLIGHT_URL`, `EXPO_PUBLIC_IOS_APP_STORE_URL`.

**Local / web export** — `.env` in the project root (never committed).

**EAS cloud builds** — `.env` is not uploaded. Create the values in EAS, one per
environment (`development`, `preview`, `production`), because `eas.json` names the
environment per profile:

```bash
npx eas-cli@latest env:create --environment preview \
  --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co --visibility plaintext
npx eas-cli@latest env:create --environment preview \
  --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <anon key> --visibility plaintext
```

The anon key is safe in the client only because every table has Row Level Security.
A `service_role` key, SMTP password, Google/OpenRouteService key or Resend key must
never be given an `EXPO_PUBLIC_` name.

---

## 2. Build the APK

```bash
npx eas-cli@latest build --profile preview --platform android
```

`preview` is internal distribution with `android.buildType = "apk"`. When the build
finishes, open the URL it prints and download the `.apk`.

For the Play Store use `--profile production` (AAB, auto-incrementing versionCode),
then `npx eas-cli@latest submit --platform android`.

---

## 3. Generate the release metadata

```bash
npm run release:metadata -- path/to/ulab-go.apk
```

It reads `version` + `versionCode` from `app.json`, hashes the file, writes
`release.json`, and prints the next steps:

```json
{
  "version": "1.0.0",
  "versionCode": 1,
  "platform": "android",
  "downloadUrl": "https://<ref>.supabase.co/storage/v1/object/public/downloads/ulab-go-latest.apk",
  "fileSize": 48234112,
  "releaseDate": "2026-12-04",
  "sha256": "…64 hex characters…"
}
```

---

## 4. Supabase `downloads` bucket

1. Run `supabase/downloads.sql` once in the SQL editor (after `supabase/storage.sql`).
   It creates a **public-read** bucket named `downloads` with **no** insert, update or
   delete policy, so nobody with an anon key — i.e. every student, and anyone who reads
   the web bundle — can replace the APK. Every other bucket keeps its own policies;
   `id-cards` stays private.
2. **File size:** Supabase's *Global file size limit* (Storage → Settings) is **50 MB**
   on the Free plan and the bucket limit can never exceed it.
   * APK ≤ 50 MB → upload directly in Dashboard → Storage → `downloads`, or
     `supabase storage cp` while logged in as the owner.
   * APK > 50 MB → raise the global limit (paid plan) **or** host the APK on a CDN and
     set `EXPO_PUBLIC_APK_DOWNLOAD_URL` to that URL. `scripts/release.mjs` prints the
     same warning with the exact size. Uploads above 6 MB are best done through the
     dashboard or a resumable (TUS) upload; the standard SDK upload is the wrong tool
     for files that size.
3. Upload two objects:
   * the APK, renamed to **`ulab-go-latest.apk`**
     (content type `application/vnd.android.package-archive`)
   * **`release.json`** (content type `application/json`)
4. Verify the public URL in a private browser window:
   `https://<ref>.supabase.co/storage/v1/object/public/downloads/release.json`

The app reads that object at runtime, so the version, size, date and checksum on the
download page and in the update prompt change **without shipping a new app**.

---

## 5. Release checklist (every Android version)

1. Bump `app.json`: `expo.version` (`1.0.0` → `1.0.1`) **and** `expo.android.versionCode`
   (`1` → `2`). Never reuse a versionCode; Play rejects it.
2. `npx eas-cli@latest build --profile preview --platform android`.
3. `npm run release:metadata -- path/to/new.apk`.
4. Upload the APK as `ulab-go-latest.apk` (overwrite) and the new `release.json`.
5. Open `/download` and confirm the new version, size, date and SHA-256.
6. On a device running the previous APK, confirm the update notice appears once and
   that **Later** hides it for the session.

Because `config/release.ts` derives the bundled fallback version from `app.json`, the
bundled metadata can never disagree with the binary it ships in.

---

## 6. Over-the-air updates

OTA is **not enabled**. `expo-updates` is not installed and no `runtimeVersion` or
channel is configured, because:

* OTA can only ship JavaScript — any new native module or permission change still
  needs a new APK, and a mismatched runtime breaks the update;
* the paid/preview APK is the thing students install and trust, and the download page
  advertises its version and checksum — silently changing the JS inside it would make
  that checksum a lie;
* a rollback story (republish, pinned runtime, channel per build) does not exist yet.

If OTA is added later: enable `expo-updates`, set a fixed `runtimeVersion` per native
binary, publish only compatible JS, keep a channel per profile, and still upload every
new APK through this page. OTA must never replace the APK distribution path.

---

## 7. iPhone / PWA

The web build is installable: `manifest.webmanifest` (standalone, `#0B1220`
background), 192/512/180 icons, `apple-mobile-web-app-*` tags, and a service worker
that caches **only** `/_expo/static/`, `/assets/` and `/icons/`. Navigations, Supabase
requests and private Storage objects are never cached, so auth redirects and ID-card
images keep going straight to the network.

Install steps shown to iPhone visitors: Safari → Share → **Add to Home Screen** → Add.
There is no APK path for iOS and the page says so; a store/TestFlight button appears
only when `EXPO_PUBLIC_IOS_APP_STORE_URL` / `EXPO_PUBLIC_IOS_TESTFLIGHT_URL` is set.

**Native-only in the PWA:** on-device video compression (`react-native-compressor`),
saving media straight to the photo library, and native camera/location permission
prompts. On web these fall back to the browser's own pickers, geolocation and download
prompts, or are skipped — the code already guards every one of them
(`lib/chatVideo.ts`, `lib/saveMedia.ts`, `lib/mediaPermissions.ts`).

---

## 8. Splash screen

* Background: `SPLASH.background` in `config/branding.ts` (**#0B1220**). Change it and
  also update `expo.plugins[expo-splash-screen].backgroundColor` and
  `expo.web.backgroundColor` in `app.json` to the same hex, or a colour seam appears
  between the native splash and the animated one.
* `SPLASH.ulabColor` (#F5B921) and `SPLASH.goColor` (#3BA5DB) are the wordmark colours.
* `SPLASH.timing` holds the four durations: 600 ms fade-in, 700 ms slide, 200 ms hold,
  500 ms fade-out (2000 ms total). The CSS loader in `public/index.html` mirrors them;
  update both if you change the math.
* Reduced motion (`prefers-reduced-motion` / OS setting) shows the finished wordmark for
  800 ms and fades.
* The animation runs once per cold start — `components/SplashGate.tsx` is mounted by the
  root layout and is never re-created on navigation.

---

## 9. Verify

```bash
npx tsc --noEmit
npx expo export --platform web   # writes dist/ with index.html, manifest, sw.js, icons/
npm run web                      # then open http://localhost:8081/download
```
