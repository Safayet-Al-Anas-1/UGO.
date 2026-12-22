import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { PasswordInput } from "@/components/PasswordInput";
import { classifyAuthError } from "@/lib/authErrors";
import { getFreshUser, saveOnboardingStep, splitFullName } from "@/lib/onboarding";
import { bdLocalPhone, isValidPhone, normalizePhone } from "@/lib/phone";
import { loadProfile } from "@/lib/profile";
import { supabase } from "@/lib/supabase";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { InlineError, InlineNotice, StepLayout } from "./StepLayout";

const MIN_PASSWORD = 8;
const NAME_PATTERN = /^\p{L}+(?: \p{L}+)*$/u;

function strengthOf(password: string): { score: number; key: string } {
  if (!password) return { score: 0, key: "join.strengthWeak" };
  const checks = [
    password.length >= MIN_PASSWORD,
    password.length >= 12,
    /[a-z]/.test(password) && /[A-Z]/.test(password),
    /\d/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ].filter(Boolean).length;
  const score = Math.max(1, Math.min(4, Math.ceil((checks * 4) / 5)));
  const key =
    score <= 1 ? "join.strengthWeak" : score === 2 ? "join.strengthFair" : score === 3 ? "join.strengthGood" : "join.strengthStrong";
  return { score, key };
}

