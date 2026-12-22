import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { Screen } from "@/components/Screen";
import { AppWordmark } from "@/components/AppWordmark";
import { colors, radius, shadow, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";

/**
 * The sign-in card from the design: a small back arrow and the screen title in
 * one row, then the form, all on a white rounded card. Below the card comes the
 * Google pill, the extra links and the footer notice.
 *
 * Phone first: the column is at most 460 px wide and centred, so it reads as a
 * card on a laptop and as the whole screen on a phone.
 */
export function AuthCard({
  title,
  onBack,
  children,
  footer,
  header,
}: {
  title: string;
  onBack: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Optional block above the card, e.g. the brand hero on the login page. */
  header?: React.ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.column}>
          {header}
          <View style={styles.card}>
            <View style={styles.head}>
              <Pressable
                onPress={onBack}
                accessibilityRole="button"
                accessibilityLabel={t("common.back")}
                hitSlop={8}
                style={({ pressed }) => [styles.back, pressed && styles.pressed]}
              >
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M15 5l-7 7 7 7"
                    stroke={colors.text}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </Pressable>
              <Text style={styles.title}>{title}</Text>
            </View>
            <View style={styles.body}>{children}</View>
          </View>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    scroll: { flexGrow: 1, justifyContent: "center", paddingVertical: spacing.xxl },
    column: { width: "100%", maxWidth: 460, alignSelf: "center", gap: spacing.lg },
    brand: { borderRadius: radius.xl, padding: spacing.xl, gap: spacing.sm },
    brandTagline: { color: "rgba(255,255,255,0.86)", fontSize: 14, fontWeight: "600", lineHeight: 20 },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.xl,
      gap: spacing.lg,
      ...shadow.card,
    },
    head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
    back: {
      width: 36,
      height: 36,
      alignItems: "center",
      justifyContent: "center",
      marginLeft: -6,
    },
    pressed: { opacity: 0.6 },
    title: { fontSize: 22, fontWeight: "800", color: colors.text, flexShrink: 1 },
    body: { gap: spacing.lg },
    footer: { gap: spacing.md },
  });

/**
 * The same hero as the download page: the wordmark (ULAB in yellow, GO! in blue)
 * over the navy gradient, with the one-line description. Sits above the card.
 */
export function AuthBrandHeader({ tagline }: { tagline: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <LinearGradient
      colors={[colors.navy, "#132A4C"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.brand}
    >
      <AppWordmark size={40} />
      <Text style={styles.brandTagline}>{tagline}</Text>
    </LinearGradient>
  );
}

/** A labelled form row: small bold label, then the input. */
export function AuthField({
  label,
  children,
  hint,
}: {
  label?: string;
  children: React.ReactNode;
  hint?: string;
}) {
  const styles = useThemedStyles(makeFieldStyles);
  return (
    <View style={styles.field}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {children}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const makeFieldStyles = () =>
  StyleSheet.create({
    field: { gap: spacing.xs },
    label: { fontSize: 13, fontWeight: "800", color: colors.text },
    hint: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  });

/** Centred text link, used for "Forgot password?", "Create new account" and so on. */
export function AuthLink({
  label,
  onPress,
  tone = "muted",
}: {
  label: string;
  onPress: () => void;
  tone?: "muted" | "primary" | "small";
}) {
  const styles = useThemedStyles(makeAuthLinkStyles);
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={label} hitSlop={6}>
      <Text style={[styles.base, tone === "primary" && styles.primary, tone === "small" && styles.small]}>
        {label}
      </Text>
    </Pressable>
  );
}

const makeAuthLinkStyles = () =>
  StyleSheet.create({
    base: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.text,
      textAlign: "center",
      paddingVertical: spacing.sm,
    },
    primary: { color: colors.primary },
    small: { fontSize: 14, fontWeight: "700", color: colors.primary },
  });
