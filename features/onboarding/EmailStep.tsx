import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { DEMO_OTP } from "@/lib/demoClient";
import { EMAIL_RE, isUlabEmail, normalizeEmail } from "@/lib/email";
import { isDemoMode, supabase } from "@/lib/supabase";
import { classifyAuthError, retryAfterSeconds } from "@/lib/authErrors";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { colors, spacing, typography, useThemedStyles } from "@/constants/theme";
import { InlineError, InlineNotice, StepLayout } from "./StepLayout";

/** Step 1 of 6: the university email. No session exists yet. */
export function EmailStep() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const storedEmail = useOnboardingStore((s) => s.email);
  const setDraft = useOnboardingStore((s) => s.set);

  const [email, setEmail] = useState(storedEmail);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    if (busy) return;
    const clean = normalizeEmail(email);
    setError("");
    setNotice("");

    if (!EMAIL_RE.test(clean)) {
      setError(t("join.emailInvalid"));
      return;
    }
    if (!isUlabEmail(clean)) {
      setError(t("join.emailUlab"));
      return;
    }

    setBusy(true);
    try {
      const { error: sendError } = await supabase.auth.signInWithOtp({
        email: clean,
        options: { shouldCreateUser: true },
      });

      if (sendError) {
        const kind = classifyAuthError(sendError);
        if (kind === "rate_limited") {
          const wait = retryAfterSeconds(sendError);
          setNotice(wait ? t("join.rateWait", { time: `${wait}s` }) : t("join.rateNeutral"));
        } else if (kind === "network") {
          setError(t("auth.networkError"));
        } else {
          setError(sendError.message || t("auth.sendFailed"));
        }
        return;
      }

      setDraft({ email: clean, otpSentAt: Date.now(), step: 1 });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("auth.sendFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <StepLayout
      title={t("join.emailTitle")}
      subtitle={t("join.emailSubtitle")}
      footer={
        <Button
          title={busy ? t("join.sending") : t("join.sendCode")}
          onPress={() => void send()}
          loading={busy}
          disabled={!email.trim()}
        />
      }
    >
      <View style={styles.field}>
        <Text style={styles.label}>{t("join.emailLabel")}</Text>
        <Input
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            if (error) setError("");
            if (notice) setNotice("");
          }}
          placeholder={t("auth.emailPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="send"
          onSubmitEditing={() => void send()}
          editable={!busy}
        />
      </View>

      <InlineError message={error} />
      <InlineNotice message={notice} />

      {isDemoMode && DEMO_OTP ? (
        <Text style={styles.demo}>{t("verify.demoCode", { code: DEMO_OTP })}</Text>
      ) : null}

      <Text style={styles.hint}>{t("join.emailHint")}</Text>
    </StepLayout>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    field: { gap: spacing.xs },
    label: { fontSize: 13, fontWeight: "800", color: colors.text },
    hint: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
    demo: { fontSize: 12, fontWeight: "700", color: colors.primary },
  });
