import { File } from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { getThumbnailAsync } from "expo-video-thumbnails";
import * as tus from "tus-js-client";
import { isDemoMode, supabase, supabaseUrl } from "./supabase";
import { extensionOf, videoContentType } from "./mediaUpload";

/** A chat video is capped so it uploads and starts fast on a phone connection. */
export const CHAT_VIDEO_MAX_SECONDS = 60;
export const CHAT_VIDEO_MAX_BYTES = 25 * 1024 * 1024;
export const CHAT_VIDEO_BUCKET = "chat";
/** Chat media is private; chats store a signed URL valid for one year. */
const CHAT_MEDIA_URL_TTL = 60 * 60 * 24 * 365;

/** 720p at about 1.5 Mbps: roughly 11 MB a minute, so most clips stay small. */
const TARGET_MAX_EDGE = 720;
const TARGET_BITRATE = 1_500_000;
/** Above this size the upload switches to a resumable (TUS) upload. */
const RESUMABLE_THRESHOLD = 6 * 1024 * 1024;
const RESUMABLE_CHUNK = 6 * 1024 * 1024;

/** The bubble is 220x160, so a 640 px still is plenty and lands near 20 KB. */
const THUMB_WIDTH = 640;
const THUMB_QUALITY = 0.45;

export type ChatVideoAsset = {
  uri: string;
  name: string;
  size: number;
  durationSec: number | null;
};

export type ChatVideoPick =
  | { ok: true; asset: ChatVideoAsset }
  | { ok: false; reason: "cancelled" | "tooLarge" | "tooLong" };

export type PreparedChatVideo = {
  uri: string;
  size: number;
  /** false when the app could not compress (Expo Go, web, or a native error). */
  compressionSkipped: boolean;
};

/** Dev-only timing lines so upload and playback costs are visible in Metro. */
export function perfLog(label: string, ms: number, extra?: string): void {
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    console.log(`[chat-video] ${label} ${Math.round(ms)}ms${extra ? ` ${extra}` : ""}`);
  }
}

export async function fileSize(uri: string, fallback = 0): Promise<number> {
  try {
    const size = new File(uri).size;
    if (typeof size === "number" && size > 0) return size;
  } catch {
    // Fall through to the blob probe.
  }
  try {
    const response = await fetch(uri);
    const blob = await response.blob();
    return blob.size || fallback;
  } catch {
    return fallback;
  }
}

type VideoCompressor = {
  compress: (
    uri: string,
    options?: Record<string, unknown>,
    onProgress?: (progress: number) => void,
  ) => Promise<string>;
};

let compressorLoader: Promise<VideoCompressor | null> | null = null;

/**
 * react-native-compressor is a native module, so it only exists in a development
 * or production build — never in Expo Go. Loading it lazily keeps Expo Go alive.
 */
export function loadVideoCompressor(): Promise<VideoCompressor | null> {
  if (!compressorLoader) {
    compressorLoader = (async () => {
      try {
        const mod = (await import("react-native-compressor")) as unknown as { Video?: VideoCompressor };
        return mod?.Video && typeof mod.Video.compress === "function" ? mod.Video : null;
      } catch {
        return null;
      }
    })();
  }
  return compressorLoader;
}

/**
 * Picks one video with the 60 s / 25 MB limits applied by the picker itself.
 * Size and duration are checked again because `videoMaxDuration` is only
 * enforced by the camera on some Android devices.
 */
export async function pickChatVideo(): Promise<ChatVideoPick> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["videos"],
    videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
    videoMaxDuration: CHAT_VIDEO_MAX_SECONDS,
  });
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return { ok: false, reason: "cancelled" };

  const size = asset.fileSize && asset.fileSize > 0 ? asset.fileSize : await fileSize(asset.uri);
  const durationSec = asset.duration && asset.duration > 0 ? Math.round(asset.duration / 1000) : null;

  if (durationSec !== null && durationSec > CHAT_VIDEO_MAX_SECONDS) return { ok: false, reason: "tooLong" };
  if (size > CHAT_VIDEO_MAX_BYTES) return { ok: false, reason: "tooLarge" };

  return {
    ok: true,
    asset: { uri: asset.uri, name: asset.fileName ?? `video-${Date.now()}.mp4`, size, durationSec },
  };
}

/** Shrinks a clip to 720p / ~1.5 Mbps. Skipped (with a flag) when unavailable. */
export async function prepareChatVideo(uri: string, originalSize: number): Promise<PreparedChatVideo> {
  const compressor = await loadVideoCompressor();
  if (!compressor) {
    return { uri, size: await fileSize(uri, originalSize), compressionSkipped: true };
  }
  try {
    const compressed = await compressor.compress(uri, {
      compressionMethod: "manual",
      maxSize: TARGET_MAX_EDGE,
      bitrate: TARGET_BITRATE,
      // Never strip the audio track: chat videos keep their sound.
      stripAudio: false,
      minimumFileSizeForCompress: 1,
    });
    return { uri: compressed, size: await fileSize(compressed, originalSize), compressionSkipped: false };
  } catch {
    return { uri, size: await fileSize(uri, originalSize), compressionSkipped: true };
  }
}

