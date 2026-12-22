import React from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Image } from "expo-image";
import { colors, radius, shadow, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import type { ReactionType } from "@/lib/types";

const SMILE_IMAGE = require("../../assets/emoji-smile.png");

const EMOJI: Record<Exclude<ReactionType, "smile">, string> = {
  like: "👍",
  love: "❤️",
  haha: "😆",
  wow: "😮",
  sad: "😢",
  angry: "😡",
};

export const REACTION_ORDER: ReactionType[] = ["like", "love", "haha", "wow", "sad", "angry", "smile"];

export function ReactionIcon({ type, size = 20 }: { type: ReactionType; size?: number }) {
  if (type === "smile") return <Image source={SMILE_IMAGE} style={{ width: size, height: size }} />;
  return <Text style={{ fontSize: size, lineHeight: size + 4 }}>{EMOJI[type]}</Text>;
}

export type ReactionCount = { type: ReactionType; count: number };

export function countByType(likes: { type?: ReactionType | null }[]): ReactionCount[] {
  return REACTION_ORDER.map((type) => ({
    type,
    count: likes.filter((l) => (l.type ?? "like") === type).length,
  })).filter((s) => s.count > 0);
}

export function ReactionSummary({ counts, size = 14 }: { counts: ReactionCount[]; size?: number }) {
  const styles = useThemedStyles(makeStyles);
  if (counts.length === 0) return null;
  return (
    <View style={styles.summary}>
      {counts.map(({ type, count }) => (
        <View key={type} style={styles.summaryItem}>
          <ReactionIcon type={type} size={size} />
          <Text style={styles.summaryCount}>{count}</Text>
        </View>
      ))}
    </View>
  );
}

type PickerProps = {
  open: boolean;
  selected: ReactionType | null;
  onPick: (type: ReactionType) => void;
  compact?: boolean;
};

export function ReactionPicker({ open, selected, onPick, compact = false }: PickerProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  if (!open) return null;
  return (
    <View style={[styles.picker, compact && styles.pickerCompact]}>
      {REACTION_ORDER.map((type) => (
        <Pressable
          key={type}
          onPress={() => onPick(type)}
          style={[compact ? styles.itemCompact : styles.item, selected === type && styles.itemActive]}
          accessibilityRole="button"
          accessibilityLabel={t(`community.reactions.${type}`)}
        >
          <ReactionIcon type={type} size={compact ? 18 : 24} />
        </Pressable>
      ))}
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  summary: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  summaryItem: { flexDirection: "row", alignItems: "center", gap: 3 },
  summaryCount: { fontSize: 13, fontWeight: "700", color: colors.textMuted },
  picker: {
    position: "absolute", bottom: 42, left: -8, flexDirection: "row", alignItems: "center", gap: 2,
    backgroundColor: colors.surface, borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 6,
    borderWidth: 1, borderColor: colors.border, ...shadow.float, zIndex: 20,
  },
  pickerCompact: { bottom: 24, left: -8, gap: 1, paddingVertical: 4, zIndex: 30 },
  item: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  itemCompact: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  itemActive: { backgroundColor: colors.primarySoft },
});
