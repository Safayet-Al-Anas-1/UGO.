import React from "react";
import { Text, TextStyle, StyleProp } from "react-native";
import { colors } from "@/constants/theme";

export function Logo({ size = 32, style }: { size?: number; style?: StyleProp<TextStyle> }) {
  return (
    <Text style={[{ fontSize: size, fontWeight: "800", letterSpacing: -1 }, style]}>
      <Text style={{ color: colors.brandYellow }}>u</Text>
      <Text style={{ color: colors.brandSky }}>go</Text>
      <Text style={{ color: colors.brandYellow }}>!</Text>
    </Text>
  );
}