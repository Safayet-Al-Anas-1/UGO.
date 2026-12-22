export type ImagePickSource = "camera" | "gallery";

/** The picked photo: an instant object-URL preview plus the file itself. */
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
  /** The web always uses the in-page cropper, so this is ignored. */
  square?: boolean;
  /** The picked file is not re-encoded on the web, so this is ignored too. */
  quality?: number;
};

/**
 * Web image source. A hidden file input opens the camera on phones (the
 * `capture` attribute) or the normal file picker on desktop. The file is handed
 * back at once with an object URL, so the preview and the upload start without
 * waiting for a read or an encode.
 */
export async function pickImage(
  source: ImagePickSource,
  _options: PickOptions = {},
): Promise<ImagePickResult> {
  if (typeof document === "undefined") return { error: "failed" };

  return new Promise<ImagePickResult>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    if (source === "camera") input.setAttribute("capture", "environment");
    input.style.position = "fixed";
    input.style.left = "-9999px";
    document.body.appendChild(input);

    let settled = false;
    const finish = (result: ImagePickResult) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(result);
    };

    input.addEventListener("cancel", () => finish({ canceled: true }));
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        finish({ canceled: true });
        return;
      }
      finish({
        uri: URL.createObjectURL(file),
        file,
        mimeType: file.type || undefined,
        fileName: file.name || undefined,
        size: file.size,
      });
    };

    input.click();
  });
}
