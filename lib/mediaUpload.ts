import * as ImageManipulator from "expo-image-manipulator";
import { APP_CONFIG } from "@/config/app.config";
import { isDemoMode, supabase } from "./supabase";
import type { MediaKind } from "./types";

/** Photo target: longest side max 1600 px, JPEG quality 0.8. */
export const PHOTO_MAX_DIMENSION = 1600;
export const PHOTO_QUALITY = 0.8;

const VIDEO_EXTENSIONS = ["mp4", "mov", "m4v", "webm", "3gp", "mkv", "avi"];
const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "heic", "heif", "gif", "bmp"];

export function extensionOf(uri: string): string {
  const clean = uri.split("?")[0].split("#")[0];
  const match = /\.([a-z0-9]+)$/i.exec(clean);
  return (match?.[1] ?? "").toLowerCase();
}

export function isVideoExtension(uri: string): boolean {
  return VIDEO_EXTENSIONS.includes(extensionOf(uri));
}

export function isImageExtension(uri: string): boolean {
  return IMAGE_EXTENSIONS.includes(extensionOf(uri));
}

/**
 * True when a stored story/post must be played as a video. The explicit kind
 * wins, but a video file extension also counts so media saved before the type
 * was recorded is never shown through an Image component.
 */
export function isVideoSource(path?: string | null, kind?: string | null): boolean {
  if (kind === "video") return true;
  return !!path && isVideoExtension(path);
}

type AssetLike = {
  uri: string;
  type?: string | null;
  mimeType?: string | null;
  fileName?: string | null;
};

/**
 * Decide image vs video from the asset itself, never from the picker mode:
 * expo-image-picker reports `type`, `mimeType` and `fileName`; the extension is
 * the last fallback. A gallery pick can be a video even in a photo flow.
 */
export function mediaKindOf(asset: AssetLike): MediaKind {
  const type = (asset.type ?? "").toLowerCase();
  if (type === "video" || type === "pairedvideo") return "video";
  if (type === "image" || type === "livephoto") return "image";

  const mime = (asset.mimeType ?? "").toLowerCase();
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("image/")) return "image";

  const name = asset.fileName ?? asset.uri;
  if (isVideoExtension(name)) return "video";
  if (isImageExtension(name)) return "image";

  return "image";
}

export function videoContentType(uri: string): string {
  switch (extensionOf(uri)) {
    case "mov":
      return "video/quicktime";
    case "m4v":
      return "video/x-m4v";
    case "webm":
      return "video/webm";
    case "3gp":
      return "video/3gpp";
    default:
      return "video/mp4";
  }
}

export function imageContentType(uri: string): string {
  switch (extensionOf(uri)) {
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "heic":
    case "heif":
      return "image/heic";
    default:
      return "image/jpeg";
  }
}

/**
 * Shrink a photo before upload: the longest side goes to max 1600 px and the
 * JPEG is written at quality 0.8. Smaller photos only get re-encoded.
 */
export async function compressPhoto(uri: string): Promise<string> {
  const configured = APP_CONFIG.imageMaxDimension > 0 ? APP_CONFIG.imageMaxDimension : PHOTO_MAX_DIMENSION;
  const cap = Math.min(PHOTO_MAX_DIMENSION, configured);

  const probe = await ImageManipulator.manipulateAsync(uri, [], {});
  const width = probe.width ?? 0;
  const height = probe.height ?? 0;
  const longest = Math.max(width, height);
  const actions: ImageManipulator.Action[] =
    longest > cap
      ? [{ resize: width >= height ? { width: cap } : { height: cap } }]
      : [];

  const result = await ImageManipulator.manipulateAsync(uri, actions, {
    compress: PHOTO_QUALITY,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return result.uri;
}

export type UploadOptions = {
  /** Public buckets return a URL; private buckets return a signed URL. */
  bucket: "avatars" | "posts" | "moments" | "id-cards";
  folder: string;
  kind: MediaKind;
  /** Already-compressed image uri, or the original video uri. */
  uri: string;
  isPublic?: boolean;
  /** How long the signed URL of a private bucket stays valid. Default 7 days. */
  signedSeconds?: number;
};

/** A clear error before any network call when the session is gone. */
async function requireSession(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Not signed in. Sign in again, then retry.");
}

/**
 * Uploads one file with the content type that matches the bytes.
 * Demo mode has no storage server, so the local uri is kept as-is.
 */
export async function uploadMedia({
  bucket,
  folder,
  kind,
  uri,
  isPublic = true,
  signedSeconds = 7 * 24 * 60 * 60,
}: UploadOptions): Promise<string> {
  if (isDemoMode) return uri;

  await requireSession();

  const response = await fetch(uri);
  const blob = await response.blob();
  const ext = extensionOf(uri) || (kind === "video" ? "mp4" : "jpg");
  const contentType = kind === "video" ? videoContentType(uri) : imageContentType(uri);
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType, upsert: false });
  if (error) throw error;

  if (!isPublic) {
    const signed = await supabase.storage.from(bucket).createSignedUrl(path, signedSeconds);
    if (signed.error) throw signed.error;
    return signed.data.signedUrl;
  }
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}
