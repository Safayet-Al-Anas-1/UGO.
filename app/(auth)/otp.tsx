import React, { useEffect, useRef, useState } from "react";
import { Text, View, Pressable, StyleSheet } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Screen } from "@/components/Screen";
import { Button } from "@/components/Button";
import { CodeInput } from "@/components/CodeInput";
import { StepBackButton } from "@/components/StepBackButton";
import { supabase } from "@/lib/supabase";
import { loadProfile } from "@/lib/profile";
import { useAuthStore } from "@/stores/authStore";
import { authErrorDetail, classifyAuthError, retryAfterSeconds } from "@/lib/authErrors";
import {
  CODE_LENGTH,
  MAX_CODE_ATTEMPTS,
  RESEND_COOLDOWN_SECONDS,
  openMailApp,
  readClipboardCode,
  sendEmailCode,
  verifyEmailCode,
} from "@/lib/emailCode";
import { useT } from "@/i18n";
import { colors, radius, spacing, typography, useThemedStyles } from "@/constants/theme";
import { toast } from "@/stores/toastStore";

/**
 * The only sign-in code screen: six boxes, a resend countdown and the paste
 * helpers. Nothing here waits for an email link.
 */
export default function Otp() {
  const styles = useThemedStyles(makeStyles);
  const params = useLocalSearchParams<{ email?: string | string[]; reset?: string | string[] }>();
  const email = Array.isArray(params.email) ? params.email[0] : params.email;
  // "reset=1" comes from "Forgot password?": the code proves the address, then
  // the student sets a new password instead of going into the app.
  const reset = (Array.isArray(params.reset) ? params.reset[0] : params.reset) === "1";
  const router = useRouter();
  const t = useT();

  /** Back to the email step with the address kept. */
  function goBack() {
    router.replace({ pathname: "/(auth)/email-code", params: email ? { email } : {} });
  }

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
      case "email_not_confirmed":
        return t("verify.expired");
      case "rate_limited":
        return t("verify.rateLimited");
      case "network":
        return t("auth.networkError");
      default:
        return t("common.error");
    }
  }

  /**
   * A session decides the next screen, never the in-memory step: the profile
   * row (or its absence) sends the user to onboarding or into the app, and a
   * reload or a new tab resolves the same way from the stored session.
   *
   * A complete profile with no password (every account made with only an email
   * code) is sent to the "set your password" screen first, so Student ID login
   * works for them from now on.
   */
  async function continueIntoApp() {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (userId) await loadProfile(userId);
    const profile = useAuthStore.getState().profile;
    if (profile && (reset || !profile.password_set_at)) {
      router.replace("/(auth)/set-password");
      return;
    }
    router.replace("/");
  }

  async function verify(code = token) {
    if (!email) return goBack();
    if (verifyingRef.current || loading || mustResend || code.length !== CODE_LENGTH) return;
    verifyingRef.current = true;
    setLoading(true);
    setLabel("");
    setDetail("");
    try {
      const result = await verifyEmailCode(email, code);
      if (result.ok) {
        await continueIntoApp();
        return;
      }
      const authError = result.error;

      setLabel(messageFor(authError));
      setDetail(authErrorDetail(authError));

      // Count only wrong-code attempts; a rate limit or expiry resets the box.
      if (classifyAuthError(authError) === "incorrect") {
        const next = attempts + 1;
        setAttempts(next);
        setToken("");
        if (next >= MAX_CODE_ATTEMPTS) {
          setMustResend(true);
          setLabel(t("verify.tooManyAttempts"));
          setCooldown(0);
        }
      } else if (classifyAuthError(authError) === "expired") {
        setMustResend(true);
        setToken("");
        setCooldown(0);
      } else if (classifyAuthError(authError) === "rate_limited") {
        setCooldown(retryAfterSeconds(authError) ?? RESEND_COOLDOWN_SECONDS);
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
      const result = await sendEmailCode(email);
      if (!result.ok) {
        setLabel(messageFor(result.error));
        setDetail(authErrorDetail(result.error));
        const wait = retryAfterSeconds(result.error);
        if (wait) setCooldown(wait);
        return;
      }
      setToken("");
      setAttempts(0);
      setMustResend(false);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      toast(t("auth.resent"), "success");
    } catch (e) {
      setLabel(t("auth.networkError"));
      setDetail(e instanceof Error ? e.message : "");
    } finally {
      setResending(false);
    }
  }

  async function pasteCode() {
    if (loading || mustResend) return;
    const pasted = await readClipboardCode();
    if (pasted.length !== CODE_LENGTH) {
      toast(t("auth.pasteEmpty"));
      return;
    }
    setToken(pasted);
    setLabel("");
    setDetail("");
    await verify(pasted);
  }

  return (
    <Screen>
      <View style={styles.wrap}>
        <View style={styles.header}>
          <StepBackButton onPress={goBack} />
        </View>
        <View style={styles.iconBubble}>
          <Icon name="mail-open-outline" size={24} color={colors.primary} />
        </View>
        <Text style={typography.h2}>{t("auth.sentCodeTo", { email: email ?? "" })}</Text>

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
            {t("auth.attemptsLeft", { count: MAX_CODE_ATTEMPTS - attempts })}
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

        <View style={styles.row}>
          <Button
            title={t("auth.pasteCode")}
            variant="secondary"
            onPress={() => void pasteCode()}
            disabled={loading || mustResend}
            style={{ flex: 1 }}
          />
          <Button
            title={t("auth.openEmailApp")}
            variant="secondary"
            onPress={() => void openMailApp()}
            style={{ flex: 1 }}
          />
        </View>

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

        <Pressable onPress={goBack} accessibilityRole="button" style={styles.resendRow}>
          <Text style={styles.link}>{t("auth.changeEmail")}</Text>
        </Pressable>

        <Text style={styles.hint}>{t("auth.checkSpam")}</Text>
      </View>
    </Screen>
  );
}

const makeStyles = () => StyleSheet.create({
  wrap: { flex: 1, justifyContent: "center", gap: spacing.md },
  header: { position: "absolute", top: 0, left: 0, zIndex: 1 },
  iconBubble: {
    width: 52, height: 52, borderRadius: 26, backgroundColor: colors.primarySoft,
    alignItems: "center", justifyContent: "center", alignSelf: "center",
  },
  code: { paddingVertical: spacing.sm },
  error: { fontSize: 13, fontWeight: "800", color: colors.danger, textAlign: "center" },
  detail: { fontSize: 12, color: colors.textMuted, textAlign: "center", lineHeight: 17 },
  attempts: { fontSize: 12, fontWeight: "700", color: colors.textMuted, textAlign: "center" },
  resendRequired: {
    fontSize: 13, fontWeight: "700", color: colors.accentDark, textAlign: "center",
    backgroundColor: colors.warningSoft, borderRadius: radius.md, padding: spacing.sm,
  },
  hint: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
  row: { flexDirection: "row", gap: spacing.sm },
  resendRow: { alignItems: "center", paddingVertical: spacing.xs },
  resend: { fontSize: 15, fontWeight: "800", color: colors.primary, textAlign: "center", paddingVertical: spacing.sm },
  resendOff: { color: colors.textMuted },
  link: { fontSize: 14, fontWeight: "800", color: colors.textMuted, textAlign: "center", paddingVertical: spacing.xs },
});
