import * as ImagePicker from "expo-image-picker";
import { requestGalleryAccess } from "./mediaPermissions";

export type ImagePickSource = "camera" | "gallery";

/** The picked photo: a local preview uri plus the file details for validation. */
export type PickedFile = {
  uri: string;
  file?: Blob;
  mimeType?: string;
  fileName?: string;
  size?: number;
};

export type ImagePickResult =
  | PickedFile
  | { canceled: true }
  | { error: "camera_denied" | "gallery_denied" | "failed" };

type PickOptions = {
  /** Let the system crop to a square before handing the image back (native only). */
  square?: boolean;
  /** Capture quality, 0 to 1. Default 0.9; the student ID asks for 1 (no re-encode). */
  quality?: number;
};

function toPicked(asset: ImagePicker.ImagePickerAsset): PickedFile {
  const file = (asset as unknown as { file?: Blob }).file;
  return {
    uri: asset.uri,
    file,
    mimeType: asset.mimeType ?? file?.type ?? undefined,
    fileName: asset.fileName ?? undefined,
    size: asset.fileSize ?? file?.size ?? undefined,
  };
}

/**
 * Native image source. Gallery access is only requested on the Android
 * versions that actually need it; the system photo picker is used elsewhere.
 */
export async function pickImage(
  source: ImagePickSource,
  options: PickOptions = {},
): Promise<ImagePickResult> {
  try {
    const pickerOptions: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["images"],
      allowsEditing: Boolean(options.square),
      ...(options.square ? { aspect: [1, 1] as [number, number] } : {}),
      quality: options.quality ?? 0.9,
      exif: false,
    };

    if (source === "camera") {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return { error: "camera_denied" };
      const result = await ImagePicker.launchCameraAsync(pickerOptions);
      if (result.canceled || !result.assets?.[0]) return { canceled: true };
      return toPicked(result.assets[0]);
    }

    const access = await requestGalleryAccess();
    if (!access.ok) return { error: "gallery_denied" };
    const result = await ImagePicker.launchImageLibraryAsync(pickerOptions);
    if (result.canceled || !result.assets?.[0]) return { canceled: true };
    return toPicked(result.assets[0]);
  } catch {
    return { error: "failed" };
  }
}
