import React from "react";
import { Pressable, Text, ActivityIndicator, StyleProp, ViewStyle, StyleSheet } from "react-native";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";

type Variant = "primary" | "secondary" | "ghost" | "danger";

interface Props {
  title: string;
  onPress: () => void;
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

const bg: Record<Variant, string> = {
  // Filled buttons stay brand blue in both themes.
  primary: colors.primarySolid, secondary: colors.accent, ghost: colors.surfaceAlt, danger: colors.danger,
};

export function Button({ title, onPress, variant = "primary", loading, disabled, style }: Props) {
  const styles = useThemedStyles(makeStyles);
  const lightText = variant === "primary" || variant === "danger";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.base, { backgroundColor: bg[variant], opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }, style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={lightText ? colors.white : colors.text} />
      ) : (
        <Text style={[styles.label, { color: lightText ? colors.white : colors.text }]}>{title}</Text>
      )}
    </Pressable>
  );
}

const makeStyles = () => StyleSheet.create({
  base: { height: 56, borderRadius: radius.lg, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl },
  label: { fontSize: 17, fontWeight: "700" },
});
