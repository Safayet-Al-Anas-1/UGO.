import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/ui";
import { Input } from "@/components/Input";
import { colors, radius, spacing, typography, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { isDemoMode, supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/authStore";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { toast } from "@/stores/toastStore";

export default function DeleteAccount() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const reset = useOnboardingStore((s) => s.reset);
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!actorId) return;
    void backend.hasPassword(actorId).then(setHasPassword);
  }, [actorId]);

  async function remove() {
    if (!actorId || busy) return;
    if (hasPassword && !password) return setError(t("deleteAccount.wrongPassword"));
    setError("");
    setBusy(true);
    try {
      const ok = await backend.deleteAccount(actorId, hasPassword ? password : undefined);
      if (!ok) return setError(t("deleteAccount.wrongPassword"));
      toast(t("deleteAccount.success"), "success");
      reset();
      await supabase.auth.signOut();
      router.replace("/(auth)/login");
    } finally {
      setBusy(false);
    }
  }

  function confirm() {
    Alert.alert(t("deleteAccount.title"), t("deleteAccount.warnBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("deleteAccount.action"), style: "destructive", onPress: () => void remove() },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
        <Text style={styles.title}>{t("deleteAccount.title")}</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.warnCard}>
          <View style={styles.warnIcon}><Icon name="warning" size={26} color={colors.danger} /></View>
          <Text style={styles.warnTitle}>{t("deleteAccount.warnTitle")}</Text>
          <Text style={styles.warnBody}>{t("deleteAccount.warnBody")}</Text>
          <View style={styles.list}>
            {(["ride.title", "profile.posts", "profile.moments"] as const).map((key) => (
              <View key={key} style={styles.listRow}>
                <Icon name="close-circle" size={16} color={colors.danger} />
                <Text style={styles.listText}>{t(key)}</Text>
              </View>
            ))}
          </View>
        </View>

        {hasPassword === false ? (
          <Text style={typography.caption}>{t("deleteAccount.noPassword")}</Text>
        ) : (
          <>
            <Text style={styles.label}>{t("deleteAccount.passwordLabel")}</Text>
            <Input
              value={password}
              onChangeText={(v) => { setPassword(v); if (error) setError(""); }}
              placeholder={t("deleteAccount.passwordPlaceholder")}
              secureTextEntry
              autoCapitalize="none"
            />
          </>
        )}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {isDemoMode ? <Text style={styles.demoHint}>{t("deleteAccount.demoHint")}</Text> : null}

        <Pressable style={styles.dangerBtn} onPress={confirm} disabled={busy} accessibilityRole="button">
          <Icon name="trash" size={18} color={colors.white} />
          <Text style={styles.dangerText}>{busy ? t("common.loading") : t("deleteAccount.action")}</Text>
        </Pressable>
        <Button title={t("common.cancel")} variant="ghost" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  body: { padding: spacing.lg, gap: spacing.md },
  warnCard: { backgroundColor: colors.dangerSoft, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.danger, padding: spacing.lg, gap: spacing.sm },
  warnIcon: { width: 48, height: 48, borderRadius: radius.full, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  warnTitle: { fontSize: 18, fontWeight: "800", color: colors.danger },
  warnBody: { fontSize: 14, color: colors.text, lineHeight: 21 },
  list: { gap: 6, marginTop: spacing.sm },
  listRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  listText: { fontSize: 13, fontWeight: "700", color: colors.danger },
  label: { fontSize: 13, fontWeight: "800", color: colors.text },
  error: { fontSize: 13, fontWeight: "700", color: colors.danger },
  demoHint: { fontSize: 12, color: colors.textMuted },
  dangerBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 52, borderRadius: radius.full, backgroundColor: colors.danger },
  dangerText: { color: colors.white, fontSize: 15, fontWeight: "800" },
});
