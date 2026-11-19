import { Platform } from "react-native";

export type SaveOutcome = "saved" | "denied" | "failed";

const ALBUM = "Ugo!";

function extensionFor(mime: string): string {
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("gif")) return "gif";
  return "jpg";
}

async function saveOnWeb(uri: string): Promise<SaveOutcome> {
  try {
    const res = await fetch(uri);
    const blob = await res.blob();
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = `ugo-${Date.now()}.${extensionFor(blob.type)}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 2000);
    return "saved";
  } catch {
    return "failed";
  }
}

/**
 * Saves a photo the app already holds (picked or cropped) to the device gallery.
 * Web downloads the file; native writes it into a "Ugo!" album via MediaLibrary.
 */
export async function saveImageToDevice(uri: string): Promise<SaveOutcome> {
  if (!uri) return "failed";
  if (Platform.OS === "web") return saveOnWeb(uri);
  // Photos from the picker/cropper are cache files (file://), which is what
  // MediaLibrary needs; remote or data URIs can't be written directly.
  if (!uri.startsWith("file:") && !uri.startsWith("content:")) return "failed";
  try {
    const MediaLibrary = await import("expo-media-library");
    const perm = await MediaLibrary.requestPermissionsAsync();
    if (!perm.granted) return "denied";
    const asset = await MediaLibrary.createAssetAsync(uri);
    const album = await MediaLibrary.getAlbumAsync(ALBUM);
    if (album) await MediaLibrary.addAssetsToAlbumAsync([asset], album, false);
    else await MediaLibrary.createAlbumAsync(ALBUM, asset, false);
    return "saved";
  } catch {
    return "failed";
  }
}
