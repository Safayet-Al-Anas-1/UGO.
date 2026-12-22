import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/ui";
import { Input } from "@/components/Input";
import { colors, radius, spacing, typography, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { useAuthStore } from "@/stores/authStore";
import { toast } from "@/stores/toastStore";

export default function EditProfile() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const { profile, setProfile } = useAuthStore();
  const [firstName, setFirstName] = useState(profile?.first_name ?? "");
  const [lastName, setLastName] = useState(profile?.last_name ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [avatarPath, setAvatarPath] = useState(profile?.avatar_path ?? null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function pickPhoto() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (!res.canceled && res.assets?.[0]) setAvatarPath(res.assets[0].uri);
  }

  async function save() {
    if (!profile || busy) return;
    if (!firstName.trim() || !lastName.trim()) return setError(t("common.error"));
    if (!isValidPhone(phone)) return setError(t("profile.phoneInvalid"));
    setError("");
    setBusy(true);
    try {
      const updated = await backend.updateProfile(profile.id, {
        first_name: firstName,
        last_name: lastName,
        bio,
        phone: normalizePhone(phone),
        avatar_path: avatarPath,
      });
      if (!updated) return Alert.alert(t("common.error"));
      setProfile(updated);
      toast(t("profile.profileSaved"), "success");
      router.back();
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
        <Text style={styles.title}>{t("profile.editTitle")}</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.photoWrap}>
          <Avatar profile={profile} uri={avatarPath} size={96} />
          <Pressable style={styles.photoBtn} onPress={() => void pickPhoto()} accessibilityRole="button">
            <Icon name="camera" size={16} color={colors.primary} />
            <Text style={styles.photoText}>{t("profile.changePhoto")}</Text>
          </Pressable>
        </View>

        <Text style={styles.label}>{t("profile.firstName")}</Text>
        <Input value={firstName} onChangeText={setFirstName} />
        <Text style={styles.label}>{t("profile.lastName")}</Text>
        <Input value={lastName} onChangeText={setLastName} />
        <Text style={styles.label}>{t("profile.bio")}</Text>
        <Input value={bio} onChangeText={setBio} placeholder={t("profile.bioPlaceholder")} multiline style={styles.bioInput} maxLength={160} />
        <Text style={styles.label}>{t("profile.phone")}</Text>
        <Input value={phone} onChangeText={(v) => { setPhone(v); if (error) setError(""); }} keyboardType="phone-pad" />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button title={busy ? t("common.loading") : t("profile.saveChanges")} onPress={() => void save()} loading={busy} />
        <Text style={typography.caption}>{t("onboarding.demoProfile")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  body: { padding: spacing.lg, gap: spacing.sm },
  photoWrap: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.lg },
  photoBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.full, backgroundColor: colors.primarySoft },
  photoText: { fontSize: 13, fontWeight: "800", color: colors.primary },
  label: { fontSize: 13, fontWeight: "800", color: colors.text, marginTop: spacing.sm },
  bioInput: { minHeight: 96, paddingTop: spacing.md, textAlignVertical: "top" },
  error: { fontSize: 13, fontWeight: "700", color: colors.danger },
});
