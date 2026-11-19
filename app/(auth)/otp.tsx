import React, { useEffect, useState } from "react";
import { Text, View, Pressable, StyleSheet } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen } from "@/components/Screen";
import { Input } from "@/components/Input";
import { Button } from "@/components/Button";
import { isDemoMode, supabase } from "@/lib/supabase";
import { useT } from "@/i18n";
import { colors, spacing, typography } from "@/constants/theme";
import { toast } from "@/stores/toastStore";

export default function Otp() {
  const { email } = useLocalSearchParams<{ email: string }>();
  const router = useRouter();
  const t = useT();
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  async function verify() {
    if (!email) return router.back();
    setError("");
    setLoading(true);
    const { error: authError } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    setLoading(false);
    if (authError) return setError(authError.message);
    router.replace("/");
  }

  async function resend() {
    if (!email || resending || cooldown > 0) return;
    setResending(true);
    const { error: authError } = await supabase.auth.signInWithOtp({ email });
    setResending(false);
    if (authError) return setError(authError.message);
    setError("");
    setCooldown(30);
    toast(t("auth.resent"), "success");
  }

  return (
    <Screen>
      <View style={styles.wrap}>
        <Text style={typography.h2}>{t("auth.otpSent")}</Text>
        {email ? <Text style={styles.email}>{t("auth.codeSentTo", { email })}</Text> : null}
        <Input
          value={token}
          onChangeText={(v) => { setToken(v); if (error) setError(""); }}
          placeholder="123456"
          keyboardType="number-pad"
          maxLength={6}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {isDemoMode ? <Text style={typography.caption}>{t("auth.demoHint")}</Text> : <Text style={styles.hint}>{t("auth.checkSpam")}</Text>}
        <Button title={t("auth.verify")} onPress={() => void verify()} loading={loading} disabled={token.length !== 6} />
        <Pressable onPress={() => void resend()} disabled={resending || cooldown > 0} accessibilityRole="button">
          <Text style={[styles.resend, (resending || cooldown > 0) && styles.resendOff]}>
            {cooldown > 0 ? t("auth.resendIn", { s: cooldown }) : t("auth.resend")}
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "center", gap: spacing.md },
  email: { fontSize: 14, fontWeight: "700", color: colors.textMuted, textAlign: "center" },
  error: { fontSize: 13, fontWeight: "700", color: colors.danger, textAlign: "center" },
  hint: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
  resend: { fontSize: 15, fontWeight: "800", color: colors.primary, textAlign: "center", paddingVertical: spacing.sm },
  resendOff: { color: colors.textMuted },
});
