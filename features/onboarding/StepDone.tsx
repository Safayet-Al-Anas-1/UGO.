import React, { useState } from "react";
import { View, Text, StyleSheet, Alert } from "react-native";
import { useRouter } from "expo-router";
import { Button } from "@/components/Button";
import { isDemoMode, supabase } from "@/lib/supabase";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useAuthStore } from "@/stores/authStore";
import { useT } from "@/i18n";
import { spacing, typography, colors } from "@/constants/theme";
import type { Profile } from "@/lib/types";

export function StepDone() {
  const draft = useOnboardingStore();
  const { session, setProfile } = useAuthStore();
  const router = useRouter();
  const t = useT();
  const [loading, setLoading] = useState(false);

  async function upload(uri: string, bucket: string, prefix: string): Promise<string> {
    const response = await fetch(uri);
    const blob = await response.blob();
    const path = `${session!.user.id}/${prefix}-${Date.now()}.jpg`;
    const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: "image/jpeg", upsert: true });
    if (error) throw error;
    return path;
  }

  async function finish() {
    if (!session) return Alert.alert(t("common.error"), "Sign in again before creating your profile.");
    if (!draft.idCardUri) return Alert.alert(t("common.error"), "An ID card photo is required.");
    if (!isValidPhone(draft.phone)) return Alert.alert(t("common.error"), t("onboarding.phoneInvalid"));
    if (draft.address.trim().length < 4) return Alert.alert(t("common.error"), t("onboarding.addressRequired"));

    setLoading(true);
    try {
      const userId = session.user.id;
      const { data: existingData } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
      const existing = existingData as Profile | null;

      let avatar_path: string | null = existing?.avatar_path ?? null;
      if (draft.avatarUri) avatar_path = await upload(draft.avatarUri, "avatars", "avatar");
      const id_card_path = await upload(draft.idCardUri, "id-cards", "idcard");
      const selfie_paths: string[] = [];
      for (let i = 0; i < draft.selfieUris.length; i++) {
        selfie_paths.push(await upload(draft.selfieUris[i], "selfies", `selfie-${i}`));
      }

      const profile: Profile = {
        id: userId,
        first_name: draft.firstName.trim(),
        middle_name: draft.middleName.trim() || null,
        last_name: draft.lastName.trim(),
        university_id: draft.universityId.trim(),
        email: draft.email.trim() || session.user.email || existing?.email || "",
        phone: normalizePhone(draft.phone),
        address: draft.address.trim(),
        avatar_path,
        rating: existing?.rating ?? 0,
        is_provider: existing?.is_provider ?? false,
        created_at: existing?.created_at ?? new Date().toISOString(),
      };

      const { error: profErr } = await supabase.from("profiles").upsert(profile);
      if (profErr) throw profErr;

      const { data: verData } = await supabase.from("verifications").select("*").eq("user_id", userId).maybeSingle();
      const existingVerification = verData as { status: string } | null;
      if (!existingVerification || existingVerification.status === "rejected") {
        const { error: verErr } = await supabase.from("verifications").insert({
          user_id: userId,
          id_card_path,
          selfie_paths,
          status: "pending",
        });
        if (verErr) throw verErr;
      }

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
      <Text style={[typography.caption, styles.status]}>{t("onboarding.statusLabel")}: <Text style={{ color: colors.secondary }}>{draft.verificationStatus}</Text></Text>
      <View style={{ flex: 1 }} />
      <Button title={t("onboarding.finish")} onPress={finish} loading={loading} />
      <Button title={t("onboarding.back")} onPress={draft.back} variant="ghost" />
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { flex: 1, gap: spacing.md }, status: { marginTop: spacing.sm } });