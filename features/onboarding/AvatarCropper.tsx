import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Button } from "@/components/Button";
import { useT } from "@/i18n";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";

export type CroppedImage = { uri: string; blob?: Blob };

export type AvatarCropperProps = {
  imageUri: string;
  onCancel: () => void;
  onCropped: (image: CroppedImage) => void;
};

/**
 * Native fallback. The system picker already crops to a 1:1 square here, so the
 * student confirms the circular preview; the pinch editor is the web build.
 */
export function AvatarCropper({ imageUri, onCancel, onCropped }: AvatarCropperProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{t("join.avatarTitle")}</Text>
      <Text style={styles.hint}>{t("join.cropHint")}</Text>

      <View style={styles.circle}>
        <Image source={{ uri: imageUri }} style={styles.image} contentFit="cover" />
      </View>

      <View style={styles.actions}>
        <Button title={t("join.usePhoto")} onPress={() => onCropped({ uri: imageUri })} />
        <Button title={t("join.chooseAnother")} onPress={onCancel} variant="secondary" />
      </View>
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    wrap: { flex: 1, gap: spacing.md },
    title: { fontSize: 22, fontWeight: "700", color: colors.text, textAlign: "center" },
    hint: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
    circle: {
      alignSelf: "center",
      width: 280,
      height: 280,
      maxWidth: "100%",
      borderRadius: radius.full,
      overflow: "hidden",
      backgroundColor: colors.surfaceAlt,
    },
    image: { width: "100%", height: "100%" },
    actions: { gap: spacing.sm, marginTop: "auto" },
  });
