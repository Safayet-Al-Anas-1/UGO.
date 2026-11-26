import React, { useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { Input } from "@/components/Input";
import { Button } from "@/components/Button";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { colors, spacing, typography } from "@/constants/theme";

const MIN_LENGTH = 8;

export function StepPassword() {
  const { password, set, next, back } = useOnboardingStore();
  const t = useT();
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");

  const tooShort = password.length > 0 && password.length < MIN_LENGTH;
  const mismatch = confirm.length > 0 && confirm !== password;

  function submit() {
    if (password.length < MIN_LENGTH) return setError(t("onboarding.passwordTooShort"));
    if (confirm !== password) return setError(t("onboarding.passwordMismatch"));
    setError("");
    next();
  }

  return (
    <View style={styles.wrap}>
      <Text style={typography.h2}>{t("onboarding.passwordTitle")}</Text>
      <Text style={typography.caption}>{t("onboarding.passwordSubtitle")}</Text>
      <Input
        value={password}
        onChangeText={(v) => { set({ password: v }); if (error) setError(""); }}
        placeholder={t("onboarding.password")}
        secureTextEntry
        autoCapitalize="none"
      />
      <Input
        value={confirm}
        onChangeText={(v) => { setConfirm(v); if (error) setError(""); }}
        placeholder={t("onboarding.confirmPassword")}
        secureTextEntry
        autoCapitalize="none"
      />
      {error || tooShort || mismatch ? (
        <Text style={styles.error}>{error || (tooShort ? t("onboarding.passwordTooShort") : t("onboarding.passwordMismatch"))}</Text>
      ) : (
        <Text style={typography.caption}>{t("onboarding.passwordHint")}</Text>
      )}
      <View style={{ flex: 1 }} />
      <View style={styles.row}>
        <Button title={t("onboarding.back")} onPress={back} variant="ghost" style={{ flex: 1 }} />
        <Button title={t("onboarding.next")} onPress={submit} disabled={password.length < MIN_LENGTH || confirm !== password} style={{ flex: 2 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: spacing.md },
  row: { flexDirection: "row", gap: spacing.md },
  error: { fontSize: 13, fontWeight: "700", color: colors.danger },
});
