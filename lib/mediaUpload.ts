import * as ImageManipulator from "expo-image-manipulator";
import { APP_CONFIG } from "@/config/app.config";
import { isDemoMode, supabase } from "./supabase";
import type { MediaKind } from "./types";

/** Photo target: max 1080 px wide, JPEG quality 0.7. */
export const PHOTO_MAX_WIDTH = 1080;
export const PHOTO_QUALITY = 0.7;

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

/** Resize to max 1080 px wide and re-encode at quality 0.7 before upload. */
export async function compressPhoto(uri: string): Promise<string> {
  const width = APP_CONFIG.imageMaxDimension > 0 ? Math.min(PHOTO_MAX_WIDTH, APP_CONFIG.imageMaxDimension) : PHOTO_MAX_WIDTH;
  const result = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width } }],
    { compress: PHOTO_QUALITY, format: ImageManipulator.SaveFormat.JPEG },
  );
  return result.uri;
}

export type UploadOptions = {
  /** Public buckets return a URL; private buckets return the storage path. */
  bucket: "avatars" | "posts" | "moments" | "id-cards";
  folder: string;
  kind: MediaKind;
  /** Already-compressed image uri, or the original video uri. */
  uri: string;
  isPublic?: boolean;
};

/**
 * Uploads one file with the content type that matches the bytes.
 * Demo mode has no storage server, so the local uri is kept as-is.
 */
export async function uploadMedia({ bucket, folder, kind, uri, isPublic = true }: UploadOptions): Promise<string> {
  if (isDemoMode) return uri;

  const response = await fetch(uri);
  const blob = await response.blob();
  const ext = extensionOf(uri) || (kind === "video" ? "mp4" : "jpg");
  const contentType = kind === "video" ? videoContentType(uri) : imageContentType(uri);
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType, upsert: false });
  if (error) throw error;

  if (!isPublic) return path;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}
