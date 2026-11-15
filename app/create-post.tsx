import React, { useState } from "react";
import { View, Text, ScrollView, TextInput, Image, Pressable, StyleSheet, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Button } from "@/components/Button";
import { Avatar } from "@/components/Avatar";
import { IconButton } from "@/components/ui";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { APP_CONFIG } from "@/config/app.config";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById } from "@/stores/dataStore";
import { toast } from "@/stores/toastStore";

export default function CreatePost() {
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const profiles = useDataStore((s) => s.profiles);
  const me = profileById(profiles, actorId);
  const [text, setText] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function addImages() {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, quality: APP_CONFIG.imageQuality });
      if (!res.canceled && res.assets?.length) setImages((prev) => [...prev, ...res.assets.map((a) => a.uri)].slice(0, 4));
    } catch {
      Alert.alert(t("common.error"));
    }
  }

  async function publish() {
    if (!actorId || !text.trim() || busy) return;
    setBusy(true);
    try {
      await backend.createPost(actorId, text.trim(), images);
      toast(t("community.shared"), "success");
      router.back();
    } finally {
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
        <View style={styles.author}><Avatar profile={me} size={44} /><Text style={styles.authorName}>{me?.first_name ?? "You"}</Text></View>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={t("community.whatsOnYourMind")}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          multiline
          autoFocus
          maxLength={1000}
        />
        {images.length > 0 ? (
          <View style={styles.images}>
            {images.map((uri, i) => (
              <View key={i} style={styles.imageWrap}>
                <Image source={{ uri }} style={styles.image} />
                <Pressable style={styles.removeImg} onPress={() => setImages((p) => p.filter((_, j) => j !== i))} accessibilityLabel="remove image">
                  <Ionicons name="close-circle" size={24} color={colors.white} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
        <Pressable style={styles.addPhoto} onPress={() => void addImages()} accessibilityRole="button">
          <Ionicons name="images-outline" size={22} color={colors.primary} />
          <Text style={styles.addPhotoText}>{t("community.addPhoto")}</Text>
        </Pressable>
      </ScrollView>
      <View style={styles.footer}>
        <Button title={busy ? t("common.loading") : t("community.publish")} onPress={() => void publish()} disabled={!text.trim()} loading={busy} variant="secondary" />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  body: { padding: spacing.lg, gap: spacing.md },
  author: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  authorName: { fontSize: 16, fontWeight: "800", color: colors.text },
  input: { minHeight: 140, fontSize: 17, color: colors.text, textAlignVertical: "top", lineHeight: 25 },
  images: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  imageWrap: { width: "48%", height: 150, borderRadius: radius.md, overflow: "hidden", flexGrow: 1 },
  image: { width: "100%", height: "100%" },
  removeImg: { position: "absolute", top: 6, right: 6 },
  addPhoto: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  addPhotoText: { fontSize: 15, fontWeight: "700", color: colors.primary },
  footer: { padding: spacing.lg, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
});