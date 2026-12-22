import React, { useEffect, useState } from "react";
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, radius, spacing, useTheme, useThemedStyles } from "@/constants/theme";

/** A softly pulsing block. Opacity only, so it stays cheap on low-end phones. */
export function SkeletonBlock({ width = "100%", height = 14, style }: { width?: number | `${number}%`; height?: number; style?: StyleProp<ViewStyle> }) {
  const styles = useThemedStyles(makeStyles);
  const [pulse] = useState(() => new Animated.Value(0.45));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return <Animated.View style={[styles.block, { width, height, opacity: pulse }, style]} />;
}

export function PostSkeleton() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <SkeletonBlock width={44} height={44} style={styles.circle} />
        <View style={{ flex: 1, gap: 6 }}>
          <SkeletonBlock width="45%" height={13} />
          <SkeletonBlock width="30%" height={11} />
        </View>
      </View>
      <SkeletonBlock width="92%" height={13} />
      <SkeletonBlock width="74%" height={13} />
      <SkeletonBlock height={140} style={{ borderRadius: radius.md }} />
    </View>
  );
}

export function ChatRowSkeleton() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.chatRow}>
      <SkeletonBlock width={54} height={54} style={styles.circle} />
      <View style={{ flex: 1, gap: 8 }}>
        <SkeletonBlock width="40%" height={13} />
        <SkeletonBlock width="70%" height={11} />
      </View>
    </View>
  );
}

export function FeedSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <View style={{ gap: spacing.md }}>
      {Array.from({ length: rows }, (_, i) => (
        <PostSkeleton key={i} />
      ))}
    </View>
  );
}

export function ProfileSkeleton() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.profile}>
      <View style={styles.row}>
        <SkeletonBlock width={92} height={92} style={styles.circle} />
        <View style={{ flex: 1, gap: 8 }}>
          <SkeletonBlock width="60%" height={18} />
          <SkeletonBlock width="80%" height={12} />
          <SkeletonBlock width="70%" height={12} />
        </View>
      </View>
      <SkeletonBlock height={64} style={{ borderRadius: radius.lg }} />
      <View style={styles.grid}>
        {Array.from({ length: 6 }, (_, i) => (
          <SkeletonBlock key={i} width="32%" height={100} style={{ borderRadius: 4 }} />
        ))}
      </View>
    </View>
  );
}

export function ChatSkeleton({ rows = 6 }: { rows?: number }) {
  useTheme();
  return (
    <View>
      {Array.from({ length: rows }, (_, i) => (
        <ChatRowSkeleton key={i} />
      ))}
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  block: { backgroundColor: colors.surfaceAlt, borderRadius: radius.sm },
  circle: { borderRadius: 999 },
  card: {
    backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg,
    gap: spacing.md, borderWidth: 1, borderColor: colors.border,
  },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  chatRow: {
    flexDirection: "row", alignItems: "center", gap: spacing.md,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  profile: { padding: spacing.lg, gap: spacing.md },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
