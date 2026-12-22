import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing, typography, useThemedStyles } from "@/constants/theme";

/**
 * One onboarding screen: a title and subtitle at the top, scrollable content,
 * and an action area pinned within thumb reach at the bottom. Everything is
 * sized for a 360 px phone first.
 */
export function StepLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.wrap}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={typography.h2}>{title}</Text>
        {subtitle ? <Text style={typography.caption}>{subtitle}</Text> : null}
        {children}
      </ScrollView>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

export function InlineError({ message }: { message: string }) {
  const styles = useThemedStyles(makeStyles);
  if (!message) return null;
  return (
    <View style={styles.messageRow} accessibilityLiveRegion="polite">
      <Text style={styles.error}>{message}</Text>
    </View>
  );
}

export function InlineNotice({ message }: { message: string }) {
  const styles = useThemedStyles(makeStyles);
  if (!message) return null;
  return (
    <View style={styles.noticeBox} accessibilityLiveRegion="polite">
      <Text style={styles.notice}>{message}</Text>
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    wrap: { flex: 1 },
    scroll: { flex: 1 },
    content: { gap: spacing.md, paddingBottom: spacing.md },
    footer: { gap: spacing.sm, paddingTop: spacing.sm },
    messageRow: { flexDirection: "row" },
    error: { flex: 1, fontSize: 13, fontWeight: "700", color: colors.danger, lineHeight: 18 },
    noticeBox: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    notice: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  });
