import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { AuthError } from "@supabase/supabase-js";
import { useRouter } from "expo-router";
import { Button } from "@/components/Button";
import { CodeInput } from "@/components/CodeInput";
import { classifyAuthError, retryAfterSeconds } from "@/lib/authErrors";
import {
  FULL_NAME_KEY,
  ID_BACK_KEY,
  ID_FRONT_KEY,
  ONBOARDING_COMPLETED_KEY,
  ONBOARDING_STEP_KEY,
  PHONE_KEY,
  getFreshUser,
  isOnboardedUser,
  metadataStep,
  metadataString,
} from "@/lib/onboarding";
import { loadProfile } from "@/lib/profile";
import { isDemoMode, supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/authStore";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { colors, spacing, typography, useThemedStyles } from "@/constants/theme";
import { InlineError, InlineNotice, StepLayout } from "./StepLayout";

const CODE_LENGTH = 6;
const RESEND_SECONDS = 60;

type ResendWithEmail = (params: { type: string; email: string }) => Promise<{ error: AuthError | null }>;

function unsupportedResendType(error: AuthError | null): boolean {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("unsupported") || message.includes("invalid type") || message.includes("resend type");
}

/**
 * Step 2 of 6: the 6-digit code from the email. verifyOtp returns the one
 * session every later authenticated write uses.
 */
export function CodeStep() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const email = useOnboardingStore((s) => s.email);
  const otpSentAt = useOnboardingStore((s) => s.otpSentAt);
  const setDraft = useOnboardingStore((s) => s.set);
  const setSession = useAuthStore((s) => s.setSession);
  const setOnboardingCompleted = useAuthStore((s) => s.setOnboardingCompleted);

  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const verifying = useRef(false);

  useEffect(() => {
    if (!otpSentAt) {
      setSecondsLeft(0);
      return;
    }
    const elapsed = Math.floor((Date.now() - otpSentAt) / 1000);
    setSecondsLeft(Math.max(0, RESEND_SECONDS - elapsed));
  }, [otpSentAt]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  async function finishVerification(value: string) {
    if (verifying.current || busy) return;
    if (value.length !== CODE_LENGTH) {
      setError(t("join.enterSixDigits"));
      return;
    }

    verifying.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email,
        token: value,
        type: "email",
      });

      if (verifyError) {
        const kind = classifyAuthError(verifyError);
        if (kind === "rate_limited") {
          const wait = retryAfterSeconds(verifyError);
          setNotice(wait ? t("join.rateWait", { time: `${wait}s` }) : t("join.rateNeutral"));
          if (wait) setSecondsLeft(wait);
        } else if (kind === "network") {
          setError(t("auth.networkError"));
        } else {
          setError(t("join.wrongCode"));
        }
        setCode("");
        return;
      }

      let session = data.session;
      if (!session) {
        const stored = await supabase.auth.getSession();
        session = stored.data.session;
      }
      if (!session) {
        setError(t("auth.networkError"));
        return;
      }

      setSession(session);

      let user = session.user;
      try {
        user = await getFreshUser();
      } catch {
        // The session from verifyOtp is still valid; the next screen re-checks.
      }

      const profile = await loadProfile(user.id);

      if (isOnboardedUser(user, profile)) {
        // An existing student signing in with a code goes straight home.
        await supabase.auth
          .updateUser({ data: { [ONBOARDING_COMPLETED_KEY]: true } })
          .catch(() => undefined);
        setOnboardingCompleted(true);
        router.replace("/(tabs)");
        return;
      }

      // A new account, or an unfinished one: continue where it left off.
      const resume = Math.max(2, metadataStep(user));
      const name =
        metadataString(user, FULL_NAME_KEY) ||
        [profile?.first_name, profile?.middle_name, profile?.last_name].filter(Boolean).join(" ");
      const phone = metadataString(user, PHONE_KEY) || profile?.phone || "";

      setOnboardingCompleted(false);
      await supabase.auth
        .updateUser({
          data: {
            [ONBOARDING_COMPLETED_KEY]: false,
            [ONBOARDING_STEP_KEY]: resume,
          },
        })
        .catch(() => undefined);

      setDraft({
        step: resume,
        email: user.email ?? email,
        fullName: name,
        phone,
        otpSentAt: 0,
        idFrontPath: metadataString(user, ID_FRONT_KEY) || null,
        idBackPath: metadataString(user, ID_BACK_KEY) || null,
      });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("auth.networkError"));
    } finally {
      verifying.current = false;
      setBusy(false);
    }
  }

  async function resend() {
    if (resending || busy || secondsLeft > 0) return;
    setResending(true);
    setError("");
    setNotice("");

    try {
      // Passwordless codes are resent with this call. If the project rejects
      // the "email" resend type, sending a fresh OTP is the equivalent action.
      const resendWithEmail = supabase.auth.resend as unknown as ResendWithEmail;
      let { error: resendError } = await resendWithEmail({ type: "email", email });

      if (resendError && unsupportedResendType(resendError)) {
        const retry = await supabase.auth.signInWithOtp({
          email,
          options: { shouldCreateUser: true },
        });
        resendError = retry.error;
      }

      if (resendError) {
        const kind = classifyAuthError(resendError);
        if (kind === "rate_limited") {
          const wait = retryAfterSeconds(resendError);
          setNotice(wait ? t("join.rateWait", { time: `${wait}s` }) : t("join.rateNeutral"));
          if (wait) setSecondsLeft(wait);
        } else if (kind === "network") {
          setError(t("auth.networkError"));
        } else {
          setError(resendError.message || t("auth.sendFailed"));
        }
        return;
      }

      setCode("");
      setDraft({ otpSentAt: Date.now() });
      setSecondsLeft(RESEND_SECONDS);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("auth.sendFailed"));
    } finally {
      setResending(false);
    }
  }

  function changeEmail() {
    if (busy || resending) return;
    setDraft({ step: 0, otpSentAt: 0 });
  }

  return (
    <StepLayout
      title={t("join.codeTitle")}
      subtitle={t("join.codeSubtitle", { email })}
      footer={
        <>
          <Button
            title={busy ? t("join.verifying") : t("join.verify")}
            onPress={() => void finishVerification(code)}
            loading={busy}
            disabled={code.length !== CODE_LENGTH || resending}
          />
          <Pressable
            onPress={changeEmail}
            disabled={busy || resending}
            accessibilityRole="button"
            accessibilityLabel={t("join.changeEmail")}
            style={styles.linkWrap}
          >
            <Text style={[styles.link, (busy || resending) && styles.linkDisabled]}>
              {t("join.changeEmail")}
            </Text>
          </Pressable>
        </>
      }
    >
      <CodeInput
        value={code}
        onChangeText={(value) => {
          setCode(value);
          if (error) setError("");
          if (notice) setNotice("");
        }}
        onComplete={(value) => void finishVerification(value)}
        length={CODE_LENGTH}
        error={Boolean(error)}
        editable={!busy && !resending}
        autoFocus
        accessibilityLabel={t("join.codeLabel")}
      />

      <InlineError message={error} />
      <InlineNotice message={notice} />
      {busy ? <Text style={styles.hint}>{t("join.verifying")}</Text> : null}

      <View style={styles.resendRow}>
        {secondsLeft > 0 ? (
          <Text style={styles.resendOff}>{t("join.resendIn", { time: `${secondsLeft}s` })}</Text>
        ) : (
          <Pressable
            onPress={() => void resend()}
            disabled={resending || busy}
            accessibilityRole="button"
            accessibilityLabel={t("join.resend")}
          >
            <Text style={[styles.resend, (resending || busy) && styles.resendOff]}>
              {resending ? t("join.resending") : t("join.resend")}
            </Text>
          </Pressable>
        )}
      </View>

      <Text style={styles.hint}>{t("join.spamHint")}</Text>
      {isDemoMode ? <Text style={styles.hint}>{t("verify.demoIntro")}</Text> : null}
    </StepLayout>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    hint: { fontSize: 12, lineHeight: 17, color: colors.textMuted, textAlign: "center" },
    linkWrap: { alignItems: "center", paddingVertical: spacing.xs },
    link: { fontSize: 14, fontWeight: "800", color: colors.primary },
    linkDisabled: { color: colors.textMuted },
    resendRow: { alignItems: "center" },
    resend: { fontSize: 15, fontWeight: "800", color: colors.primary, paddingVertical: spacing.sm },
    resendOff: { fontSize: 14, color: colors.textMuted, paddingVertical: spacing.sm },
  });
