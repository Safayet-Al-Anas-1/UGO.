import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { CodeInput } from "@/components/CodeInput";
import { PasswordInput } from "@/components/PasswordInput";
import { AuthCard, AuthField, AuthLink } from "@/components/AuthCard";
import { toast } from "@/stores/toastStore";
import { supabase } from "@/lib/supabase";
import { isUlabEmail } from "@/lib/email";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { CODE_LENGTH, sendResetCode, verifyEmailCode } from "@/lib/emailCode";
import { resetPasswordWithPhone } from "@/lib/passwordReset";
import { useT } from "@/i18n";
import { colors, spacing, typography, useThemedStyles } from "@/constants/theme";

const MIN_PASSWORD = 8;

type Stage = "email" | "code" | "phone" | "password";

/**
 * "Forgot password?" in four steps: the @ulab.edu.bd email, the 6-digit code
 * Supabase emails, the phone number on the account, then the new password.
 *
 * Step 3 and 4 need a server: the `reset-password` Edge Function compares the
 * phone with the profile and writes the password with the admin API. The app
 * never changes a password by itself.
 */
export default function ForgotPassword() {
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const t = useT();

  const [stage, setStage] = useState<Stage>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  /** The number is typed without +880; this is the full stored form. */
  const fullPhone = isValidPhone(phone) ? normalizePhone(phone) : "";

  function backToLogin() {
    if (router.canGoBack()) router.back();
    else router.replace("/(auth)/login");
  }

  async function sendCode() {
    if (busy) return;
    setError("");
    const address = email.trim().toLowerCase();
    if (!isUlabEmail(address)) {
      setError(t("auth.ulabOnly"));
      return;
    }
    setBusy(true);
    try {
      const sent = await sendResetCode(address);
      if (!sent.ok) {
        setError(sent.error.message || t("auth.sendFailed"));
        return;
      }
      setEmail(address);
      setCode("");
      setStage("code");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  async function checkCode(value = code) {
    if (busy || value.length !== CODE_LENGTH) return;
    setError("");
    setBusy(true);
    try {
      const checked = await verifyEmailCode(email, value);
      if (!checked.ok) {
        setError(checked.error.message || t("verify.incorrect"));
        setCode("");
        return;
      }
      setPhone("");
      setStage("phone");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  function checkPhone() {
    setError("");
    if (!isValidPhone(phone)) {
      setError(t("onboarding.phoneInvalid"));
      return;
    }
    setPassword("");
    setConfirm("");
    setStage("password");
  }

  async function savePassword() {
    if (busy) return;
    setError("");
    if (password.length < MIN_PASSWORD) return setError(t("onboarding.passwordTooShort"));
    if (password !== confirm) return setError(t("onboarding.passwordMismatch"));

    setBusy(true);
    try {
      const result = await resetPasswordWithPhone(fullPhone, password);
      switch (result.status) {
        case "ok":
          // The server ended every session of the account, so this one goes too.
          await supabase.auth.signOut();
          toast(t("auth.passwordChanged"), "success");
          router.replace("/(auth)/login");
          return;
        case "weak_password":
          setError(t("onboarding.passwordTooShort"));
          return;
        case "rate_limited":
          setError(t("auth.loginWait", { s: result.retryAfter }));
          return;
        case "invalid":
          setError(t("auth.forgotGeneric"));
          return;
        default:
          setError(t("auth.forgotResetFailed"));
      }
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  if (stage === "code") {
    return (
      <AuthCard title={t("auth.forgotCodeTitle")} onBack={() => setStage("email")}>
        <Text style={typography.caption}>{t("auth.codeSentTo", { email })}</Text>

        <CodeInput
          value={code}
          onChangeText={(value) => {
            setCode(value);
            if (error) setError("");
          }}
          onComplete={(value) => void checkCode(value)}
          length={CODE_LENGTH}
          error={Boolean(error)}
          editable={!busy}
          autoFocus
          accessibilityLabel={t("auth.signupCodeLabel")}
        />

        {error ? (
          <View style={styles.errorRow}>
            <Icon name="alert-circle-outline" size={16} color={colors.danger} />
            <Text style={styles.error}>{error}</Text>
          </View>
        ) : null}

        <Button title={t("auth.verify")} onPress={() => void checkCode()} loading={busy} />
        <AuthLink label={t("auth.changeEmail")} onPress={() => setStage("email")} tone="small" />
      </AuthCard>
    );
  }

  if (stage === "phone") {
    return (
      <AuthCard title={t("auth.forgotPhoneTitle")} onBack={() => setStage("code")}>
        <Text style={typography.caption}>{t("auth.forgotPhoneIntro")}</Text>

        <AuthField label={t("auth.phone")}>
          <View style={styles.phoneRow}>
            <View style={styles.prefix}>
              <Text style={styles.prefixText}>+880</Text>
            </View>
            <View style={styles.phoneField}>
              <Input
                value={phone}
                onChangeText={(value) => {
                  setPhone(value.replace(/[^\d]/g, ""));
                  if (error) setError("");
                }}
                placeholder={t("auth.phoneLocalPlaceholder")}
                keyboardType="phone-pad"
                autoComplete="tel"
                onSubmitEditing={checkPhone}
              />
            </View>
          </View>
        </AuthField>

        {error ? (
          <View style={styles.errorRow}>
            <Icon name="alert-circle-outline" size={16} color={colors.danger} />
            <Text style={styles.error}>{error}</Text>
          </View>
        ) : null}

        <Button title={t("auth.continue")} onPress={checkPhone} loading={busy} />
      </AuthCard>
    );
  }

  if (stage === "password") {
    return (
      <AuthCard title={t("auth.newPassword")} onBack={() => setStage("phone")}>
        <Text style={typography.caption}>{t("auth.forgotNewPasswordIntro")}</Text>
        <AuthField label={t("auth.newPassword")} hint={t("onboarding.passwordHint")}>
          <PasswordInput
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              if (error) setError("");
            }}
            placeholder={t("auth.newPassword")}
            autoComplete="new-password"
          />
        </AuthField>
        <AuthField label={t("auth.confirmPassword")}>
          <PasswordInput
            value={confirm}
            onChangeText={(value) => {
              setConfirm(value);
              if (error) setError("");
            }}
            placeholder={t("auth.confirmPassword")}
            autoComplete="new-password"
          />
        </AuthField>
        {error ? (
          <View style={styles.errorRow}>
            <Icon name="alert-circle-outline" size={16} color={colors.danger} />
            <Text style={styles.error}>{error}</Text>
          </View>
        ) : null}
        <Button title={t("auth.savePassword")} onPress={() => void savePassword()} loading={busy} />
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t("auth.forgotTitle")} onBack={backToLogin}>
      <Text style={typography.caption}>{t("auth.forgotEmailIntro")}</Text>

      <AuthField label={t("auth.email")}>
        <Input
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            if (error) setError("");
          }}
          placeholder={t("auth.emailPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          onSubmitEditing={() => void sendCode()}
        />
      </AuthField>

      {error ? (
        <View style={styles.errorRow}>
          <Icon name="alert-circle-outline" size={16} color={colors.danger} />
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : null}

      <Button title={t("auth.sendOtp")} onPress={() => void sendCode()} loading={busy} />
    </AuthCard>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    phoneRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
    prefix: {
      height: 56,
      paddingHorizontal: spacing.md,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    prefixText: { fontSize: 15, fontWeight: "800", color: colors.text },
    phoneField: { flex: 1 },
    errorRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.xs },
    error: { flex: 1, fontSize: 13, fontWeight: "700", color: colors.danger, textAlign: "left" },
  });
