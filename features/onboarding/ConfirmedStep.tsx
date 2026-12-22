import React, { useEffect, useRef, useState } from "react";
import { Animated, Platform, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { saveOnboardingStep } from "@/lib/onboarding";
import { formatPhone } from "@/lib/phone";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { colors, radius, spacing, typography, useThemedStyles } from "@/constants/theme";
import { InlineError, StepLayout } from "./StepLayout";

/** Step 5 of 6: the account is confirmed, with a short summary and one action. */
export function ConfirmedStep() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const email = useOnboardingStore((s) => s.email);
  const phone = useOnboardingStore((s) => s.phone);
  const setDraft = useOnboardingStore((s) => s.set);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scale = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, {
        toValue: 1,
        friction: 5,
        tension: 80,
        useNativeDriver: Platform.OS !== "web",
      }),
      Animated.timing(fade, {
        toValue: 1,
        duration: 450,
        useNativeDriver: Platform.OS !== "web",
      }),
    ]).start();
  }, [fade, scale]);

  async function next() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await saveOnboardingStep(5);
      setDraft({ step: 5 });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  const chips = [
    { icon: "mail-outline" as const, label: t("join.chipEmail"), detail: email },
    { icon: "card-outline" as const, label: t("join.chipId"), detail: "" },
    { icon: "call-outline" as const, label: t("join.chipPhone"), detail: formatPhone(phone) },
  ];

  return (
    <StepLayout
      title={t("join.confirmedTitle")}
      subtitle={t("join.confirmedSubtitle")}
      footer={
        <Button
          title={busy ? t("join.saving") : t("join.continue")}
          onPress={() => void next()}
          loading={busy}
        />
      }
    >
      <View style={styles.hero}>
        <Animated.View style={[styles.check, { transform: [{ scale }] }]}>
          <Icon name="checkmark" size={44} color={colors.white} />
        </Animated.View>
      </View>

      <Animated.View style={{ opacity: fade, gap: spacing.sm }}>
        {chips.map((chip) => (
          <View key={chip.label} style={styles.chip}>
            <View style={styles.chipIcon}>
              <Icon name={chip.icon} size={18} color={colors.primary} />
            </View>
            <View style={styles.chipBody}>
              <Text style={styles.chipLabel}>{chip.label}</Text>
              {chip.detail ? (
                <Text style={styles.chipDetail} numberOfLines={1}>
                  {chip.detail}
                </Text>
              ) : null}
            </View>
            <Icon name="checkmark-circle" size={20} color={colors.success} />
          </View>
        ))}
      </Animated.View>

      <InlineError message={error} />
    </StepLayout>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    hero: { alignItems: "center", paddingVertical: spacing.lg },
    check: {
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: colors.success,
      alignItems: "center",
      justifyContent: "center",
    },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.md,
    },
    chipIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: colors.primarySoft,
      alignItems: "center",
      justifyContent: "center",
    },
    chipBody: { flex: 1, gap: 2 },
    chipLabel: { ...typography.body, fontWeight: "800", fontSize: 14 },
    chipDetail: { fontSize: 12, color: colors.textMuted },
  });
