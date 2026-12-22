/**
 * Settings → Emergency contact.
 *
 * The person who is sent the live position when "Danger" is pressed on a ride.
 * Saved on the profile; visible to that rider only (and never to the other party
 * of a ride).
 */
import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/ui";
import { Input } from "@/components/Input";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById } from "@/stores/dataStore";
import { toast } from "@/stores/toastStore";

export default function EmergencyContact() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const profiles = useDataStore((s) => s.profiles);
  const me = profileById(profiles, actorId);
  const [name, setName] = useState(me?.emergency_contact_name ?? "");
  const [phone, setPhone] = useState(me?.emergency_contact_phone ?? "");
  const [busy, setBusy] = useState(false);

  async function save(clear = false) {
    if (!actorId || busy) return;
    if (!clear && (!name.trim() || !phone.trim())) {
      toast(t("safety.contactRequired"), "info");
      return;
    }
    setBusy(true);
    try {
      await backend.updateProfile(actorId, {
        emergency_contact_name: clear ? null : name.trim(),
        emergency_contact_phone: clear ? null : phone.trim(),
      });
      await useDataStore.getState().refresh();
      toast(clear ? t("safety.contactRemoved") : t("safety.contactSaved"), "success");
      router.back();
    } catch {
      toast(t("common.error"), "danger");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
        <Text style={styles.headerTitle}>{t("safety.emergencyContact")}</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.notice}>
          <Icon name="shield-checkmark-outline" size={18} color={colors.primary} />
          <Text style={styles.noticeText}>{t("safety.contactPrivacy")}</Text>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("safety.contactName")}</Text>
          <Input value={name} onChangeText={setName} placeholder={t("safety.contactNamePlaceholder")} autoCapitalize="words" />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t("safety.contactPhone")}</Text>
          <Input
            value={phone}
            onChangeText={setPhone}
            placeholder="01XXXXXXXXX"
            keyboardType="phone-pad"
          />
        </View>

        <Button title={t("common.save")} variant="primary" loading={busy} onPress={() => void save()} />

        {me?.emergency_contact_phone ? (
          <Button title={t("safety.removeContact")} variant="ghost" onPress={() => void save(true)} disabled={busy} />
        ) : null}

        <Text style={styles.hint}>{t("safety.contactHint")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: "row", alignItems: "center", justifyContent: "space-between",
      paddingHorizontal: spacing.sm, paddingVertical: spacing.sm,
      backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border,
    },
    headerTitle: { fontSize: 18, fontWeight: "800", color: colors.text },
    body: { padding: spacing.lg, gap: spacing.lg },
    notice: {
      flexDirection: "row", alignItems: "flex-start", gap: spacing.sm,
      backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: spacing.md,
    },
    noticeText: { flex: 1, fontSize: 13, color: colors.text, lineHeight: 19 },
    field: { gap: spacing.xs },
    label: { fontSize: 13, fontWeight: "700", color: colors.textMuted },
    hint: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  });
