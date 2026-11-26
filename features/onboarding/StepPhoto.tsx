import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Button } from "@/components/Button";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { colors, spacing, typography, radius } from "@/constants/theme";

export function StepPhoto() {
  const { avatarUri, set, next } = useOnboardingStore();
  const t = useT();

  async function pick() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1] });
    if (!res.canceled && res.assets[0]) set({ avatarUri: res.assets[0].uri });
  }

  return (
    <View style={styles.wrap}>
      <Text style={typography.h2}>{t("onboarding.photoTitle")}</Text>
      <Text style={typography.caption}>{t("onboarding.photoSubtitle")}</Text>
      <View style={styles.avatar}>
        {avatarUri ? <Image source={{ uri: avatarUri }} style={styles.img} /> : <Text style={styles.placeholder}>📷</Text>}
      </View>
      <Button title={t("onboarding.useGallery")} onPress={pick} variant="secondary" />
      <Button title={t("onboarding.skip")} onPress={next} variant="ghost" />
      {avatarUri && <Button title={t("onboarding.next")} onPress={next} />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: spacing.md },
  avatar: { width: 140, height: 140, borderRadius: radius.full, backgroundColor: colors.surface, alignSelf: "center", alignItems: "center", justifyContent: "center", marginVertical: spacing.lg },
  img: { width: 140, height: 140, borderRadius: radius.full },
  placeholder: { fontSize: 40 },
});