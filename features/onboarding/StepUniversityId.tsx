import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { Input } from "@/components/Input";
import { Button } from "@/components/Button";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { spacing, typography } from "@/constants/theme";

export function StepUniversityId() {
  const { universityId, set, next, back } = useOnboardingStore();
  const t = useT();
  const valid = universityId.trim().length >= 4;
  return (
    <View style={styles.wrap}>
      <Text style={typography.h2}>{t("onboarding.idTitle")}</Text>
      <Text style={typography.caption}>{t("onboarding.idSubtitle")}</Text>
      <Input value={universityId} onChangeText={(v) => set({ universityId: v })} placeholder="e.g. 211011234" keyboardType="numeric" />
      <View style={{ flex: 1 }} />
      <View style={styles.row}>
        <Button title={t("onboarding.back")} onPress={back} variant="ghost" style={{ flex: 1 }} />
        <Button title={t("onboarding.next")} onPress={next} disabled={!valid} style={{ flex: 2 }} />
      </View>
    </View>
  );
}
const styles = StyleSheet.create({ wrap: { flex: 1, gap: spacing.md }, row: { flexDirection: "row", gap: spacing.md } });
