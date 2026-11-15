import React, { useState } from "react";
import { Text, View, Alert, StyleSheet } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen } from "@/components/Screen";
import { Input } from "@/components/Input";
import { Button } from "@/components/Button";
import { isDemoMode, supabase } from "@/lib/supabase";
import { useT } from "@/i18n";
import { spacing, typography } from "@/constants/theme";

export default function Otp() {
  const { email } = useLocalSearchParams<{ email: string }>();
  const router = useRouter();
  const t = useT();
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(false);

  async function verify() {
    if (!email) return router.back();
    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    setLoading(false);
    if (error) return Alert.alert(t("common.error"), error.message);
    router.replace("/");
  }

  return (
    <Screen>
      <View style={styles.wrap}>
        <Text style={typography.h2}>{t("auth.otpSent")}</Text>
        <Input value={token} onChangeText={setToken} placeholder="123456" keyboardType="number-pad" maxLength={6} />
        {isDemoMode ? <Text style={typography.caption}>{t("auth.demoHint")}</Text> : null}
        <Button title={t("auth.verify")} onPress={verify} loading={loading} disabled={token.length !== 6} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ wrap: { flex: 1, justifyContent: "center", gap: spacing.md } });