/** Step 3 of 6: name, password and phone, saved with updateUser + the profile row. */
export function DetailsStep() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const phone = useOnboardingStore((s) => s.phone);
  const setDraft = useOnboardingStore((s) => s.set);

  // The name always starts empty: no stored, demo or metadata prefill.
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const localPhone = bdLocalPhone(phone).replace(/\D/g, "").slice(0, 10);
  const strength = strengthOf(password);
  const mismatched = confirm.length > 0 && confirm !== password;

  function changePhone(raw: string) {
    let digits = raw.replace(/\D/g, "");
    if (digits.startsWith("880")) digits = digits.slice(3);
    if (digits.startsWith("0")) digits = digits.slice(1);
    setDraft({ phone: digits.slice(0, 10) });
    if (error) setError("");
  }

  async function save() {
    if (busy || mismatched) return;
    setError("");
    setNotice("");

    const cleanName = name.trim();
    if (!cleanName) {
      setError(t("join.fullNameRequired"));
      return;
    }
    if (cleanName.length < 3 || !NAME_PATTERN.test(cleanName)) {
      setError(t("join.nameInvalid"));
      return;
    }
    if (password.length < MIN_PASSWORD) {
      setError(t("join.passwordTooShort"));
      return;
    }
    if (!/\d/.test(password)) {
      setError(t("join.passwordNeedsNumber"));
      return;
    }
    if (password !== confirm) {
      setError(t("join.passwordsDontMatch"));
      return;
    }
    if (!isValidPhone(localPhone)) {
      setError(t("join.phoneInvalid"));
      return;
    }

    setBusy(true);
    try {
      const user = await getFreshUser();
      const { firstName, lastName } = splitFullName(cleanName);
      const fullPhone = normalizePhone(localPhone);

      // Only the first password field is ever sent.
      const { error: authError } = await supabase.auth.updateUser({
        password,
        data: { full_name: cleanName, phone: fullPhone },
      });

      if (authError) {
        const kind = classifyAuthError(authError);
        if (kind === "rate_limited") {
          setNotice(t("join.rateNeutral"));
        } else if (kind === "network") {
          setError(t("auth.networkError"));
        } else if ((authError.message ?? "").toLowerCase().includes("password")) {
          setError(t("join.passwordTooShort"));
        } else {
          setError(authError.message || t("common.error"));
        }
        return;
      }

      const { error: profileError } = await supabase
        .from("profiles")
        .update({ first_name: firstName, last_name: lastName, phone: fullPhone })
        .eq("id", user.id);
      if (profileError) {
        setError(profileError.message);
        return;
      }

      await saveOnboardingStep(3);
      await loadProfile(user.id);
      setDraft({ fullName: cleanName, phone: fullPhone, step: 3 });
      setPassword("");
      setConfirm("");
    } catch (e) {
      if (e instanceof Error && e.message === "Not signed in") {
        setError(t("join.signedInAgain"));
      } else {
        setError(e instanceof Error && e.message ? e.message : t("common.error"));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <StepLayout
      title={t("join.detailsTitle")}
      subtitle={t("join.detailsSubtitle")}
      footer={
        <Button
          title={busy ? t("join.saving") : t("join.continue")}
          onPress={() => void save()}
          loading={busy}
          disabled={mismatched}
        />
      }
    >
      <View style={styles.field}>
        <Text style={styles.label}>{t("join.fullName")}</Text>
        <Input
          value={name}
          onChangeText={(value) => {
            setName(value);
            if (error) setError("");
          }}
          placeholder={t("join.fullNamePlaceholder")}
          autoCapitalize="words"
          autoComplete="off"
          autoCorrect={false}
          importantForAutofill="no"
          editable={!busy}
          returnKeyType="next"
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>{t("join.passwordEnter")}</Text>
        <PasswordInput
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            if (error) setError("");
          }}
          placeholder={t("join.passwordEnter")}
          autoComplete="new-password"
          textContentType="newPassword"
          editable={!busy}
        />
        <View style={styles.meterRow}>
          {[1, 2, 3, 4].map((bar) => (
            <View
              key={bar}
              style={[
                styles.meterBar,
                bar <= strength.score && {
                  backgroundColor:
                    strength.score <= 1 ? colors.danger : strength.score === 2 ? colors.warning : colors.success,
                },
              ]}
            />
          ))}
          <Text
            style={[
              styles.meterLabel,
              strength.score > 0 && {
                color:
                  strength.score <= 1 ? colors.danger : strength.score === 2 ? colors.warning : colors.success,
              },
            ]}
          >
            {strength.score > 0 ? t(strength.key) : t("join.passwordHint")}
          </Text>
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>{t("join.passwordReenter")}</Text>
        <PasswordInput
          value={confirm}
          onChangeText={(value) => {
            setConfirm(value);
            if (error) setError("");
          }}
          placeholder={t("join.passwordReenter")}
          autoComplete="new-password"
          textContentType="newPassword"
          editable={!busy}
        />
        {mismatched ? <Text style={styles.fieldError}>{t("join.passwordsDontMatch")}</Text> : null}
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>{t("join.phone")}</Text>
        <View style={styles.phoneRow}>
          <View style={styles.prefix}>
            <Text style={styles.prefixText}>+880</Text>
          </View>
          <View style={styles.phoneInput}>
            <Input
              value={localPhone}
              onChangeText={changePhone}
              placeholder={t("join.phonePlaceholder")}
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              maxLength={10}
              editable={!busy}
            />
          </View>
        </View>
        <Text style={styles.hint}>{t("join.phoneHint")}</Text>
      </View>

      <InlineError message={error} />
      <InlineNotice message={notice} />
    </StepLayout>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    field: { gap: spacing.xs },
    label: { fontSize: 13, fontWeight: "800", color: colors.text },
    fieldError: { fontSize: 12, fontWeight: "700", color: colors.danger },
    hint: { fontSize: 12, color: colors.textMuted },
    meterRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
    meterBar: {
      width: 34,
      height: 5,
      borderRadius: radius.full,
      backgroundColor: colors.border,
    },
    meterLabel: { marginLeft: spacing.xs, fontSize: 11, fontWeight: "700", color: colors.textMuted },
    phoneRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
    prefix: {
      height: 56,
      paddingHorizontal: spacing.md,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    prefixText: { fontSize: 15, fontWeight: "800", color: colors.text },
    phoneInput: { flex: 1 },
  });