/** One JPEG frame from the clip, downscaled so it costs ~20 KB on the wire. */
export async function makeChatVideoThumbnail(uri: string): Promise<string | null> {
  try {
    const shot = await getThumbnailAsync(uri, { time: 500, quality: 0.6 });
    const small = await ImageManipulator.manipulateAsync(
      shot.uri,
      [{ resize: { width: THUMB_WIDTH } }],
      { compress: THUMB_QUALITY, format: ImageManipulator.SaveFormat.JPEG },
    );
    return small.uri;
  } catch {
    return null;
  }
}

function objectPath(userId: string, conversationId: string, suffix: string): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${userId}/${conversationId}/${Date.now()}-${random}${suffix}`;
}

/** Signed URL for a private chat object. */
async function signedMediaUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(CHAT_VIDEO_BUCKET)
    .createSignedUrl(path, CHAT_MEDIA_URL_TTL);
  if (error) throw error;
  return data.signedUrl;
}

/** Stop before the network call when the session is gone. */
async function requireSession(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Not signed in");
}

async function uploadToSignedUrl(path: string, body: Blob, contentType: string): Promise<string> {
  await requireSession();
  const signed = await supabase.storage.from(CHAT_VIDEO_BUCKET).createSignedUploadUrl(path);
  if (signed.error) throw signed.error;
  const { error } = await supabase.storage.from(CHAT_VIDEO_BUCKET).uploadToSignedUrl(path, signed.data.token, body, {
    contentType,
    cacheControl: "3600",
  });
  if (error) throw error;
  return signedMediaUrl(path);
}

/**
 * Resumable upload for clips over 6 MB: a dropped connection continues where it
 * stopped instead of starting the whole file again. Returns null when it cannot
 * run (no session, no project URL) so the caller can fall back.
 */
async function uploadResumable(args: {
  path: string;
  uri: string;
  size: number;
  contentType: string;
  name: string;
  onProgress?: (fraction: number) => void;
}): Promise<string | null> {
  if (!supabaseUrl) return null;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;

  await new Promise<void>((resolve, reject) => {
    // tus-js-client reads a React Native file object through XHR.
    const source = { uri: args.uri, type: args.contentType, name: args.name, size: args.size };
    const upload = new tus.Upload(source as unknown as Blob, {
      endpoint: `${supabaseUrl}/storage/v1/upload/resumable`,
      headers: { authorization: `Bearer ${token}`, "x-upsert": "false" },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: RESUMABLE_CHUNK,
      metadata: {
        bucketName: CHAT_VIDEO_BUCKET,
        objectName: args.path,
        contentType: args.contentType,
        cacheControl: "3600",
      },
      onProgress: (sent, total) => args.onProgress?.(total > 0 ? sent / total : 0),
      onError: (error) => reject(error),
      onSuccess: () => resolve(),
    });
    upload.start();
  });

  return signedMediaUrl(args.path);
}

/** Uploads the clip and returns its public URL (null in demo mode: keep the file). */
export async function uploadChatVideoFile(args: {
  userId: string;
  conversationId: string;
  uri: string;
  size: number;
  onProgress?: (fraction: number) => void;
}): Promise<string | null> {
  if (isDemoMode) {
    args.onProgress?.(1);
    return null;
  }

  const ext = extensionOf(args.uri) || "mp4";
  const contentType = videoContentType(args.uri);
  const path = objectPath(args.userId, args.conversationId, `.${ext}`);

  if (args.size > RESUMABLE_THRESHOLD) {
    try {
      const url = await uploadResumable({
        path,
        uri: args.uri,
        size: args.size,
        contentType,
        name: `video.${ext}`,
        onProgress: args.onProgress,
      });
      if (url) return url;
    } catch {
      // Fall back to the single-shot signed upload below.
    }
  }

  args.onProgress?.(0.1);
  const file = new File(args.uri);
  const url = await uploadToSignedUrl(path, file as unknown as Blob, contentType);
  args.onProgress?.(1);
  return url;
}

/** Uploads the ~20 KB thumbnail; null in demo mode. */
export async function uploadChatThumbnail(args: {
  userId: string;
  conversationId: string;
  uri: string;
}): Promise<string | null> {
  if (isDemoMode) return null;
  const path = objectPath(args.userId, args.conversationId, "-thumb.jpg");
  const file = new File(args.uri);
  return uploadToSignedUrl(path, file as unknown as Blob, "image/jpeg");
}
