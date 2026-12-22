import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Cropper, { type Area } from "react-easy-crop";
import { Button } from "@/components/Button";
import { useT } from "@/i18n";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";

export type CroppedImage = { uri: string; blob?: Blob };

export type AvatarCropperProps = {
  imageUri: string;
  onCancel: () => void;
  onCropped: (image: CroppedImage) => void;
};

const OUTPUT_SIZE = 768;
const JPEG_QUALITY = 0.9;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Image load failed"));
    image.src = src;
  });
}

async function cropToBlob(imageUri: string, area: Area): Promise<Blob> {
  const image = await loadImage(imageUri);
  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_SIZE;
  canvas.height = OUTPUT_SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(
    image,
    area.x,
    area.y,
    area.width,
    area.height,
    0,
    0,
    OUTPUT_SIZE,
    OUTPUT_SIZE,
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Crop failed"))),
      "image/jpeg",
      JPEG_QUALITY,
    );
  });
}

/**
 * Facebook-style 1:1 cropper. react-easy-crop gives touch pinch-to-zoom,
 * one-finger pan, mouse-wheel zoom and keyboard support for free.
 */
export function AvatarCropper({ imageUri, onCancel, onCropped }: AvatarCropperProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();

  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleCropComplete = useCallback((_area: Area, pixels: Area) => {
    setArea(pixels);
  }, []);

  const handleZoom = (event: React.ChangeEvent<HTMLInputElement>) => {
    setZoom(Number(event.target.value));
  };

  async function confirm() {
    if (busy || !area) return;
    setBusy(true);
    setError("");
    try {
      const blob = await cropToBlob(imageUri, area);
      onCropped({ uri: URL.createObjectURL(blob), blob });
    } catch {
      setError(t("join.cropFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{t("join.avatarTitle")}</Text>
      <Text style={styles.hint}>{t("join.cropHint")}</Text>

      <View style={styles.cropBox}>
        <Cropper
          image={imageUri}
          crop={crop}
          zoom={zoom}
          aspect={1}
          cropShape="round"
          showGrid={false}
          objectFit="contain"
          onCropChange={setCrop}
          onZoomChange={setZoom}
          onCropComplete={handleCropComplete}
        />
      </View>

      <View style={styles.zoomRow}>
        <Text style={styles.zoomLabel}>{t("join.zoom")}</Text>
        <View style={styles.slider}>
          {React.createElement("input", {
            type: "range",
            min: 1,
            max: 3,
            step: 0.01,
            value: zoom,
            onChange: handleZoom,
            "aria-label": t("join.zoom"),
            style: { width: "100%", accentColor: colors.primary },
          })}
        </View>
        <Text style={styles.zoomValue}>{Math.round(zoom * 100)}%</Text>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.actions}>
        <Button
          title={busy ? t("join.saving") : t("join.usePhoto")}
          onPress={() => void confirm()}
          loading={busy}
          disabled={!area}
        />
        <Pressable
          onPress={onCancel}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={t("join.chooseAnother")}
          style={styles.secondaryLink}
        >
          <Text style={[styles.secondaryText, busy && { color: colors.textMuted }]}>
            {t("join.chooseAnother")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    wrap: { flex: 1, gap: spacing.sm },
    title: { fontSize: 22, fontWeight: "700", color: colors.text, textAlign: "center" },
    hint: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
    cropBox: {
      position: "relative",
      height: 300,
      borderRadius: radius.lg,
      overflow: "hidden",
      backgroundColor: "#05070D",
    },
    zoomRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xs },
    zoomLabel: { fontSize: 12, fontWeight: "800", color: colors.text },
    slider: { flex: 1, justifyContent: "center" },
    zoomValue: { width: 46, textAlign: "right", fontSize: 12, fontWeight: "700", color: colors.textMuted },
    error: { fontSize: 13, fontWeight: "700", color: colors.danger, textAlign: "center" },
    actions: { gap: spacing.sm, marginTop: "auto" },
    secondaryLink: { alignItems: "center", paddingVertical: spacing.sm },
    secondaryText: { fontSize: 14, fontWeight: "800", color: colors.primary },
  });
