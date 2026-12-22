import React from "react";
import { TextInput, StyleSheet, TextInputProps } from "react-native";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";

export function Input({ style, ...props }: TextInputProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <TextInput
      placeholderTextColor={colors.textMuted}
      style={[styles.input, style]}
      {...props}
    />
  );
}

const makeStyles = () => StyleSheet.create({
  input: {
    height: 56, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing.lg, fontSize: 16, color: colors.text, backgroundColor: colors.surface,
  },
});
