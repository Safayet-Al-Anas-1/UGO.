import React from "react";
import { View, StyleSheet } from "react-native";
import { colors, radius } from "@/constants/theme";

export function ProgressBar({ step, total }: { step: number; total: number }) {
  const pct = ((step + 1) / total) * 100;
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${pct}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, backgroundColor: colors.border, borderRadius: radius.full, overflow: "hidden" },
  fill: { height: 6, backgroundColor: colors.primary, borderRadius: radius.full },
});
