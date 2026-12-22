import React, { useMemo } from "react";
import { View, Text, ScrollView, Pressable, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { colors, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById, blockedUserIds } from "@/stores/dataStore";
import { useMomentViewerStore } from "@/stores/momentViewerStore";
import { isVideoSource } from "@/lib/mediaUpload";
import type { Moment, Profile } from "@/lib/types";

export function MomentsStrip() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const moments = useDataStore((s) => s.moments);
  const profiles = useDataStore((s) => s.profiles);
  const seen = useDataStore((s) => s.seenMomentIds);
  const blocks = useDataStore((s) => s.blocks);
  const openViewer = useMomentViewerStore((s) => s.openViewer);

  const groups = useMemo(() => {
    const hidden = blockedUserIds(blocks, actorId);
    const byUser = new Map<string, Moment[]>();
    for (const m of moments) {
      if (hidden.has(m.user_id)) continue;
      const list = byUser.get(m.user_id) ?? [];
      list.push(m);
      byUser.set(m.user_id, list);
    }
    const entries = [...byUser.entries()]
      .filter(([id]) => id !== actorId)
      .map(([id, list]) => {
        const unseen = list.some((m) => !seen.includes(m.id));
        const latest = Math.max(...list.map((m) => new Date(m.created_at).getTime()));
        const hasVideo = list.some((m) => isVideoSource(m.media_path, m.media));
        return { id, unseen, latest, hasVideo, profile: profileById(profiles, id) };
      })
      .sort((a, b) => Number(b.unseen) - Number(a.unseen) || b.latest - a.latest);
    return entries;
  }, [moments, profiles, seen, actorId, blocks]);

  const me = profileById(profiles, actorId);
  const myMoments = moments.filter((m) => m.user_id === actorId);

  return (
    <View style={styles.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        <Pressable
          style={styles.item}
          accessibilityRole="button"
          accessibilityLabel={t("moments.yourMoment")}
          onPress={() => (myMoments.length ? openViewer(actorId!) : router.push("/create-moment"))}
        >
          <View>
            <Avatar profile={me} size={64} ring={myMoments.length ? "seen" : "none"} />
            {myMoments.some((m) => isVideoSource(m.media_path, m.media)) ? (
              <View style={styles.videoBadge} pointerEvents="none">
                <Icon name="play" size={10} color={colors.white} />
              </View>
            ) : null}
            <Pressable style={styles.addBtn} onPress={() => router.push("/create-moment")} accessibilityLabel={t("moments.create")}>
              <Icon name="add" size={18} color={colors.white} />
            </Pressable>
          </View>
          <Text style={styles.name} numberOfLines={1}>{t("moments.yourMoment")}</Text>
        </Pressable>

        {groups.map((g) => (
          <Pressable
            key={g.id}
            style={styles.item}
            accessibilityRole="button"
            accessibilityLabel={`${g.profile?.first_name ?? "Member"} moment`}
            onPress={() => openViewer(g.id)}
          >
            <View>
              <Avatar profile={g.profile as Profile} size={64} ring={g.unseen ? "unseen" : "seen"} />
              {g.hasVideo ? (
                <View style={styles.videoBadge} pointerEvents="none">
                  <Icon name="play" size={10} color={colors.white} />
                </View>
              ) : null}
            </View>
            <Text style={[styles.name, g.unseen && styles.nameUnseen]} numberOfLines={1}>
              {g.profile?.first_name ?? "Member"}
            </Text>
          </Pressable>
        ))}

        {groups.length === 0 && myMoments.length === 0 ? (
          <View style={styles.hint}>
            <Text style={styles.hintText}>{t("moments.noMoments")}</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  wrap: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: spacing.md },
  row: { paddingHorizontal: spacing.lg, gap: spacing.md, alignItems: "flex-start" },
  item: { width: 72, alignItems: "center", gap: 6 },
  addBtn: { position: "absolute", right: -2, bottom: -2, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.primarySolid, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.white },
  videoBadge: { position: "absolute", left: -2, bottom: 18, width: 20, height: 20, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: colors.white },
  name: { fontSize: 12, color: colors.textMuted, fontWeight: "600", textAlign: "center" },
  nameUnseen: { color: colors.text, fontWeight: "800" },
  hint: { justifyContent: "center", paddingHorizontal: spacing.sm, maxWidth: 200 },
  hintText: { fontSize: 12, color: colors.textMuted },
});