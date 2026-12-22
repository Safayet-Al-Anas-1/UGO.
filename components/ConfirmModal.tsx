import React from "react";
import { Modal, View, Text, Pressable, StyleSheet, ActivityIndicator } from "react-native";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";

type Props = {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmModal({ visible, title, message, confirmLabel, cancelLabel, danger, busy, onConfirm, onCancel }: Props) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.scrim}>
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <View style={styles.actions}>
            <Pressable style={[styles.btn, styles.ghost]} onPress={onCancel} disabled={busy} accessibilityRole="button">
              <Text style={styles.ghostText}>{cancelLabel}</Text>
            </Pressable>
            <Pressable
              style={[styles.btn, danger ? styles.danger : styles.primary]}
              onPress={onConfirm}
              disabled={busy}
              accessibilityRole="button"
            >
              {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.btnText}>{confirmLabel}</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = () => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim, alignItems: "center", justifyContent: "center", padding: spacing.xl },
  card: { width: "100%", maxWidth: 400, backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.xl, gap: spacing.md },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  message: { fontSize: 14, lineHeight: 21, color: colors.textMuted },
  actions: { flexDirection: "row", gap: spacing.md, marginTop: spacing.sm },
  btn: { flex: 1, height: 46, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  primary: { backgroundColor: colors.primarySolid },
  danger: { backgroundColor: colors.danger },
  btnText: { color: colors.white, fontWeight: "800", fontSize: 15 },
  ghost: { backgroundColor: colors.surfaceAlt },
  ghostText: { color: colors.text, fontWeight: "700", fontSize: 15 },
});
