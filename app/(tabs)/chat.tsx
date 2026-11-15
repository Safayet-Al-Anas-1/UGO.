import React from "react";
import { View, Text, StyleSheet, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Avatar } from "@/components/Avatar";
import { EmptyState } from "@/components/ui";
import { Logo } from "@/components/Logo";
import { colors, spacing } from "@/constants/theme";
import { useT } from "@/i18n";
import { displayName } from "@/lib/types";
import { clockTime } from "@/lib/time";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore } from "@/stores/dataStore";

export default function ChatList() {
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const conversations = useDataStore((s) => s.conversations);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.appbar}>
        <Logo size={26} />
        <Text style={styles.title}>{t("chat.title")}</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {conversations.length === 0 ? (
          <EmptyState icon="chatbubbles-outline" title={t("chat.empty")} />
        ) : (
          conversations.map(({ conversation, members, lastMessage, unread }) => {
            const other = members.find((m) => m.id !== actorId) ?? members[0];
            const title = conversation.is_group ? conversation.title ?? "Group" : displayName(other);
            return (
              <Pressable
                key={conversation.id}
                style={styles.row}
                onPress={() => router.push(`/chat/${conversation.id}`)}
                accessibilityRole="button"
                accessibilityLabel={title}
              >
                <Avatar profile={other} size={54} />
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={styles.rowTop}>
                    <Text style={styles.name} numberOfLines={1}>{title}</Text>
                    <Text style={[styles.time, unread > 0 && { color: colors.primary, fontWeight: "800" }]}>
                      {lastMessage ? clockTime(lastMessage.created_at) : ""}
                    </Text>
                  </View>
                  <View style={styles.rowBottom}>
                    <Text style={[styles.preview, unread > 0 && styles.previewUnread]} numberOfLines={1}>
                      {lastMessage ? (lastMessage.sender_id === actorId ? `${t("chat.you")}: ` : "") + (lastMessage.text ?? t("chat.photo")) : t("chat.empty")}
                    </Text>
                    {unread > 0 ? <View style={styles.unread}><Text style={styles.unreadText}>{unread}</Text></View> : null}
                  </View>
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  appbar: { height: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  body: { paddingVertical: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  name: { flex: 1, fontSize: 16, fontWeight: "800", color: colors.text },
  time: { fontSize: 12, color: colors.textMuted },
  rowBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  preview: { flex: 1, fontSize: 14, color: colors.textMuted },
  previewUnread: { color: colors.text, fontWeight: "700" },
  unread: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  unreadText: { color: colors.white, fontSize: 12, fontWeight: "800" },
});