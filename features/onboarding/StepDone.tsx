import React, { useState } from "react";
import { View, Text, StyleSheet, Alert } from "react-native";
import { useRouter } from "expo-router";
import { Button } from "@/components/Button";
import { isDemoMode, supabase } from "@/lib/supabase";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { uploadMedia } from "@/lib/mediaUpload";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useAuthStore } from "@/stores/authStore";
import { backend } from "@/lib/backend";
import { useT } from "@/i18n";
import { spacing, typography, colors } from "@/constants/theme";
import type { Profile } from "@/lib/types";

export function StepDone() {
  const draft = useOnboardingStore();
  const { session, setProfile } = useAuthStore();
  const router = useRouter();
  const t = useT();
  const [loading, setLoading] = useState(false);

  async function uploadAvatar(uri: string): Promise<string> {
    if (isDemoMode) return uri;
    const response = await fetch(uri);
    const blob = await response.blob();
    const path = `${session!.user.id}/avatar-${Date.now()}.jpg`;
    const { error } = await supabase.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg", upsert: true });
    if (error) throw error;
    return supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  }

  /**
   * ID card images go to the PRIVATE `id-cards` bucket. The stored value is the
   * bucket path (not a public URL) so nothing can be fetched without a signed
   * link from the owner or an admin.
   */
  async function uploadIdImage(uri: string, side: "front" | "back"): Promise<string> {
    return uploadMedia({
      bucket: "id-cards",
      folder: session!.user.id,
      kind: "image",
      uri,
      isPublic: false,
    });
  }

  async function finish() {
    if (!session) return Alert.alert(t("common.error"), t("onboarding.signInAgain"));
    if (!draft.emailVerified) return Alert.alert(t("common.error"), t("verify.verifyBeforeCreate"));
    if (!draft.idFrontUri || !draft.idBackUri) return Alert.alert(t("common.error"), t("onboarding.idRequired"));
    if (!isValidPhone(draft.phone)) return Alert.alert(t("common.error"), t("onboarding.phoneInvalid"));
    if (draft.address.trim().length < 4) return Alert.alert(t("common.error"), t("onboarding.addressRequired"));

    setLoading(true);
    try {
      const userId = session.user.id;

      let avatar_path: string | null = null;
      if (draft.avatarUri) avatar_path = await uploadAvatar(draft.avatarUri);

      const id_card_front_path = await uploadIdImage(draft.idFrontUri, "front");
      const id_card_back_path = await uploadIdImage(draft.idBackUri, "back");

      const profile: Profile = {
        id: userId,
        first_name: draft.firstName.trim(),
        middle_name: draft.middleName.trim() || null,
        last_name: draft.lastName.trim(),
        university_id: draft.universityId.trim(),
        email: draft.email.trim() || session.user.email || "",
        phone: normalizePhone(draft.phone),
        address: draft.address.trim(),
        avatar_path,
        rating: 0,
        is_provider: false,
        created_at: new Date().toISOString(),
      };

      if (!isDemoMode) {
        const { error: profErr } = await supabase.from("profiles").upsert(profile);
        if (profErr) throw profErr;
      }

      if (draft.password.length >= 8) await backend.setPassword(userId, draft.password);

      // The verification row carries both card sides and starts as `pending`.
      await backend.submitVerification(userId, { id_card_front_path, id_card_back_path });

      setProfile(profile);
      Alert.alert(t("onboarding.pending"), t("onboarding.pendingMsg"), [
        { text: t("common.ok"), onPress: () => router.replace("/(tabs)") },
      ]);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : t("common.error");
      Alert.alert(t("common.error"), message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Text style={typography.h2}>{t("onboarding.almostDone")}</Text>
      <Text style={typography.body}>{t("onboarding.reviewProfile")}</Text>
      {isDemoMode ? <Text style={typography.caption}>{t("onboarding.demoProfile")}</Text> : null}
      <Text style={[typography.caption, styles.status]}>
        {t("onboarding.statusLabel")}: <Text style={{ color: colors.secondary }}>{t("onboarding.statusPending")}</Text>
      </Text>
      <Text style={typography.caption}>{t("onboarding.idPrivacy")}</Text>
      <View style={{ flex: 1 }} />
      <Button title={t("onboarding.finish")} onPress={finish} loading={loading} />
      <Button title={t("onboarding.back")} onPress={draft.back} variant="ghost" />
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { flex: 1, gap: spacing.md }, status: { marginTop: spacing.sm } });
