import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";

/**
 * The Back control shown at the top-left of every sign-in and account-creation
 * step. The arrow is an inline SVG (no icon font), 18px inside a 32px disc.
 *
 * It is a 44px-tall pill with an arrow and the word "Back" (never icon-only), on
 * a raised surface so it reads clearly on both the light and the dark theme.
 */
export function StepBackButton({ onPress, label }: { onPress: () => void; label?: string }) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const text = label ?? t("common.back");
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={text}
      hitSlop={6}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <View style={styles.arrow}>
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
          <Path
            d="M19 12H5M11 18l-6-6 6-6"
            stroke={colors.text}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </View>
      <Text style={styles.label}>{text}</Text>
    </Pressable>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    button: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      minHeight: 44,
      paddingLeft: 6,
      paddingRight: spacing.lg,
      borderRadius: radius.full,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.borderStrong,
    },
    pressed: { opacity: 0.75 },
    arrow: {
      width: 32,
      height: 32,
      borderRadius: radius.full,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
    },
    label: { fontSize: 15, fontWeight: "800", color: colors.text },
  });
