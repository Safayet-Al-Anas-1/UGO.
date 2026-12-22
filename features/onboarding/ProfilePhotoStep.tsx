import React, { useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { pickImage } from "@/lib/imageSource";
import { markOnboardingComplete, getFreshUser } from "@/lib/onboarding";
import { uploadAvatarImage } from "@/lib/onboardingMedia";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useRouter } from "expo-router";
import { useT } from "@/i18n";
import { colors, radius, spacing, typography, useThemedStyles } from "@/constants/theme";
import { AvatarCropper, type CroppedImage } from "./AvatarCropper";
import { InlineError, StepLayout } from "./StepLayout";

function initialsOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "U";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return `${first}${last}`.toUpperCase();
}

/** Step 6 of 6: profile picture, with a circular crop and a visible Skip. */
export function ProfilePhotoStep() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const fullName = useOnboardingStore((s) => s.fullName);
  const savedAvatarUrl = useOnboardingStore((s) => s.savedAvatarUrl);

  const [imageUri, setImageUri] = useState<string | null>(null);
  const [cropped, setCropped] = useState<CroppedImage | null>(null);
  const [picking, setPicking] = useState<"camera" | "gallery" | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  const previewUri = cropped?.uri ?? savedAvatarUrl ?? "";

  async function choose(source: "camera" | "gallery") {
    if (picking || busy) return;
    setPicking(source);
    setError("");
    try {
      const picked = await pickImage(source, { square: Platform.OS !== "web" });
      if ("uri" in picked) {
        setCropped(null);
        setImageUri(picked.uri);
      } else if ("error" in picked) {
        setError(
          picked.error === "camera_denied"
            ? t("join.cameraDenied")
            : picked.error === "gallery_denied"
              ? t("join.galleryDenied")
              : t("join.finishFailed"),
        );
      }
    } finally {
      setPicking(null);
    }
  }

  async function finishWith(avatarUrl: string | null) {
    if (busy) return;
    setBusy(true);
    setError("");
    setProgress(avatarUrl ? 0.2 : 0.5);
    try {
      await markOnboardingComplete(avatarUrl);
      await useOnboardingStore.getState().reset();
      router.replace("/(tabs)");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("join.finishFailed"));
      setBusy(false);
      setProgress(0);
    }
  }

  async function upload(image: CroppedImage) {
    if (busy) return;
    setBusy(true);
    setError("");
    setProgress(0.08);
    try {
      const user = await getFreshUser();
      const url = await uploadAvatarImage(image, user.id, setProgress);
      await markOnboardingComplete(url);
      await useOnboardingStore.getState().reset();
      router.replace("/(tabs)");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("join.finishFailed"));
      setBusy(false);
      setProgress(0);
    }
  }

  function croppedImage(image: CroppedImage) {
    setImageUri(null);
    setCropped(image);
    void upload(image);
  }

  if (imageUri) {
    return (
      <View style={styles.cropperWrap}>
        <AvatarCropper imageUri={imageUri} onCancel={() => setImageUri(null)} onCropped={croppedImage} />
      </View>
    );
  }

  const skip = (
    <Button title={t("join.skip")} variant="ghost" onPress={() => void finishWith(null)} disabled={busy || Boolean(picking)} />
  );

  if (busy) {
    return (
      <StepLayout title={t("join.avatarTitle")} subtitle={t("join.avatarSubtitle")}>
        <View style={styles.avatarWrap}>
          {previewUri ? (
            <Image source={{ uri: previewUri }} style={styles.avatar} contentFit="cover" />
          ) : (
            <View style={[styles.avatar, styles.initials]}>
              <Text style={styles.initialsText}>{initialsOf(fullName)}</Text>
            </View>
          )}
        </View>
        <View style={styles.progressBlock}>
          <Text style={styles.progressLabel}>
            {previewUri ? t("join.uploadingPhoto") : t("join.saving")}
          </Text>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.max(6, Math.round(progress * 100))}%` }]} />
          </View>
        </View>
        <InlineError message={error} />
      </StepLayout>
    );
  }

  if (cropped) {
    return (
      <StepLayout
        title={t("join.avatarTitle")}
        subtitle={t("join.avatarSubtitle")}
        footer={
          <>
            <Button title={t("join.usePhoto")} onPress={() => void upload(cropped)} />
            <Button
              title={t("join.chooseAnother")}
              variant="secondary"
              onPress={() => setCropped(null)}
            />
            {skip}
          </>
        }
      >
        <View style={styles.avatarWrap}>
          <Image source={{ uri: cropped.uri }} style={styles.avatar} contentFit="cover" />
        </View>
        <InlineError message={error} />
      </StepLayout>
    );
  }

  if (savedAvatarUrl) {
    return (
      <StepLayout
        title={t("join.avatarTitle")}
        subtitle={t("join.avatarSubtitle")}
        footer={
          <>
            <Button title={t("join.continue")} onPress={() => void finishWith(savedAvatarUrl)} />
            <Button
              title={t("join.chooseAnother")}
              variant="secondary"
              onPress={() => setImageUri(null)}
            />
            {skip}
          </>
        }
      >
        <View style={styles.avatarWrap}>
          <Image source={{ uri: savedAvatarUrl }} style={styles.avatar} contentFit="cover" />
        </View>
        <InlineError message={error} />
      </StepLayout>
    );
  }

  return (
    <StepLayout
      title={t("join.avatarTitle")}
      subtitle={t("join.avatarSubtitle")}
      footer={
        <>
          <Button
            title={t("join.takePhoto")}
            onPress={() => void choose("camera")}
            loading={picking === "camera"}
            disabled={Boolean(picking)}
          />
          <Button
            title={t("join.choosePhoto")}
            variant="secondary"
            onPress={() => void choose("gallery")}
            loading={picking === "gallery"}
            disabled={Boolean(picking)}
          />
          {skip}
        </>
      }
    >
      <View style={styles.avatarWrap}>
        <View style={[styles.avatar, styles.initials]}>
          <Text style={styles.initialsText}>{initialsOf(fullName)}</Text>
        </View>
        <View style={styles.cameraBadge}>
          <Icon name="camera" size={18} color={colors.white} />
        </View>
      </View>

      <View style={styles.tip}>
        <Icon name="sparkles-outline" size={16} color={colors.primary} />
        <Text style={styles.tipText}>{t("join.avatarTip")}</Text>
      </View>

      {picking ? <Text style={styles.progressLabel}>{t("join.preparing")}</Text> : null}
      <InlineError message={error} />
    </StepLayout>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    cropperWrap: { flex: 1 },
    avatarWrap: { alignSelf: "center", marginTop: spacing.lg, marginBottom: spacing.sm },
    avatar: {
      width: 172,
      height: 172,
      borderRadius: radius.full,
      backgroundColor: colors.surfaceAlt,
    },
    initials: { alignItems: "center", justifyContent: "center" },
    initialsText: { fontSize: 54, fontWeight: "800", color: colors.primary },
    cameraBadge: {
      position: "absolute",
      right: 8,
      bottom: 8,
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: colors.primarySolid,
      borderWidth: 3,
      borderColor: colors.background,
      alignItems: "center",
      justifyContent: "center",
    },
    tip: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: spacing.sm,
      backgroundColor: colors.primarySoft,
      borderRadius: radius.md,
      padding: spacing.md,
    },
    tipText: { flex: 1, fontSize: 12, lineHeight: 17, color: colors.primary, fontWeight: "600" },
    progressBlock: { gap: spacing.xs, paddingTop: spacing.md },
    progressLabel: { ...typography.caption, textAlign: "center" },
    track: { height: 8, borderRadius: radius.full, backgroundColor: colors.border, overflow: "hidden" },
    fill: { height: 8, borderRadius: radius.full, backgroundColor: colors.primarySolid },
  });
