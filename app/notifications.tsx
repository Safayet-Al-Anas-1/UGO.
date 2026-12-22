import React from "react";
import { View, Text, StyleSheet, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { EmptyState, IconButton } from "@/components/ui";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import type { AppNotification } from "@/lib/types";
import { timeAgo } from "@/lib/time";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById, blockedUserIds } from "@/stores/dataStore";
import { useMomentViewerStore } from "@/stores/momentViewerStore";

const CAT_ICON = { ride: "car-sport", parcel: "cube", moment: "aperture", post: "people", request_taken: "checkmark-circle", system: "notifications" } as const;

export default function Notifications() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const notifications = useDataStore((s) => s.notifications);
  const profiles = useDataStore((s) => s.profiles);
  const moments = useDataStore((s) => s.moments);
  const blocks = useDataStore((s) => s.blocks);
  const openViewer = useMomentViewerStore((s) => s.openViewer);
  const hidden = blockedUserIds(blocks, actorId);
  const visible = notifications.filter((n) => !hidden.has(n.actor_id));

  async function open(n: AppNotification) {
    await backend.markNotificationRead(n.id);
    if (n.target_type === "request") router.push(`/request/${n.target_id}`);
    else if (n.target_type === "chat") router.push(`/chat/${n.target_id}`);
    else if (n.target_type === "moment") {
      const m = moments.find((x) => x.id === n.target_id);
      if (m) openViewer(m.user_id, m.id);
      else router.push("/(tabs)/community");
    } else router.push("/(tabs)/community");
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
        <Text style={styles.title}>{t("notifications.title")}</Text>
        <Pressable onPress={() => actorId && void backend.markAllNotificationsRead(actorId)} accessibilityRole="button">
          <Text style={styles.markAll}>{t("notifications.markAllRead")}</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {visible.length === 0 ? (
          <EmptyState icon="notifications-outline" title={t("notifications.empty")} />
        ) : (
          visible.map((n) => {
            const actor = profileById(profiles, n.actor_id);
            return (
              <Pressable key={n.id} style={[styles.row, !n.read && styles.rowUnread]} onPress={() => void open(n)} accessibilityRole="button">
                <View>
                  <Avatar profile={actor} size={48} />
                  <View style={styles.catBadge}><Icon name={CAT_ICON[n.category]} size={12} color={colors.white} /></View>
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={styles.text}>{n.text}</Text>
                  <Text style={styles.time}>{timeAgo(n.created_at, t)}</Text>
                </View>
                {!n.read ? <View style={styles.unreadDot} /> : null}
              </Pressable>
            );
          })
        )}
        <Pressable style={styles.settingsLink} onPress={() => router.push("/settings")} accessibilityRole="button">
          <Icon name="settings-outline" size={20} color={colors.primary} />
          <Text style={styles.settingsText}>{t("notifications.settings")}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { flex: 1, fontSize: 18, fontWeight: "800", color: colors.text },
  markAll: { color: colors.primary, fontWeight: "700", fontSize: 13, paddingHorizontal: spacing.sm },
  body: { paddingVertical: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  rowUnread: { backgroundColor: colors.primarySoft },
  catBadge: { position: "absolute", right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.primarySolid, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.white },
  text: { fontSize: 14, color: colors.text, lineHeight: 20, fontWeight: "600" },
  time: { fontSize: 12, color: colors.textMuted },
  unreadDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primarySolid },
  settingsLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, margin: spacing.lg, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  settingsText: { color: colors.primary, fontWeight: "700", fontSize: 15 },
});