import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, Alert } from "react-native";
import { Input } from "@/components/Input";
import { Button } from "@/components/Button";
import { isDemoMode, supabase } from "@/lib/supabase";
import { EMAIL_RE, isUlabEmail, normalizeEmail } from "@/lib/email";
import { useAuthStore } from "@/stores/authStore";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { colors, spacing, typography } from "@/constants/theme";

export function StepEmail() {
  const { email, set, next, back } = useOnboardingStore();
  const session = useAuthStore((s) => s.session);
  const t = useT();
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const sessionEmail = session?.user.email ?? "";

  useEffect(() => {
    if (sessionEmail) set({ email: sessionEmail, emailVerified: true });
  }, [sessionEmail, set]);

  async function send() {
    const clean = normalizeEmail(email);
    if (!EMAIL_RE.test(clean)) return setError(t("auth.invalidEmail"));
    if (!isUlabEmail(clean)) return setError(t("auth.ulabOnly"));
    setError("");
    setLoading(true);
    const { error: authError } = await supabase.auth.signInWithOtp({ email: clean });
    setLoading(false);
    if (authError) return setError(authError.message);
    set({ email: clean });
    setSent(true);
  }

  async function verify() {
    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: otp, type: "email" });
    setLoading(false);
    if (error) return Alert.alert(t("common.error"), error.message);
    set({ emailVerified: true });
    next();
  }

  if (sessionEmail) {
    return (
      <View style={styles.wrap}>
        <Text style={typography.h2}>{t("onboarding.emailTitle")}</Text>
        <Text style={typography.caption}>{t("onboarding.signedInAs")}</Text>
        <Input value={sessionEmail} editable={false} keyboardType="email-address" autoCapitalize="none" />
        <View style={{ flex: 1 }} />
        <View style={styles.row}>
          <Button title={t("onboarding.back")} onPress={back} variant="ghost" style={{ flex: 1 }} />
          <Button title={t("onboarding.next")} onPress={next} style={{ flex: 2 }} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={typography.h2}>{t("onboarding.emailTitle")}</Text>
      <Text style={typography.caption}>{isDemoMode ? t("auth.demoHint") : t("auth.useUlab")}</Text>
      <Input
        value={email}
        onChangeText={(v) => { set({ email: v }); if (error) setError(""); }}
        placeholder={t("auth.email")}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!sent ? (
        <Button title={t("auth.sendOtp")} onPress={() => void send()} loading={loading} disabled={email.trim().length < 5} />
      ) : (
        <>
          <Text style={typography.caption}>{t("auth.otpSent")}</Text>
          <Input value={otp} onChangeText={setOtp} placeholder="123456" keyboardType="number-pad" maxLength={6} />
          <Button title={t("auth.verify")} onPress={verify} loading={loading} disabled={otp.length !== 6} />
        </>
      )}
      <View style={{ flex: 1 }} />
      <Button title={t("onboarding.back")} onPress={back} variant="ghost" />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: spacing.md },
  row: { flexDirection: "row", gap: spacing.md },
  error: { fontSize: 13, fontWeight: "700", color: colors.danger },
});