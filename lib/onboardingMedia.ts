import { backend } from "./backend";
import { compressPhoto } from "./mediaUpload";
import { isDemoMode, supabase } from "./supabase";

/** The largest student-ID photo the upload accepts. The file is sent as-is. */
export const MAX_ID_BYTES = 8 * 1024 * 1024;

export type IdImageCheck = "ok" | "type" | "size";

/** Validate the picked photo: an image, no larger than 8 MB. */
export function checkIdImage(input: { mimeType?: string; size?: number }): IdImageCheck {
  if (input.mimeType && !input.mimeType.toLowerCase().startsWith("image/")) return "type";
  if (typeof input.size === "number" && input.size > MAX_ID_BYTES) return "size";
  return "ok";
}

async function blobOf(uri: string): Promise<Blob> {
  const response = await fetch(uri);
  return response.blob();
}

/** Stop before the network call when the session is gone. */
async function requireSession(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Not signed in");
}

export type UploadProgress = (value: number) => void;

/**
 * Upload one side of the card to the private student-ids bucket, exactly as it
 * was picked. `upsert` lets a re-pick replace the earlier photo.
 */
export async function uploadIdImage(
  uri: string,
  side: "front" | "back",
  userId: string,
  onProgress: UploadProgress,
  file?: Blob,
  contentType?: string,
): Promise<string> {
  const path = `${userId}/${side}.jpg`;
  onProgress(0.1);

  if (isDemoMode) {
    onProgress(1);
    return path;
  }

  await requireSession();

  // Max 1600 px and quality 0.8; fall back to the picked file if resizing fails.
  let preparedUri = uri;
  let preparedType = contentType;
  try {
    preparedUri = await compressPhoto(uri);
    preparedType = "image/jpeg";
  } catch {
    // Keep the original bytes; the real mime type still goes to Storage.
  }
  onProgress(0.2);

  const blob =
    preparedUri === uri && file ? file : await blobOf(preparedUri);
  onProgress(0.3);

  const { error } = await supabase.storage
    .from("student-ids")
    .upload(path, blob, {
      contentType: preparedType || blob.type || "image/jpeg",
      upsert: true,
    });
  if (error) throw error;

  onProgress(1);
  return path;
}

/** Upload the cropped avatar to the public avatars bucket and return its URL. */
export async function uploadAvatarImage(
  image: { uri: string; blob?: Blob },
  userId: string,
  onProgress: UploadProgress,
): Promise<string> {
  onProgress(0.25);

  if (isDemoMode) {
    onProgress(1);
    return image.uri;
  }

  await requireSession();

  // Same photo limit as every other upload: max 1600 px at quality 0.8.
  let preparedUri = image.uri;
  try {
    preparedUri = await compressPhoto(image.uri);
  } catch {
    // Keep the cropped image when the resize step is not available.
  }
  onProgress(0.4);

  const blob = preparedUri === image.uri && image.blob ? image.blob : await blobOf(preparedUri);
  onProgress(0.55);

  const path = `${userId}/avatar-${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from("avatars")
    .upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: true });
  if (error) throw error;

  onProgress(0.9);
  const url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  onProgress(1);
  return url;
}

/**
 * Put both card sides in the admin review queue. A row may already exist when
 * onboarding is resumed, so a duplicate is not an error.
 */
export async function submitIdVerification(
  userId: string,
  frontPath: string,
  backPath: string,
): Promise<void> {
  if (isDemoMode) {
    await backend.submitVerification(userId, {
      id_card_front_path: frontPath,
      id_card_back_path: backPath,
    });
    return;
  }

  const { data, error } = await supabase
    .from("verifications")
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (data) return;

  const { error: insertError } = await supabase.from("verifications").insert({
    user_id: userId,
    id_card_front_path: frontPath,
    id_card_back_path: backPath,
    status: "pending",
  });
  if (insertError && !/duplicate|unique/i.test(insertError.message)) throw insertError;
}
