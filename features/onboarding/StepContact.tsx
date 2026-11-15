import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { Input } from "@/components/Input";
import { Button } from "@/components/Button";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { isValidPhone } from "@/lib/phone";
import { useT } from "@/i18n";
import { spacing, typography } from "@/constants/theme";

export function StepContact() {
  const { phone, address, set, next, back } = useOnboardingStore();
  const t = useT();
  const phoneValid = isValidPhone(phone);
  const addressValid = address.trim().length >= 4;
  const valid = phoneValid && addressValid;

  return (
    <View style={styles.wrap}>
      <Text style={typography.h2}>{t("onboarding.contactTitle")}</Text>
      <Text style={typography.caption}>{t("onboarding.contactSubtitle")}</Text>
      <Input
        value={phone}
        onChangeText={(v) => set({ phone: v })}
        placeholder={t("onboarding.phoneHint")}
        keyboardType="phone-pad"
        autoComplete="tel"
      />
      <Input
        value={address}
        onChangeText={(v) => set({ address: v })}
        placeholder={t("onboarding.addressPlaceholder")}
        autoComplete="street-address"
      />
      {phone.length > 0 && !phoneValid ? <Text style={styles.warn}>{t("onboarding.phoneInvalid")}</Text> : null}
      <View style={{ flex: 1 }} />
      <View style={styles.row}>
        <Button title={t("onboarding.back")} onPress={back} variant="ghost" style={{ flex: 1 }} />
        <Button title={t("onboarding.next")} onPress={next} disabled={!valid} style={{ flex: 2 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: spacing.md },
  row: { flexDirection: "row", gap: spacing.md },
  warn: { ...typography.caption, color: "#DC2626" },
});
