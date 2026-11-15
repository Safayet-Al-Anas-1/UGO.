import React from "react";
import { View, Text, Image, StyleSheet } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Button } from "@/components/Button";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { colors, spacing, typography, radius } from "@/constants/theme";

export function StepIdCard() {
  const { idCardUri, set, next, back } = useOnboardingStore();
  const t = useT();

  async function capture(source: "camera" | "library") {
    const opts = { mediaTypes: ["images"] as ImagePicker.MediaType[], allowsEditing: true, aspect: [16, 10] as [number, number] };
    const res = source === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!res.canceled && res.assets[0]) set({ idCardUri: res.assets[0].uri });
  }

  return (
    <View style={styles.wrap}>
      <Text style={typography.h2}>{t("onboarding.idCardTitle")}</Text>
      <Text style={typography.caption}>{t("onboarding.idCardSubtitle")}</Text>
      <View style={styles.guide}>
        {idCardUri ? <Image source={{ uri: idCardUri }} style={styles.img} /> : <Text style={styles.hint}>{t("onboarding.alignCard")}</Text>}
      </View>
      <Button title={t("onboarding.takePhoto")} onPress={() => capture("camera")} />
      <Button title={t("onboarding.useGallery")} onPress={() => capture("library")} variant="secondary" />
      <View style={{ flex: 1 }} />
      <View style={styles.row}>
        <Button title={t("onboarding.back")} onPress={back} variant="ghost" style={{ flex: 1 }} />
        <Button title={t("onboarding.next")} onPress={next} disabled={!idCardUri} style={{ flex: 2 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: spacing.md },
  guide: { height: 220, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.secondary, borderStyle: "dashed", alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: colors.surface },
  img: { width: "100%", height: "100%" },
  hint: { ...typography.caption },
  row: { flexDirection: "row", gap: spacing.md },
});