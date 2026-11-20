import React, { useState } from "react";
import { View, Text, ScrollView, Pressable, TextInput, Image, StyleSheet, Platform, Alert, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Button } from "@/components/Button";
import { Chip, IconButton } from "@/components/ui";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { APP_CONFIG } from "@/config/app.config";
import { useAuthStore } from "@/stores/authStore";

const BG_COLORS = ["#1E56C8", "#3BA5DB", "#F5B921", "#16A34A", "#E0529C", "#7C4DFF", "#F97316", "#0EA5A5", "#0B1220"];
const TEXT_COLORS = ["#FFFFFF", "#0B1220", "#F5B921", "#FF5A5F", "#3BA5DB", "#34D399"];
const QUICK_HOURS = [1, 6, 12, 24];
type Mode = "text" | "photo" | "video";

export default function CreateMoment() {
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
  const [mediaUri, setMediaUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function pick(fromCamera: boolean) {
    try {
      const isVideo = mode === "video";
      const opts: ImagePicker.ImagePickerOptions = {
        mediaTypes: isVideo ? ["videos"] : ["images"],
        // Photos keep their full frame; cropping is done by the viewer's pinch/drag, not the picker.
        allowsEditing: isVideo,
        quality: APP_CONFIG.imageQuality,
        ...(isVideo ? { videoMaxDuration: APP_CONFIG.videoMaxSeconds } : {}),
      };
      let res: ImagePicker.ImagePickerResult;
      if (fromCamera && Platform.OS !== "web") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) { Alert.alert(t("common.error"), t("onboarding.cameraUnavailable")); return; }
        res = await ImagePicker.launchCameraAsync(opts);
      } else {
        res = await ImagePicker.launchImageLibraryAsync(opts);
      }
      if (!res.canceled && res.assets?.[0]) setMediaUri(res.assets[0].uri);
    } catch {
      Alert.alert(t("common.error"), t("onboarding.cameraUnavailable"));
    }
  }

  const canShare = mode === "text" ? text.trim().length > 0 : !!mediaUri;

  async function share() {
    if (!actorId || !canShare || busy) return;
    setBusy(true);
    try {
      await backend.createMoment(actorId, {
        media: mode,
        media_path: mode === "text" ? null : mediaUri,
        text: mode === "text" ? text.trim() : null,
        bg_color: mode === "text" ? bg : null,
        text_color: textColor,
        caption: caption.trim() || null,
        expiryHours: hours,
      });
      router.back();
    } finally {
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
          <Chip label={t("moments.text")} icon="text-outline" active={mode === "text"} onPress={() => { setMode("text"); setMediaUri(null); }} />
          <Chip label={t("moments.photo")} icon="image-outline" active={mode === "photo"} onPress={() => { setMode("photo"); setMediaUri(null); }} />
          <Chip label={t("moments.video")} icon="videocam-outline" active={mode === "video"} onPress={() => { setMode("video"); setMediaUri(null); }} />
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
            {mediaUri ? (
              <View style={[styles.mediaPreview, { height: Math.min(windowHeight * 0.6, 620) }]}>
                {mode === "photo" ? (
                  <>
                    <Image source={{ uri: mediaUri }} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={30} />
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(4,8,18,0.5)" }]} />
                    <Image source={{ uri: mediaUri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
                  </>
                ) : (
                  <View style={styles.videoPlaceholder}>
                    <Ionicons name="videocam" size={40} color={colors.white} />
                    <Text style={styles.videoText}>{t("moments.video")} · ≤ {APP_CONFIG.videoMaxSeconds}s</Text>
                  </View>
                )}
                <Pressable style={styles.retake} onPress={() => setMediaUri(null)}>
                  <Ionicons name="refresh" size={18} color={colors.white} />
                  <Text style={styles.retakeText}>{t("onboarding.retake")}</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.pickBox}>
                <Ionicons name={mode === "photo" ? "image-outline" : "videocam-outline"} size={40} color={colors.primary} />
                <View style={styles.pickButtons}>
                  <Button title={t("moments.gallery")} variant="primary" onPress={() => void pick(false)} style={{ flex: 1 }} />
                  <Button title={t("moments.camera")} variant="ghost" onPress={() => void pick(true)} style={{ flex: 1 }} />
                </View>
              </View>
            )}
            {mode === "photo" && mediaUri ? (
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
            <Ionicons name="remove" size={20} color={colors.text} />
          </Pressable>
          <Text style={styles.stepValue}>{hours}h</Text>
          <Pressable
            onPress={() => setHours((h) => Math.min(APP_CONFIG.momentExpiryHours, h + 1))}
            disabled={hours >= APP_CONFIG.momentExpiryHours}
            style={[styles.stepBtn, hours >= APP_CONFIG.momentExpiryHours && styles.stepOff]}
            accessibilityRole="button"
            accessibilityLabel={t("moments.moreTime")}
          >
            <Ionicons name="add" size={20} color={colors.text} />
          </Pressable>
          <Text style={styles.expiryHint}>{t("moments.expiryHint")}</Text>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Button title={busy ? t("common.loading") : t("moments.post")} onPress={() => void share()} disabled={!canShare} loading={busy} variant="secondary" />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  pickBox: { height: 260, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.border, borderStyle: "dashed", backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", gap: spacing.lg, padding: spacing.lg },
  pickButtons: { flexDirection: "row", gap: spacing.md, width: "100%" },
  mediaPreview: { marginHorizontal: -spacing.lg, overflow: "hidden", backgroundColor: colors.navy },
  mediaHint: { fontSize: 12, color: colors.textMuted, textAlign: "center", lineHeight: 17 },
  videoPlaceholder: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm },
  videoText: { color: colors.white, fontWeight: "700" },
  retake: { position: "absolute", bottom: spacing.md, right: spacing.md, flexDirection: "row", gap: 6, alignItems: "center", backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.full },
  retakeText: { color: colors.white, fontWeight: "700", fontSize: 13 },
  captionInput: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, fontSize: 16, color: colors.text, minHeight: 52 },
  colorSwatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: colors.border },
  colorSwatchActive: { borderColor: colors.primary, transform: [{ scale: 1.1 }] },
  expiryHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.sm },
  quickHours: { flexDirection: "row", gap: spacing.xs },
  hourChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full, backgroundColor: colors.surfaceAlt },
  hourChipActive: { backgroundColor: colors.primary },
  hourChipText: { fontSize: 13, fontWeight: "800", color: colors.textMuted },
  hourChipTextActive: { color: colors.white },
  stepperRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  stepBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
  stepOff: { opacity: 0.4 },
  stepValue: { minWidth: 44, textAlign: "center", fontSize: 17, fontWeight: "800", color: colors.text },
  expiryHint: { flex: 1, fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  footer: { padding: spacing.lg, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
});