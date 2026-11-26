import React, { useState } from "react";
import { View, Text, StyleSheet, Alert, Pressable, Platform } from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Button } from "@/components/Button";
import { requestGalleryAccess } from "@/lib/mediaPermissions";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { colors, spacing, typography, radius } from "@/constants/theme";

// ULAB student cards are standard credit-card proportions (85.6 × 54 mm).
const CARD_ASPECT: [number, number] = [85.6, 54];
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MIN_SHORT_EDGE = 600;

type Side = "front" | "back";

function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return String(error);
}

function IdSide({
  side,
  uri,
  onPick,
  onClear,
}: {
  side: Side;
  uri: string | null;
  onPick: (uri: string) => void;
  onClear: () => void;
}) {
  const t = useT();
  const label = side === "front" ? t("onboarding.idFront") : t("onboarding.idBack");
  const [busy, setBusy] = useState(false);

  function checkQuality(asset: ImagePicker.ImagePickerAsset): string | null {
    if (asset.fileSize && asset.fileSize > MAX_FILE_BYTES) return t("onboarding.idTooLarge");
    const shortEdge = Math.min(asset.width ?? 0, asset.height ?? 0);
    if (shortEdge > 0 && shortEdge < MIN_SHORT_EDGE) return t("onboarding.idTooSmall");
    return null;
  }

  async function capture(source: "camera" | "library") {
    try {
      setBusy(true);
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.8,
        exif: false,
      };

      let result: ImagePicker.ImagePickerResult;
      if (source === "camera" && Platform.OS !== "web") {
        const camera = await ImagePicker.requestCameraPermissionsAsync();
        if (!camera.granted) {
          Alert.alert(t("common.error"), t("onboarding.cameraDeniedId"));
          return;
        }
        result = await ImagePicker.launchCameraAsync(options);
      } else {
        const access = await requestGalleryAccess();
        if (!access.ok) {
          Alert.alert(t("common.error"), t("onboarding.galleryDeniedId"));
          return;
        }
        result = await ImagePicker.launchImageLibraryAsync(options);
      }

      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset) {
        console.log(`[id-card] ${side} picker returned no asset`);
        return;
      }
      const problem = checkQuality(asset);
      if (problem) {
        Alert.alert(t("common.error"), problem);
        return;
      }
      onPick(asset.uri);
    } catch (e) {
      console.log(`[id-card] ${side} capture failed`, e);
      Alert.alert(t("common.error"), describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.sideBlock}>
      <Text style={styles.sideLabel}>{label}</Text>
      <View style={styles.frame}>
        {uri ? (
          <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" cachePolicy="memory-disk" />
        ) : (
          <>
            {/* Frame guide: the card outline shows how the photo should fill the shot. */}
            <View style={styles.guide} pointerEvents="none">
              <View style={[styles.corner, styles.cornerTL]} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />
            </View>
            <Ionicons name="card-outline" size={30} color={colors.textMuted} />
            <Text style={styles.hint}>{t("onboarding.alignCard")}</Text>
          </>
        )}
      </View>
      {uri ? (
        <View style={styles.retakeRow}>
          <Button title={t("onboarding.retake")} variant="secondary" onPress={() => void capture("camera")} style={{ flex: 1 }} loading={busy} />
          <Button title={t("onboarding.useGallery")} variant="ghost" onPress={() => void capture("library")} style={{ flex: 1 }} disabled={busy} />
          <Pressable onPress={onClear} accessibilityRole="button" accessibilityLabel={t("onboarding.removePhoto")} style={styles.clearBtn}>
            <Ionicons name="close" size={18} color={colors.danger} />
          </Pressable>
        </View>
      ) : (
        <View style={styles.retakeRow}>
          <Button title={t("onboarding.takePhoto")} onPress={() => void capture("camera")} style={{ flex: 1 }} loading={busy} />
          <Button title={t("onboarding.useGallery")} variant="secondary" onPress={() => void capture("library")} style={{ flex: 1 }} disabled={busy} />
        </View>
      )}
    </View>
  );
}

export function StepIdCard() {
  const { idFrontUri, idBackUri, set, next, back } = useOnboardingStore();
  const t = useT();
  const ready = !!idFrontUri && !!idBackUri;

  return (
    <View style={styles.wrap}>
      <Text style={typography.h2}>{t("onboarding.idCardTitle")}</Text>
      <Text style={typography.caption}>{t("onboarding.idCardSubtitle")}</Text>

      <IdSide side="front" uri={idFrontUri} onPick={(uri) => set({ idFrontUri: uri })} onClear={() => set({ idFrontUri: null })} />
      <IdSide side="back" uri={idBackUri} onPick={(uri) => set({ idBackUri: uri })} onClear={() => set({ idBackUri: null })} />

      <View style={styles.privacy}>
        <Ionicons name="lock-closed" size={14} color={colors.primary} />
        <Text style={styles.privacyText}>{t("onboarding.idPrivacy")}</Text>
      </View>

      <View style={{ flex: 1 }} />
      <View style={styles.row}>
        <Button title={t("onboarding.back")} onPress={back} variant="ghost" style={{ flex: 1 }} />
        <Button title={t("onboarding.next")} onPress={next} disabled={!ready} style={{ flex: 2 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: spacing.md },
  sideBlock: { gap: spacing.xs },
  sideLabel: { fontSize: 13, fontWeight: "800", color: colors.text },
  frame: {
    aspectRatio: CARD_ASPECT[0] / CARD_ASPECT[1],
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    gap: 6,
  },
  guide: { position: "absolute", left: "6%", right: "6%", top: "10%", bottom: "10%" },
  corner: { position: "absolute", width: 22, height: 22, borderColor: colors.secondary },
  cornerTL: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 8 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 8 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 8 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 8 },
  hint: { ...typography.caption, textAlign: "center", paddingHorizontal: spacing.md },
  retakeRow: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  clearBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: colors.dangerSoft,
    alignItems: "center", justifyContent: "center",
  },
  privacy: {
    flexDirection: "row", alignItems: "flex-start", gap: spacing.sm,
    backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: spacing.md,
  },
  privacyText: { flex: 1, fontSize: 12, lineHeight: 17, color: colors.primary, fontWeight: "600" },
  row: { flexDirection: "row", gap: spacing.md },
});
