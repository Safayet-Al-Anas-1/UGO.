import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { AuthCard, AuthField } from "@/components/AuthCard";
import { authErrorDetail } from "@/lib/authErrors";
import { sendEmailCode } from "@/lib/emailCode";
import { isUlabEmail, normalizeEmail } from "@/lib/email";
import { useT } from "@/i18n";
import { colors, spacing, typography, useThemedStyles } from "@/constants/theme";

/**
 * The fallback path, kept from before: a 6-digit code sent to the campus
 * address. Nothing here handles a link — the code is typed on the next screen.
 */
export default function EmailCode() {
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const t = useT();
  // "Forgot password?" hands over the address it found for the phone number.
  const params = useLocalSearchParams<{ email?: string | string[] }>();
  const initialEmail = Array.isArray(params.email) ? params.email[0] : params.email;
  const [email, setEmail] = useState(initialEmail ?? "");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  async function send() {
    if (sending) return;
    const clean = normalizeEmail(email);
    if (!isUlabEmail(clean)) {
      setError(t("auth.ulabOnly"));
      return;
    }
    setError("");
    setSending(true);
    try {
      const result = await sendEmailCode(clean);
      if (!result.ok) {
        setError(authErrorDetail(result.error) || t("auth.sendFailed"));
        return;
      }
      router.push({ pathname: "/(auth)/otp", params: { email: clean } });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("auth.sendFailed"));
    } finally {
      setSending(false);
    }
  }

  return (
    <AuthCard
      title={t("auth.emailCodeTitle")}
      onBack={() => (router.canGoBack() ? router.back() : router.replace("/(auth)/login"))}
    >
      <Text style={typography.caption}>{t("auth.loginSubtitle")}</Text>

      <AuthField label={t("auth.emailLabel")}>
        <Input
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            if (error) setError("");
          }}
          placeholder={t("auth.emailPlaceholder")}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          onSubmitEditing={() => void send()}
        />
      </AuthField>

      {error ? (
        <View style={styles.errorRow}>
          <Icon name="alert-circle-outline" size={16} color={colors.danger} />
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : null}

      <Button title={t("auth.sendOtp")} onPress={() => void send()} loading={sending} />
      <Text style={styles.hint}>{t("auth.useUlab")}</Text>
    </AuthCard>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    errorRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.xs },
    error: { flex: 1, fontSize: 13, fontWeight: "700", color: colors.danger },
    hint: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
  });
