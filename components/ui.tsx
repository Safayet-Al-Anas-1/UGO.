import React from "react";
import { View, Text, Pressable, StyleSheet, ActivityIndicator, StyleProp, ViewStyle } from "react-native";
import { Icon } from "@/components/Icon";
import { colors, radius, shadow, spacing, typography, useThemedStyles } from "@/constants/theme";

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useThemedStyles(makeStyles);
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.sectionHeader}>
      <Text style={typography.h3}>{title}</Text>
      {action ? (
        <Pressable onPress={onAction} accessibilityRole="button">
          <Text style={styles.link}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Badge({ label, tone = "info" }: { label: string; tone?: "info" | "success" | "warning" | "danger" | "accent" | "muted" }) {
  const styles = useThemedStyles(makeStyles);
  const map = {
    info: [colors.infoSoft, colors.info],
    success: [colors.successSoft, colors.success],
    warning: [colors.warningSoft, colors.accentDark],
    danger: [colors.dangerSoft, colors.danger],
    accent: [colors.accentSoft, colors.accentDark],
    muted: [colors.surfaceAlt, colors.textMuted],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={[styles.chip, active && styles.chipActive]}
    >
      {icon ? <Icon name={icon} size={16} color={active ? colors.white : colors.primary} /> : null}
      <Text style={[styles.chipText, active && { color: colors.white }]}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ name, onPress, size = 24, color = colors.text, bg, badge, label }: {
  name: string;
  onPress?: () => void;
  size?: number;
  color?: string;
  bg?: string;
  badge?: number;
  label?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label ?? name}
      style={[styles.iconBtn, bg ? { backgroundColor: bg } : null]}
    >
      <Icon name={name} size={size} color={color} />
      {badge && badge > 0 ? (
        <View style={styles.iconBadge}>
          <Text style={styles.iconBadgeText}>{badge > 99 ? "99+" : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function EmptyState({ icon = "sparkles-outline", title, subtitle }: { icon?: string; title: string; subtitle?: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={30} color={colors.primary} />
      </View>
      <Text style={[typography.h3, { textAlign: "center" }]}>{title}</Text>
      {subtitle ? <Text style={[typography.caption, { textAlign: "center" }]}>{subtitle}</Text> : null}
    </View>
  );
}

export function Loading() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.primary} size="large" />
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, ...shadow.card },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.lg, marginBottom: spacing.sm },
  link: { color: colors.primary, fontWeight: "700", fontSize: 14 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full, alignSelf: "flex-start" },
  badgeText: { fontSize: 12, fontWeight: "800" },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.full, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.primarySolid, borderColor: colors.primary },
  chipText: { fontSize: 14, fontWeight: "700", color: colors.text },
  iconBtn: { width: 44, height: 44, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  iconBadge: { position: "absolute", top: 2, right: 2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.danger, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderWidth: 1.5, borderColor: colors.white },
  iconBadgeText: { color: colors.white, fontSize: 10, fontWeight: "800" },
  empty: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xxl },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center", marginBottom: spacing.sm },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xxl },
});