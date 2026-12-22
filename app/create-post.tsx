import React, { useRef, useState } from "react";
import {
  View, Text, ScrollView, TextInput, Pressable, StyleSheet, Alert, ActivityIndicator,
} from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { Avatar } from "@/components/Avatar";
import { IconButton } from "@/components/ui";
import { colors, radius, spacing, typography, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { compressPhoto, uploadMedia } from "@/lib/mediaUpload";
import { requestGalleryAccess } from "@/lib/mediaPermissions";
import type { MediaKind } from "@/lib/types";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById } from "@/stores/dataStore";
import { toast } from "@/stores/toastStore";

const MAX_POST_MEDIA = 4;
const POST_VIDEO_MAX_SECONDS = 60;

type PostMedia = { uri: string; type: MediaKind };

/** Any thrown value → a message the user can actually act on. */
function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export default function CreatePost() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const profiles = useDataStore((s) => s.profiles);
  const me = profileById(profiles, actorId);

  const [text, setText] = useState("");
  const [media, setMedia] = useState<PostMedia[]>([]);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<"idle" | "uploading" | "saving">("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const publishingRef = useRef(false);

  const canPublish = !!actorId && !busy && (text.trim().length > 0 || media.length > 0);
  const busyLabel = stage === "saving" ? t("community.saving") : t("community.publishing");

  async function ensureGalleryPermission(): Promise<boolean> {
    try {
      // Android 13+ opens the system photo picker without any permission, so
      // this returns true there and only asks on iOS / Android 12 and below.
      const access = await requestGalleryAccess();
      if (access.ok) return true;
      Alert.alert(t("common.error"), t("createPost.galleryPermissionDenied"));
      return false;
    } catch (e) {
      console.log("[create-post] gallery permission failed", e);
      Alert.alert(t("common.error"), describeError(e));
      return false;
    }
  }

  async function addPhoto() {
    try {
      if (!(await ensureGalleryPermission())) return;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: MAX_POST_MEDIA,
        quality: 1,
      });
      if (result.canceled) return;
      const picked = result.assets ?? [];
      if (!picked.length) {
        console.log("[create-post] image picker returned no assets");
        return;
      }
      const incoming: PostMedia[] = picked.map((asset) => ({ uri: asset.uri, type: "image" as MediaKind }));
      setMedia((prev) => [...prev, ...incoming].slice(0, MAX_POST_MEDIA));
    } catch (e) {
      console.log("[create-post] addPhoto failed", e);
      Alert.alert(t("common.error"), describeError(e));
    }
  }

  async function addVideo() {
    try {
      if (!(await ensureGalleryPermission())) return;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        allowsMultipleSelection: false,
        videoMaxDuration: POST_VIDEO_MAX_SECONDS,
        quality: 1,
      });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset) {
        console.log("[create-post] video picker returned no assets");
        return;
      }
      if (asset.duration != null && asset.duration > POST_VIDEO_MAX_SECONDS * 1000) {
        Alert.alert(t("common.error"), t("community.videoTooLong", { seconds: POST_VIDEO_MAX_SECONDS }));
        return;
      }
      setMedia((prev) => [...prev, { uri: asset.uri, type: "video" as MediaKind }].slice(0, MAX_POST_MEDIA));
    } catch (e) {
      console.log("[create-post] addVideo failed", e);
      Alert.alert(t("common.error"), describeError(e));
    }
  }

  function removeMedia(index: number) {
    setMedia((prev) => prev.filter((_, i) => i !== index));
  }

  async function publish() {
    if (!actorId || publishingRef.current) return;
    if (!text.trim() && media.length === 0) return;

    publishingRef.current = true;
    setBusy(true);
    setError(null);
    setProgress(0);
    try {
      const paths: string[] = [];
      const kinds: MediaKind[] = [];

      for (let i = 0; i < media.length; i++) {
        const item = media[i];
        setStage("uploading");
        const prepared = item.type === "image" ? await compressPhoto(item.uri) : item.uri;
        const stored = await uploadMedia({
          bucket: "posts",
          folder: actorId,
          kind: item.type,
          uri: prepared,
        });
        paths.push(stored);
        kinds.push(item.type);
        setProgress(Math.round(((i + 1) / media.length) * 100));
      }

      setStage("saving");
      await backend.createPost(actorId, text.trim(), paths, kinds);
      toast(t("community.shared"), "success");
      router.back();
    } catch (e) {
      console.log("[create-post] publish failed", e);
      setError(`${t("community.publishFailed")}\n${describeError(e)}`);
      setStage("idle");
      setProgress(0);
    } finally {
      publishingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
        <Text style={typography.h3}>{t("community.createPost")}</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.author}>
          <Avatar profile={me} size={44} />
          <Text style={styles.authorName}>{me?.first_name ?? t("community.you")}</Text>
        </View>

        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={t("community.whatsOnYourMind")}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          multiline
          maxLength={1000}
          editable={!busy}
        />

        {media.length > 0 ? (
          <View style={styles.mediaGrid}>
            {media.map((item, i) => (
              <View key={`${item.uri}-${i}`} style={styles.mediaWrap}>
                {item.type === "video" ? (
                  <View style={styles.videoThumb}>
                    <Icon name="play-circle" size={44} color={colors.white} />
                    <Text style={styles.videoThumbLabel}>{t("community.video")}</Text>
                  </View>
                ) : (
                  <Image source={{ uri: item.uri }} style={styles.mediaImage} contentFit="cover" />
                )}
                <Pressable
                  style={styles.removeBtn}
                  onPress={() => removeMedia(i)}
                  accessibilityRole="button"
                  accessibilityLabel={t("community.removeMedia")}
                  disabled={busy}
                >
                  <Icon name="close-circle" size={26} color={colors.white} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.addRow}>
          <Pressable
            style={[styles.addBtn, busy && styles.addBtnDisabled]}
            onPress={() => void addPhoto()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={t("community.photo")}
          >
            <Icon name="image-outline" size={22} color={colors.primary} />
            <Text style={styles.addBtnText}>{t("community.photo")}</Text>
          </Pressable>
          <Pressable
            style={[styles.addBtn, busy && styles.addBtnDisabled]}
            onPress={() => void addVideo()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={t("community.video")}
          >
            <Icon name="videocam-outline" size={22} color={colors.primary} />
            <Text style={styles.addBtnText}>{t("community.video")}</Text>
          </Pressable>
        </View>

        {busy ? (
          <View style={styles.progressCard}>
            <View style={styles.progressHead}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.progressLabel}>{busyLabel}</Text>
              {stage === "uploading" ? <Text style={styles.progressPct}>{progress}%</Text> : null}
            </View>
            <View style={styles.progressBar}>
              <View style={[styles.progressFill, { width: `${stage === "saving" ? 100 : progress}%` }]} />
            </View>
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
            <Button title={t("common.retry")} onPress={() => void publish()} />
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Button
          title={busy ? busyLabel : t("community.publish")}
          onPress={() => void publish()}
          disabled={!canPublish}
          loading={busy}
          variant="secondary"
        />
      </View>
    </SafeAreaView>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  body: { padding: spacing.lg, gap: spacing.md },
  author: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  authorName: { fontSize: 16, fontWeight: "800", color: colors.text },
  input: { minHeight: 140, fontSize: 17, color: colors.text, textAlignVertical: "top", lineHeight: 25 },
  mediaGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  mediaWrap: { width: "48%", height: 150, borderRadius: radius.md, overflow: "hidden", position: "relative", backgroundColor: colors.surfaceAlt },
  mediaImage: { width: "100%", height: "100%" },
  videoThumb: { width: "100%", height: "100%", alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: colors.navy },
  videoThumbLabel: { color: colors.white, fontSize: 12, fontWeight: "700" },
  removeBtn: { position: "absolute", top: 6, right: 6, backgroundColor: "rgba(0,0,0,0.35)", borderRadius: 999 },
  addRow: { flexDirection: "row", gap: spacing.sm },
  addBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  addBtnDisabled: { opacity: 0.5 },
  addBtnText: { fontSize: 15, fontWeight: "700", color: colors.primary },
  progressCard: { padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceAlt, gap: spacing.sm },
  progressHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  progressLabel: { flex: 1, fontSize: 14, fontWeight: "700", color: colors.text },
  progressPct: { fontSize: 13, fontWeight: "800", color: colors.primary },
  progressBar: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 3, backgroundColor: colors.primarySolid },
  errorCard: { padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.dangerSoft, gap: spacing.sm },
  errorText: { fontSize: 13, color: colors.danger, fontWeight: "600", lineHeight: 19 },
  footer: { padding: spacing.lg, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
});
