import React from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { Icon } from "@/components/Icon";
import { colors, radius, shadow, spacing, useThemedStyles } from "@/constants/theme";
import { useToastStore } from "@/stores/toastStore";

export function ToastHost() {
  const styles = useThemedStyles(makeStyles);
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  if (toasts.length === 0) return null;
  return (
    <View style={styles.wrap} pointerEvents="box-none">
      {toasts.map((t) => {
        const icon = t.tone === "success" ? "checkmark-circle" : t.tone === "danger" ? "alert-circle" : "information-circle";
        const fg = t.tone === "success" ? colors.success : t.tone === "danger" ? colors.danger : colors.primary;
        return (
          <Pressable key={t.id} style={styles.toast} onPress={() => dismiss(t.id)} accessibilityRole="alert">
            <Icon name={icon} size={22} color={fg} />
            <Text style={styles.text}>{t.text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  wrap: { position: "absolute", top: 56, left: 0, right: 0, alignItems: "center", gap: spacing.sm, zIndex: 9999 },
  toast: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, marginHorizontal: spacing.lg, maxWidth: 480, borderWidth: 1, borderColor: colors.border, ...shadow.float },
  text: { flex: 1, fontSize: 14, fontWeight: "600", color: colors.text },
});