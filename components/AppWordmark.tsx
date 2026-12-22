import React from "react";
import { Text, TextStyle, StyleProp } from "react-native";
import { colors, useTheme } from "@/constants/theme";

/**
 * The one text wordmark for the whole app: "ULAB" in brand yellow, "GO!" in
 * brand sky blue, same heavy weight and tight letter-spacing everywhere.
 *
 * Use this instead of writing the name out by hand — it is the single place the
 * wordmark's colours, weight and spacing live. The app icon, favicon and
 * apple-touch-icon intentionally still carry the older "ugo!" artwork.
 */
export function AppWordmark({ size = 32, style }: { size?: number; style?: StyleProp<TextStyle> }) {
  useTheme();
  return (
    <Text
      style={[{ fontSize: size, fontWeight: "800", letterSpacing: -1 }, style]}
      accessibilityRole="header"
      accessibilityLabel="ULAB GO!"
    >
      <Text style={{ color: colors.brandYellow }}>ULAB</Text>
      <Text style={{ color: colors.brandSky }}> GO!</Text>
    </Text>
  );
}
