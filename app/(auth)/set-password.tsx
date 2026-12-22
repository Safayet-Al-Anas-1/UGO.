import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { PasswordInput } from "@/components/PasswordInput";
import { AuthCard, AuthField } from "@/components/AuthCard";
import { useAuthStore } from "@/stores/authStore";
import { toast } from "@/stores/toastStore";
import { isDemoMode, supabase } from "@/lib/supabase";
import { useT } from "@/i18n";
import { colors, spacing, typography, useThemedStyles } from "@/constants/theme";

const MIN_PASSWORD = 8;

/**
 * Shown after a code login when the account has no password yet (every account
 * made before Student ID login existed), and after "Forgot password?". The
 * student keeps the session and only sets the credential.
 */
export default function SetPassword() {
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const t = useT();
  const session = useAuthStore((s) => s.session);

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (saving || !session) return;
    setError("");
    if (password.length < MIN_PASSWORD) return setError(t("onboarding.passwordTooShort"));
    if (password !== confirm) return setError(t("onboarding.passwordMismatch"));

    setSaving(true);
    try {
      const { error: passwordError } = await supabase.auth.updateUser({ password });
      if (passwordError) {
        setError(passwordError.message);
        return;
      }
      if (!isDemoMode) {
        const { error: profileError } = await supabase
          .from("profiles")
          .update({ password_set_at: new Date().toISOString() })
          .eq("id", session.user.id);
        if (profileError) {
          setError(profileError.message);
          return;
        }
      }
      toast(t("auth.passwordSaved"), "success");
      router.replace("/");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("common.error"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AuthCard
      title={t("auth.setPasswordTitle")}
      onBack={() => router.replace("/")}
      footer={<Text style={styles.hint}>{t("auth.setPasswordHint")}</Text>}
    >
      <Text style={typography.caption}>{t("auth.setPasswordIntro")}</Text>

      <AuthField label={t("auth.password")} hint={t("onboarding.passwordHint")}>
        <PasswordInput
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            if (error) setError("");
          }}
          placeholder={t("auth.password")}
          autoComplete="new-password"
        />
      </AuthField>

      <AuthField label={t("auth.confirmPassword")}>
        <PasswordInput
          value={confirm}
          onChangeText={(value) => {
            setConfirm(value);
            if (error) setError("");
          }}
          placeholder={t("auth.confirmPassword")}
          autoComplete="new-password"
        />
      </AuthField>

      {error ? (
        <View style={styles.errorRow}>
          <Icon name="alert-circle-outline" size={16} color={colors.danger} />
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : null}

      <Button title={t("auth.savePassword")} onPress={() => void submit()} loading={saving} />
    </AuthCard>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    errorRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.xs },
    error: { flex: 1, fontSize: 13, fontWeight: "700", color: colors.danger },
    hint: { fontSize: 12, lineHeight: 17, color: colors.textMuted, textAlign: "center" },
  });
