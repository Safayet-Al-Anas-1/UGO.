import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Input } from "@/components/Input";
import { Button } from "@/components/Button";
import { CodeInput } from "@/components/CodeInput";
import { isDemoMode, supabase } from "@/lib/supabase";
import { authErrorDetail, classifyAuthError, retryAfterSeconds } from "@/lib/authErrors";
import { isUlabEmail, normalizeEmail } from "@/lib/email";
import {
  formatResendCountdown,
  getDeviceId,
  verification,
  type VerificationError,
} from "@/lib/emailVerification";
import { useAuthStore } from "@/stores/authStore";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { colors, radius, spacing, typography } from "@/constants/theme";

type Stage = "email" | "code" | "verified";

export function StepEmail() {
  const { email, set, next, back, emailVerified } = useOnboardingStore();
  const session = useAuthStore((s) => s.session);
  const sessionEmail = session?.user.email ?? "";
  const t = useT();

  // Demo quick-login accounts (@ulab.demo) never had a campus mailbox to verify.
  const demoAccount = Boolean(sessionEmail) && !isUlabEmail(sessionEmail);

  const [stage, setStage] = useState<Stage>(emailVerified ? "verified" : "email");
  const [sentTo, setSentTo] = useState(email || sessionEmail);
  const [emailError, setEmailError] = useState("");
  const [sending, setSending] = useState(false);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const verifyingRef = useRef(false);

  useEffect(() => {
    if (!email && sessionEmail && isUlabEmail(sessionEmail)) set({ email: sessionEmail });
  }, [email, sessionEmail, set]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const messageForKind = useCallback(
    (kind: ReturnType<typeof classifyAuthError>) => {
      switch (kind) {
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
    },
    [t],
  );

  const messageFor = useCallback(
    (error: VerificationError) => {
      switch (error) {
        case "invalid_email":
        case "invalid_domain":
          return t("auth.ulabOnly");
        case "incorrect":
          return t("verify.incorrect");
        case "expired":
        case "no_code":
          return t("verify.expired");
        case "too_many_attempts":
          return t("verify.tooManyAttempts");
        case "rate_limited":
          return t("verify.rateLimited");
        default:
          return t("common.error");
      }
    },
    [t],
  );

  async function sendCode() {
    const clean = normalizeEmail(email);
    if (!isUlabEmail(clean)) {
      setEmailError(t("auth.ulabOnly"));
      return;
    }
    setEmailError("");
    setCodeError("");
    setSending(true);
    try {
      // Live builds use Supabase's built-in email OTP, exactly like the login
      // screen. Only the offline demo runs the local rule engine.
      if (!isDemoMode) {
        const { error: authError } = await supabase.auth.signInWithOtp({
          email: clean,
          options: { shouldCreateUser: true },
        });
        if (authError) {
          setEmailError(authErrorDetail(authError) || t("auth.sendFailed"));
          const wait = retryAfterSeconds(authError);
          if (wait) setSecondsLeft(wait);
          return;
        }
        set({ email: clean });
        setSentTo(clean);
        setCode("");
        setDemoCode(null);
        setSecondsLeft(60);
        setStage("code");
        return;
      }

      const deviceId = await getDeviceId();
      const result = await verification.requestCode(clean, deviceId);
      if (!result.ok) {
        if (result.retryAfterSeconds) setSecondsLeft(result.retryAfterSeconds);
        if (result.error === "rate_limited" && stage === "code") setCodeError(t("verify.rateLimited"));
        else setEmailError(messageFor(result.error));
        return;
      }
      set({ email: clean });
      setSentTo(clean);
      setCode("");
      setDemoCode(result.demoCode ?? null);
      setSecondsLeft(result.retryAfterSeconds);
      setStage("code");
    } finally {
      setSending(false);
    }
  }

  async function submitCode(value: string) {
    if (verifyingRef.current || value.length !== 6) return;
    verifyingRef.current = true;
    setVerifying(true);
    setCodeError("");
    try {
      if (!isDemoMode) {
        const { error: authError } = await supabase.auth.verifyOtp({
          email: sentTo || email,
          token: value,
          type: "email",
        });
        if (authError) {
          const kind = classifyAuthError(authError);
          setCodeError(messageForKind(kind) + (authErrorDetail(authError) ? ` — ${authErrorDetail(authError)}` : ""));
          if (kind === "expired" || kind === "rate_limited") {
            setSecondsLeft(kind === "rate_limited" ? (retryAfterSeconds(authError) ?? 0) : 0);
            setCode("");
          }
          return;
        }
        set({ email: normalizeEmail(sentTo || email), emailVerified: true });
        setStage("verified");
        return;
      }

      const result = await verification.confirmCode(sentTo || email, value);
      if (!result.ok) {
        setCodeError(messageFor(result.error));
        if (result.error === "expired" || result.error === "no_code" || result.error === "too_many_attempts") {
          setSecondsLeft(0);
          setCode("");
        }
        return;
      }
      set({ email: normalizeEmail(sentTo || email), emailVerified: true });
      setStage("verified");
    } finally {
      verifyingRef.current = false;
      setVerifying(false);
    }
  }

  function changeEmail() {
    setStage("email");
    setCode("");
    setCodeError("");
    setDemoCode(null);
    setSecondsLeft(0);
  }

  if (demoAccount) {
    return (
      <View style={styles.wrap}>
        <Text style={typography.h2}>{t("onboarding.emailTitle")}</Text>
        <Text style={typography.caption}>{t("onboarding.signedInAs")}</Text>
        <View style={styles.field}>
          <Text style={styles.label}>{t("auth.emailLabel")}</Text>
          <Input value={sessionEmail} editable={false} keyboardType="email-address" autoCapitalize="none" />
          <View style={styles.verified}>
            <Text style={styles.verifiedText}>{t("profile.verified")} · {sessionEmail}</Text>
          </View>
        </View>
        <View style={{ flex: 1 }} />
        <View style={styles.row}>
          <Button title={t("onboarding.back")} onPress={back} variant="ghost" style={{ flex: 1 }} />
          <Button
            title={t("onboarding.next")}
            onPress={() => {
              set({ email: sessionEmail, emailVerified: true });
              next();
            }}
            style={{ flex: 2 }}
          />
        </View>
      </View>
    );
  }

  if (stage === "verified") {
    return (
      <View style={styles.wrap}>
        <View style={styles.successBubble}>
          <Ionicons name="checkmark" size={32} color={colors.white} />
        </View>
        <Text style={[typography.h2, styles.center]}>{t("verify.verifiedTitle")}</Text>
        <Text style={[typography.caption, styles.center]}>{t("verify.verifiedBody", { email: sentTo || email })}</Text>
        <View style={{ flex: 1 }} />
        <Button title={t("verify.continue")} onPress={next} />
      </View>
    );
  }

  if (stage === "code") {
    return (
      <View style={styles.wrap}>
        <View style={styles.head}>
          <View style={styles.iconBubble}>
            <Ionicons name="mail-open-outline" size={22} color={colors.primary} />
          </View>
          <Text style={[typography.h2, styles.center]}>{t("verify.codeTitle", { email: sentTo })}</Text>
          <Text style={[typography.caption, styles.center]}>{t("verify.codeHint")}</Text>
        </View>

        <CodeInput
          value={code}
          onChangeText={(value) => {
            setCode(value);
            if (codeError) setCodeError("");
          }}
          onComplete={(value) => void submitCode(value)}
          error={Boolean(codeError)}
          editable={!verifying}
          autoFocus
          accessibilityLabel={t("verify.digitsLabel")}
        />

        {codeError ? <Text style={[styles.error, styles.center]}>{codeError}</Text> : null}
        {verifying ? <Text style={[styles.hint, styles.center]}>{t("verify.verifying")}</Text> : null}

        <View style={styles.resendRow}>
          {secondsLeft > 0 ? (
            <Text style={styles.resendOff}>{t("verify.resendIn", { time: formatResendCountdown(secondsLeft) })}</Text>
          ) : (
            <Pressable
              onPress={() => void sendCode()}
              disabled={sending}
              accessibilityRole="button"
              accessibilityLabel={t("verify.resend")}
            >
              <Text style={[styles.resend, sending && styles.resendOff]}>
                {sending ? t("verify.sending") : t("verify.resend")}
              </Text>
            </Pressable>
          )}
        </View>

        {__DEV__ && demoCode ? (
          <View style={styles.demoBox}>
            <Ionicons name="flask-outline" size={16} color={colors.primary} />
            <Text style={styles.demoText}>{t("verify.demoCode", { code: demoCode })}</Text>
          </View>
        ) : null}

        <Text style={[styles.hint, styles.center]}>{t("verify.spamHint")}</Text>
        <Text style={[typography.caption, styles.center]}>{isDemoMode ? t("verify.demoIntro") : ""}</Text>

        <Pressable onPress={changeEmail} accessibilityRole="button">
          <Text style={styles.link}>{t("verify.changeEmail")}</Text>
        </Pressable>

        <View style={{ flex: 1 }} />
        <Button title={t("onboarding.back")} onPress={back} variant="ghost" />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={typography.h2}>{t("verify.emailTitle")}</Text>
      <Text style={typography.caption}>{t("verify.emailSubtitle")}</Text>
      <View style={styles.field}>
        <Text style={styles.label}>{t("auth.emailLabel")}</Text>
        <Input
          value={email}
          onChangeText={(value) => {
            set({ email: value, emailVerified: false });
            if (emailError) setEmailError("");
          }}
          placeholder={t("auth.emailPlaceholder")}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          onSubmitEditing={() => void sendCode()}
        />
        {emailError ? <Text style={styles.error}>{emailError}</Text> : null}
      </View>
      <Button
        title={t("verify.sendCode")}
        onPress={() => void sendCode()}
        loading={sending}
        disabled={email.trim().length < 5}
      />
      <Text style={styles.hint}>{isDemoMode ? t("verify.demoIntro") : t("auth.useUlab")}</Text>
      <View style={{ flex: 1 }} />
      <Button title={t("onboarding.back")} onPress={back} variant="ghost" />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: spacing.md },
  row: { flexDirection: "row", gap: spacing.md },
  field: { gap: spacing.xs },
  head: { gap: spacing.xs, alignItems: "center" },
  center: { textAlign: "center" },
  label: { fontSize: 13, fontWeight: "800", color: colors.text },
  error: { fontSize: 13, fontWeight: "700", color: colors.danger },
  hint: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  link: { fontSize: 14, fontWeight: "800", color: colors.primary, textAlign: "center", paddingVertical: spacing.xs },
  verified: { alignSelf: "flex-start", backgroundColor: colors.successSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  verifiedText: { fontSize: 11, fontWeight: "800", color: colors.success },
  iconBubble: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xs,
  },
  successBubble: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.success,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginTop: spacing.xl,
  },
  resendRow: { alignItems: "center", paddingVertical: spacing.xs },
  resend: { fontSize: 15, fontWeight: "800", color: colors.primary, paddingVertical: spacing.xs },
  resendOff: { fontSize: 14, fontWeight: "700", color: colors.textMuted, paddingVertical: spacing.xs },
  demoBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  demoText: { flex: 1, fontSize: 13, fontWeight: "700", color: colors.primary },
});
