import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { Input } from "@/components/Input";
import { Button } from "@/components/Button";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { spacing, typography } from "@/constants/theme";

export function StepName() {
  const { firstName, middleName, lastName, set, next, back } = useOnboardingStore();
  const t = useT();
  const valid = Boolean(firstName.trim() && lastName.trim());
  return (
    <View style={styles.wrap}>
      <Text style={typography.h2}>{t("onboarding.nameTitle")}</Text>
      <Input value={firstName} onChangeText={(v) => set({ firstName: v })} placeholder={t("onboarding.firstName")} />
      <Input value={middleName} onChangeText={(v) => set({ middleName: v })} placeholder={t("onboarding.middleName")} />
      <Input value={lastName} onChangeText={(v) => set({ lastName: v })} placeholder={t("onboarding.lastName")} />
      <View style={{ flex: 1 }} />
      <View style={styles.row}>
        <Button title={t("onboarding.back")} onPress={back} variant="ghost" style={{ flex: 1 }} />
        <Button title={t("onboarding.next")} onPress={next} disabled={!valid} style={{ flex: 2 }} />
      </View>
    </View>
  );
}
const styles = StyleSheet.create({ wrap: { flex: 1, gap: spacing.md }, row: { flexDirection: "row", gap: spacing.md } });
