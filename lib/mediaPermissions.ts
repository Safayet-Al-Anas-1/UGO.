import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

/**
 * Android 13 (API 33) and newer use the system photo picker, which needs NO
 * storage permission. expo-image-picker's manifest only declares
 * READ_EXTERNAL_STORAGE with maxSdkVersion="32", so on API 33+
 * requestMediaLibraryPermissionsAsync() resolves with granted:false and
 * canAskAgain:false. Gating the picker on that value made the Photo/Video
 * buttons appear to do nothing. Only gate where a permission really exists.
 */
export function galleryPermissionRequired(): boolean {
  if (Platform.OS === "ios") return true;
  if (Platform.OS === "android") return Number(Platform.Version) < 33;
  return false;
}

export type GalleryAccess = { ok: true } | { ok: false; denied: true };

/** Ask for gallery access only when the OS version actually needs it. */
export async function requestGalleryAccess(): Promise<GalleryAccess> {
  if (!galleryPermissionRequired()) return { ok: true };
  const current = await ImagePicker.getMediaLibraryPermissionsAsync();
  if (current.granted) return { ok: true };
  if (!current.canAskAgain) return { ok: false, denied: true };
  const asked = await ImagePicker.requestMediaLibraryPermissionsAsync();
  return asked.granted ? { ok: true } : { ok: false, denied: true };
}
