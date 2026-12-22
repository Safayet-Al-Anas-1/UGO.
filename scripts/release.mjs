#!/usr/bin/env node
/**
 * Release helper — turns a built APK into the metadata ULAB GO! reads.
 *
 *   node scripts/release.mjs path/to/ulab-go.apk
 *
 * It never uploads anything and never touches credentials. It:
 *   1. reads the version + versionCode from app.json (the single source of truth),
 *   2. hashes the APK (SHA-256) and measures its size,
 *   3. writes release.json in the project root,
 *   4. prints the exact upload steps and a size warning when relevant.
 *
 * Upload BOTH files to the public `downloads` bucket:
 *   ulab-go-latest.apk   (the build, renamed)
 *   release.json         (this output)
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const apkPath = process.argv[2];

if (!apkPath) {
  console.error("Usage: node scripts/release.mjs path/to/app.apk");
  process.exit(1);
}

const absoluteApk = path.resolve(ROOT, apkPath);
if (!fs.existsSync(absoluteApk)) {
  console.error(`APK not found: ${absoluteApk}`);
  process.exit(1);
}

const app = JSON.parse(fs.readFileSync(path.join(ROOT, "app.json"), "utf8")).expo;
const stats = fs.statSync(absoluteApk);
if (stats.size < 1024 * 1024) {
  console.error(`That file is only ${stats.size} bytes — is it really the APK?`);
  process.exit(1);
}

const sha256 = await new Promise((resolve, reject) => {
  const hash = crypto.createHash("sha256");
  fs.createReadStream(absoluteApk)
    .on("data", (chunk) => hash.update(chunk))
    .on("end", () => resolve(hash.digest("hex")))
    .on("error", reject);
});

const release = {
  version: app.version,
  versionCode: app.android?.versionCode ?? 1,
  platform: "android",
  downloadUrl: "", // filled below from EXPO_PUBLIC_SUPABASE_URL / the public URL
  fileSize: stats.size,
  releaseDate: new Date().toISOString().slice(0, 10),
  sha256,
};

const envFile = path.join(ROOT, ".env");
const env = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "";
const urlMatch = /^EXPO_PUBLIC_SUPABASE_URL\s*=\s*(\S+)/m.exec(env);
const supabaseUrl = (urlMatch?.[1] ?? "").replace(/\/+$/, "");
const bucket = "downloads";
const objectName = "ulab-go-latest.apk";
release.downloadUrl = supabaseUrl
  ? `${supabaseUrl}/storage/v1/object/public/${bucket}/${objectName}`
  : "https://<project-ref>.supabase.co/storage/v1/object/public/downloads/ulab-go-latest.apk";

const outFile = path.join(ROOT, "release.json");
fs.writeFileSync(outFile, `${JSON.stringify(release, null, 2)}\n`);

const mb = (stats.size / (1024 * 1024)).toFixed(2);

console.log(`
ULAB GO! release ${release.version} (versionCode ${release.versionCode})
  APK      ${path.relative(ROOT, absoluteApk)}
  Size     ${mb} MB
  SHA-256  ${release.sha256}
  Written  release.json
`);

if (stats.size > 50 * 1024 * 1024) {
  console.log(`WARNING: the APK is ${mb} MB. Supabase's Free plan caps a file at 50 MB
(Storage → Settings → Global file size limit). Raise the limit on a paid plan or
host the APK on a CDN and set EXPO_PUBLIC_APK_DOWNLOAD_URL instead.
`);
}

console.log(`Next:
  1. Supabase dashboard → Storage → downloads → upload:
       ${path.basename(absoluteApk)}  → rename to  ${objectName}
       release.json
     (CLI alternative: supabase storage cp, run while logged in as the owner.)

  2. Check the bucket is public and the file URL matches:
       ${release.downloadUrl}

  3. Bump app.json expo.version + expo.android.versionCode BEFORE the next build.
`);
