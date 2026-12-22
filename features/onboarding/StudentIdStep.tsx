import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { getFreshUser, saveOnboardingStep } from "@/lib/onboarding";
import { supabase } from "@/lib/supabase";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { InlineError, StepLayout } from "./StepLayout";

const ID_PATTERN = /^[A-Za-z0-9-]{3,20}$/;

/** Step 4 of 6: the student ID number, stored and checked for uniqueness. */
export function StudentIdStep() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const setDraft = useOnboardingStore((s) => s.set);

  const [studentId, setStudentId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    setError("");

    const clean = studentId.trim();
    if (!clean) {
      setError(t("join.studentIdRequired"));
      return;
    }
    if (!ID_PATTERN.test(clean)) {
      setError(t("join.studentIdInvalid"));
      return;
    }

    setBusy(true);
    try {
      const user = await getFreshUser();

      // Uniqueness check before writing, so the student gets a clear message
      // instead of a database error.
      const { data: existing, error: lookupError } = await supabase
        .from("profiles")
        .select("id")
        .eq("university_id", clean)
        .neq("id", user.id)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (existing) {
        setError(t("join.studentIdTaken"));
        return;
      }

      const { error: profileError } = await supabase
        .from("profiles")
        .update({ university_id: clean })
        .eq("id", user.id);
      if (profileError) {
        if (/unique/i.test(profileError.message)) {
          setError(t("join.studentIdTaken"));
          return;
        }
        throw profileError;
      }

      const { error: authError } = await supabase.auth.updateUser({
        data: { university_id: clean, onboarding_step: 4 },
      });
      if (authError) throw authError;

      await saveOnboardingStep(4);
      setDraft({ step: 4 });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <StepLayout
      title={t("join.idTitle")}
      subtitle={t("join.idSubtitle")}
      footer={
        <Button
          title={busy ? t("join.saving") : t("join.continue")}
          onPress={() => void save()}
          loading={busy}
          disabled={!studentId.trim()}
        />
      }
    >
      <View style={styles.field}>
        <Text style={styles.label}>{t("join.studentId")}</Text>
        <Input
          value={studentId}
          onChangeText={(value) => {
            setStudentId(value);
            if (error) setError("");
          }}
          placeholder={t("join.studentIdPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!busy}
          returnKeyType="go"
          onSubmitEditing={() => void save()}
        />
      </View>

      <InlineError message={error} />
    </StepLayout>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    field: { gap: spacing.xs },
    label: { fontSize: 13, fontWeight: "800", color: colors.text },
  });
