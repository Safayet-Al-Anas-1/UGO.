import React, { useEffect, useRef, useState } from "react";
import { Text, View, Pressable, StyleSheet } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Screen } from "@/components/Screen";
import { Button } from "@/components/Button";
import { CodeInput } from "@/components/CodeInput";
import { supabase } from "@/lib/supabase";
import { authErrorDetail, classifyAuthError, retryAfterSeconds } from "@/lib/authErrors";
import { useT } from "@/i18n";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { toast } from "@/stores/toastStore";

const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
const CODE_LENGTH = 6;

export default function Otp() {
  const { email } = useLocalSearchParams<{ email: string }>();
  const router = useRouter();
  const t = useT();

  const [token, setToken] = useState("");
  const [label, setLabel] = useState("");
  const [detail, setDetail] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [mustResend, setMustResend] = useState(false);
  const verifyingRef = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  function messageFor(error: Parameters<typeof classifyAuthError>[0]): string {
    switch (classifyAuthError(error)) {
      case "incorrect":
        return t("verify.incorrect");
      case "expired":
        return t("verify.expired");
      case "rate_limited":
        return t("verify.rateLimited");
      case "email_not_confirmed":
        return t("verify.expired");
      case "network":
        return t("auth.networkError");
      default:
        return t("common.error");
    }
  }

  async function verify(code = token) {
    if (!email) return router.back();
    if (verifyingRef.current || loading || mustResend || code.length !== CODE_LENGTH) return;
    verifyingRef.current = true;
    setLoading(true);
    setLabel("");
    setDetail("");
    try {
      const { error: authError } = await supabase.auth.verifyOtp({
        email,
        token: code,
        type: "email",
      });
      if (!authError) {
        router.replace("/");
        return;
      }

      const friendly = messageFor(authError);
      setLabel(friendly);
      setDetail(authErrorDetail(authError));

      // Count only wrong-code attempts; a rate limit or expiry resets the box.
      if (classifyAuthError(authError) === "incorrect") {
        const next = attempts + 1;
        setAttempts(next);
        setToken("");
        if (next >= MAX_ATTEMPTS) {
          setMustResend(true);
          setLabel(t("verify.tooManyAttempts"));
          setCooldown(0);
        }
      } else if (classifyAuthError(authError) === "expired") {
        setMustResend(true);
        setToken("");
        setCooldown(0);
      } else if (classifyAuthError(authError) === "rate_limited") {
        setCooldown(retryAfterSeconds(authError) ?? RESEND_SECONDS);
      }
    } catch (e) {
      setLabel(t("auth.networkError"));
      setDetail(e instanceof Error ? e.message : "");
    } finally {
      verifyingRef.current = false;
      setLoading(false);
    }
  }

  async function resend() {
    if (!email || resending || cooldown > 0) return;
    setResending(true);
    setLabel("");
    setDetail("");
    try {
      const { error: authError } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true },
      });
      if (authError) {
        setLabel(messageFor(authError));
        setDetail(authErrorDetail(authError));
        const wait = retryAfterSeconds(authError);
        if (wait) setCooldown(wait);
        return;
      }
      setToken("");
      setAttempts(0);
      setMustResend(false);
      setCooldown(RESEND_SECONDS);
      toast(t("auth.resent"), "success");
    } catch (e) {
      setLabel(t("auth.networkError"));
      setDetail(e instanceof Error ? e.message : "");
    } finally {
      setResending(false);
    }
  }

  return (
    <Screen>
      <View style={styles.wrap}>
        <View style={styles.iconBubble}>
          <Ionicons name="mail-open-outline" size={24} color={colors.primary} />
        </View>
        <Text style={typography.h2}>{t("auth.otpSent")}</Text>
        {email ? <Text style={styles.email}>{t("auth.codeSentTo", { email })}</Text> : null}

        <View style={styles.code}>
          <CodeInput
            value={token}
            onChangeText={(value) => {
              setToken(value);
              if (label) { setLabel(""); setDetail(""); }
            }}
            onComplete={(value) => void verify(value)}
            length={CODE_LENGTH}
            autoFocus
            error={Boolean(label)}
            editable={!loading && !mustResend}
            accessibilityLabel={t("verify.digitsLabel")}
          />
        </View>

        {label ? <Text style={styles.error}>{label}</Text> : null}
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}

        {attempts > 0 && !mustResend ? (
          <Text style={styles.attempts}>
            {t("auth.attemptsLeft", { count: MAX_ATTEMPTS - attempts })}
          </Text>
        ) : null}

        {mustResend ? (
          <Text style={styles.resendRequired}>{t("auth.mustResend")}</Text>
        ) : null}

        <Button
          title={t("auth.verify")}
          onPress={() => void verify()}
          loading={loading}
          disabled={token.length !== CODE_LENGTH || mustResend}
        />

        <Pressable
          onPress={() => void resend()}
          disabled={resending || cooldown > 0}
          accessibilityRole="button"
          accessibilityLabel={t("auth.resend")}
          style={styles.resendRow}
        >
          <Text style={[styles.resend, (resending || cooldown > 0) && styles.resendOff]}>
            {cooldown > 0
              ? t("auth.resendIn", { s: cooldown })
              : resending
                ? t("auth.sending")
                : t("auth.resend")}
          </Text>
        </Pressable>

        <Text style={styles.hint}>{t("auth.checkSpam")}</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "center", gap: spacing.md },
  iconBubble: {
    width: 52, height: 52, borderRadius: 26, backgroundColor: colors.primarySoft,
    alignItems: "center", justifyContent: "center", alignSelf: "center",
  },
  email: { fontSize: 14, fontWeight: "700", color: colors.textMuted, textAlign: "center" },
  code: { paddingVertical: spacing.sm },
  error: { fontSize: 13, fontWeight: "800", color: colors.danger, textAlign: "center" },
  detail: { fontSize: 12, color: colors.textMuted, textAlign: "center", lineHeight: 17 },
  attempts: { fontSize: 12, fontWeight: "700", color: colors.textMuted, textAlign: "center" },
  resendRequired: {
    fontSize: 13, fontWeight: "700", color: colors.accentDark, textAlign: "center",
    backgroundColor: colors.warningSoft, borderRadius: radius.md, padding: spacing.sm,
  },
  hint: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
  resendRow: { alignItems: "center", paddingVertical: spacing.xs },
  resend: { fontSize: 15, fontWeight: "800", color: colors.primary, textAlign: "center", paddingVertical: spacing.sm },
  resendOff: { color: colors.textMuted },
});
