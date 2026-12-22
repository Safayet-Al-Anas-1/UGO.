import React, { useRef, useState } from "react";
import { View, Text, ScrollView, Pressable, TextInput, StyleSheet, Platform, Alert, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { Chip, IconButton } from "@/components/ui";
import { MomentVideo } from "@/components/MomentVideo";
import { colors, radius, spacing, typography, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { compressPhoto, mediaKindOf, uploadMedia } from "@/lib/mediaUpload";
import { requestGalleryAccess } from "@/lib/mediaPermissions";
import { type MediaKind, type MomentMedia, type MomentVisibility } from "@/lib/types";
import { APP_CONFIG } from "@/config/app.config";
import { useAuthStore } from "@/stores/authStore";

const BG_COLORS = ["#1E56C8", "#3BA5DB", "#F5B921", "#16A34A", "#E0529C", "#7C4DFF", "#F97316", "#0EA5A5", "#0B1220"];
const TEXT_COLORS = ["#FFFFFF", "#0B1220", "#F5B921", "#FF5A5F", "#3BA5DB", "#34D399"];
const QUICK_HOURS = [1, 6, 12, 24];
type Mode = "text" | "photo" | "video";
type Picked = { uri: string; type: MediaKind };

function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export default function CreateMoment() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const { height: windowHeight } = useWindowDimensions();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const [mode, setMode] = useState<Mode>("text");
  const [text, setText] = useState("");
  const [bg, setBg] = useState(BG_COLORS[0]);
  const [textColor, setTextColor] = useState(TEXT_COLORS[0]);
  const [caption, setCaption] = useState("");
  const [hours, setHours] = useState<number>(APP_CONFIG.momentExpiryHours);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [visibility, setVisibility] = useState<MomentVisibility>("public");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const sharingRef = useRef(false);

  async function pick(fromCamera: boolean) {
    try {
      // Both modes accept images and videos; the asset decides what was picked.
      // This is why a video can never be filed as a photo any more.
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images", "videos"],
        allowsEditing: false,
        quality: 1,
        videoMaxDuration: APP_CONFIG.videoMaxSeconds,
      };

      if (fromCamera && Platform.OS !== "web") {
        const cameraPerm = await ImagePicker.requestCameraPermissionsAsync();
        if (!cameraPerm.granted) {
          Alert.alert(t("common.error"), t("createMoment.cameraPermissionDenied"));
          return;
        }
        const result = await ImagePicker.launchCameraAsync(options);
        applyPicked(result);
      } else {
        // Android 13+ needs no storage permission for the system photo picker.
        const access = await requestGalleryAccess();
        if (!access.ok) {
          Alert.alert(t("common.error"), t("createMoment.galleryPermissionDenied"));
          return;
        }
        const result = await ImagePicker.launchImageLibraryAsync(options);
        applyPicked(result);
      }
    } catch (e) {
      console.log("[create-moment] picker failed", e);
      Alert.alert(t("common.error"), describeError(e));
    }
  }

  function applyPicked(result: ImagePicker.ImagePickerResult) {
    if (result.canceled) return;
    const asset = result.assets?.[0];
    if (!asset) {
      console.log("[create-moment] picker returned no asset");
      return;
    }
    const type = mediaKindOf(asset);
    setPicked({ uri: asset.uri, type });
    // Keep the mode chips in sync with what was actually chosen.
    setMode(type === "video" ? "video" : "photo");
    setError(null);
    setProgress(0);
  }

  const canShare = mode === "text" ? text.trim().length > 0 : !!picked;

  async function share() {
    if (!actorId || !canShare || busy || sharingRef.current) return;
    sharingRef.current = true;
    setBusy(true);
    setError(null);
    setProgress(0);
    try {
      let mediaPath: string | null = null;
      if (mode !== "text" && picked) {
        const prepared = picked.type === "image" ? await compressPhoto(picked.uri) : picked.uri;
        setProgress(40);
        // The moments bucket is private: store a signed URL valid long enough
        // for the 24 hour life of a moment.
        mediaPath = await uploadMedia({
          bucket: "moments",
          folder: actorId,
          kind: picked.type,
          uri: prepared,
          isPublic: false,
          signedSeconds: 7 * 24 * 60 * 60,
        });
        setProgress(80);
      }
      const momentMedia: MomentMedia = mode === "text" ? "text" : picked?.type === "video" ? "video" : "photo";
      await backend.createMoment(actorId, {
        media: momentMedia,
        media_path: mediaPath,
        text: mode === "text" ? text.trim() : null,
        bg_color: mode === "text" ? bg : null,
        text_color: textColor,
        caption: caption.trim() || null,
        expiryHours: hours,
        visibility,
      });
      setProgress(100);
      router.back();
    } catch (e) {
      console.log("[create-moment] share failed", e);
      setError(`${t("moments.uploadFailed")}\n${describeError(e)}`);
    } finally {
      sharingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
        <Text style={typography.h3}>{t("moments.create")}</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.modes}>
          <Chip label={t("moments.text")} icon="text-outline" active={mode === "text"} onPress={() => { setMode("text"); setPicked(null); }} />
          <Chip label={t("moments.photo")} icon="image-outline" active={mode === "photo"} onPress={() => { setMode("photo"); setPicked(null); }} />
          <Chip label={t("moments.video")} icon="videocam-outline" active={mode === "video"} onPress={() => { setMode("video"); setPicked(null); }} />
        </View>

        {mode === "text" ? (
          <>
            <LinearGradient colors={[bg, bg]} style={styles.preview}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder={t("moments.writeSomething")}
                placeholderTextColor="rgba(255,255,255,0.7)"
                multiline
                style={[styles.previewInput, { color: textColor }]}
                maxLength={200}
              />
            </LinearGradient>
            <Text style={styles.label}>{t("moments.background")}</Text>
            <View style={styles.swatches}>
              {BG_COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setBg(c)}
                  accessibilityLabel={`background ${c}`}
                  accessibilityState={{ selected: bg === c }}
                  style={[styles.swatch, { backgroundColor: c }, bg === c && styles.swatchActive]}
                />
              ))}
            </View>
          </>
        ) : (
          <>
            {picked ? (
              <View style={[styles.mediaPreview, { height: Math.min(windowHeight * 0.6, 620) }]}>
                {picked.type === "video" ? (
                  <MomentVideo uri={picked.uri} />
                ) : (
                  <>
                    <Image source={{ uri: picked.uri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={30} />
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(4,8,18,0.5)" }]} />
                    <Image source={{ uri: picked.uri }} style={StyleSheet.absoluteFill} contentFit="contain" />
                  </>
                )}
                <View style={styles.pickedBadge} pointerEvents="none">
                  <Icon name={picked.type === "video" ? "videocam" : "image"} size={14} color={colors.white} />
                  <Text style={styles.pickedBadgeText}>
                    {picked.type === "video" ? t("moments.video") : t("moments.photo")}
                  </Text>
                </View>
                <Pressable style={styles.retake} onPress={() => { setPicked(null); setProgress(0); setError(null); }}>
                  <Icon name="refresh" size={18} color={colors.white} />
                  <Text style={styles.retakeText}>{t("onboarding.retake")}</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.pickBox}>
                <Icon name="images-outline" size={40} color={colors.primary} />
                <Text style={styles.pickHint}>{t("moments.photoOrVideoHint")}</Text>
                <View style={styles.pickButtons}>
                  <Button title={t("moments.gallery")} variant="primary" onPress={() => void pick(false)} style={{ flex: 1 }} />
                  <Button title={t("moments.camera")} variant="ghost" onPress={() => void pick(true)} style={{ flex: 1 }} />
                </View>
              </View>
            )}
            {picked?.type === "image" ? (
              <Text style={styles.mediaHint}>{t("moments.photoTrueSizeHint")}</Text>
            ) : null}
          </>
        )}

        <Text style={styles.label}>{t("moments.textColor")}</Text>
        <View style={styles.swatches}>
          {TEXT_COLORS.map((c) => (
            <Pressable
              key={c}
              onPress={() => setTextColor(c)}
              accessibilityLabel={`text color ${c}`}
              accessibilityState={{ selected: textColor === c }}
              style={[styles.colorSwatch, { backgroundColor: c }, textColor === c && styles.colorSwatchActive]}
            />
          ))}
        </View>

        <Text style={styles.label}>{t("moments.caption")}</Text>
        <TextInput
          value={caption}
          onChangeText={setCaption}
          placeholder={t("moments.addCaption")}
          placeholderTextColor={colors.textMuted}
          style={styles.captionInput}
          maxLength={140}
        />

        <Text style={styles.label}>{t("moments.visibility")}</Text>
        <View style={styles.visRow}>
          <Chip label={t("moments.visibilityPublic")} icon="earth-outline" active={visibility === "public"} onPress={() => setVisibility("public")} />
          <Chip label={t("moments.visibilityFollowers")} icon="people-outline" active={visibility === "followers"} onPress={() => setVisibility("followers")} />
        </View>

        <View style={styles.expiryHead}>
          <Text style={styles.label}>{t("moments.keepFor")}</Text>
          <View style={styles.quickHours}>
            {QUICK_HOURS.map((h) => (
              <Pressable
                key={h}
                onPress={() => setHours(h)}
                style={[styles.hourChip, hours === h && styles.hourChipActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: hours === h }}
              >
                <Text style={[styles.hourChipText, hours === h && styles.hourChipTextActive]}>{h}h</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.stepperRow}>
          <Pressable
            onPress={() => setHours((h) => Math.max(1, h - 1))}
            disabled={hours <= 1}
            style={[styles.stepBtn, hours <= 1 && styles.stepOff]}
            accessibilityRole="button"
            accessibilityLabel={t("moments.lessTime")}
          >
            <Icon name="remove" size={20} color={colors.text} />
          </Pressable>
          <Text style={styles.stepValue}>{hours}h</Text>
          <Pressable
            onPress={() => setHours((h) => Math.min(APP_CONFIG.momentExpiryHours, h + 1))}
            disabled={hours >= APP_CONFIG.momentExpiryHours}
            style={[styles.stepBtn, hours >= APP_CONFIG.momentExpiryHours && styles.stepOff]}
            accessibilityRole="button"
            accessibilityLabel={t("moments.moreTime")}
          >
            <Icon name="add" size={20} color={colors.text} />
          </Pressable>
          <Text style={styles.expiryHint}>{t("moments.expiryHint")}</Text>
        </View>

        {error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
            <Button title={t("common.retry")} onPress={() => void share()} />
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {busy ? (
          <View style={styles.postButtonRow}>
            <Text style={styles.postButtonHint}>{t("moments.uploading")}</Text>
            <Text style={styles.postButtonProgress}>{Math.round(progress)}%</Text>
          </View>
        ) : (
          <Button title={t("moments.post")} onPress={() => void share()} disabled={!canShare} variant="secondary" />
        )}
      </View>
    </SafeAreaView>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  body: { padding: spacing.lg, gap: spacing.md },
  modes: { flexDirection: "row", gap: spacing.sm },
  preview: { height: 260, borderRadius: radius.lg, alignItems: "center", justifyContent: "center", padding: spacing.xl },
  previewInput: { color: colors.white, fontSize: 26, fontWeight: "800", textAlign: "center", width: "100%", minHeight: 120 },
  label: { fontSize: 14, fontWeight: "700", color: colors.text, marginTop: spacing.sm },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: "transparent" },
  swatchActive: { borderColor: colors.text, transform: [{ scale: 1.1 }] },
  pickBox: { height: 260, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.border, borderStyle: "dashed", backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", gap: spacing.md, padding: spacing.lg },
  pickHint: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
  pickButtons: { flexDirection: "row", gap: spacing.md, width: "100%" },
  mediaPreview: { marginHorizontal: -spacing.lg, overflow: "hidden", backgroundColor: colors.navy },
  pickedBadge: { position: "absolute", top: spacing.md, left: spacing.md, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full },
  pickedBadgeText: { color: colors.white, fontSize: 12, fontWeight: "800" },
  mediaHint: { fontSize: 12, color: colors.textMuted, textAlign: "center", lineHeight: 17 },
  retake: { position: "absolute", bottom: spacing.md, right: spacing.md, flexDirection: "row", gap: 6, alignItems: "center", backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.full },
  retakeText: { color: colors.white, fontWeight: "700", fontSize: 13 },
  captionInput: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, fontSize: 16, color: colors.text, minHeight: 52 },
  visRow: { flexDirection: "row", gap: spacing.sm },
  colorSwatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: colors.border },
  colorSwatchActive: { borderColor: colors.primary, transform: [{ scale: 1.1 }] },
  expiryHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.sm },
  quickHours: { flexDirection: "row", gap: spacing.xs },
  hourChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full, backgroundColor: colors.surfaceAlt },
  hourChipActive: { backgroundColor: colors.primarySolid },
  hourChipText: { fontSize: 13, fontWeight: "800", color: colors.textMuted },
  hourChipTextActive: { color: colors.white },
  stepperRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  stepBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
  stepOff: { opacity: 0.4 },
  stepValue: { minWidth: 44, textAlign: "center", fontSize: 17, fontWeight: "800", color: colors.text },
  expiryHint: { flex: 1, fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  errorCard: { padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.dangerSoft, gap: spacing.sm },
  errorText: { fontSize: 13, color: colors.danger, fontWeight: "600", lineHeight: 19 },
  footer: { padding: spacing.lg, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  postButtonRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.lg, paddingVertical: spacing.md },
  postButtonProgress: { fontSize: 16, fontWeight: "800", color: colors.primary },
  postButtonHint: { fontSize: 14, color: colors.textMuted },
});
