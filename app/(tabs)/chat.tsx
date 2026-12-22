import React, { useCallback, useMemo, useState } from "react";
import { View, Text, StyleSheet, FlatList, Pressable } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { EmptyState } from "@/components/ui";
import { ChatSkeleton } from "@/components/Skeleton";
import { AppWordmark } from "@/components/AppWordmark";
import { colors, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { displayName } from "@/lib/types";
import { clockTime } from "@/lib/time";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, type ConversationSummary } from "@/stores/dataStore";

const PAGE_SIZE = 15;

export default function ChatList() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const conversations = useDataStore((s) => s.conversations);
  const ready = useDataStore((s) => s.ready);
  const [limit, setLimit] = useState(PAGE_SIZE);

  const page = useMemo(() => conversations.slice(0, limit), [conversations, limit]);

  const loadMore = useCallback(() => {
    setLimit((current) => (current >= conversations.length ? current : current + PAGE_SIZE));
  }, [conversations.length]);

  const renderRow = useCallback(
    ({ item }: { item: ConversationSummary }) => {
      const { conversation, members, lastMessage, unread } = item;
      const other = members.find((m) => m.id !== actorId) ?? members[0];
      const title = conversation.is_group ? conversation.title ?? "Group" : displayName(other);
      const replied = lastMessage && lastMessage.sender_id !== actorId && lastMessage.reply_to_type ? lastMessage : null;
      return (
        <Pressable
          style={styles.row}
          onPress={() => router.push(`/chat/${conversation.id}`)}
          accessibilityRole="button"
          accessibilityLabel={title}
        >
          {/* Only the round photo opens the profile. Its own Pressable captures
              the touch, so the row's chat handler never fires for an avatar tap. */}
          <Pressable
            onPress={(event) => {
              event.stopPropagation();
              if (other) router.push({ pathname: "/user/[id]", params: { id: other.id } });
            }}
            accessibilityRole="button"
            accessibilityLabel={`${title} profile`}
            hitSlop={6}
          >
            <Avatar profile={other} size={54} />
          </Pressable>

          <View style={styles.rowBody}>
            <View style={styles.rowTop}>
              <Text style={styles.name} numberOfLines={1}>{title}</Text>
              <Text style={[styles.time, unread > 0 && styles.timeUnread]}>
                {lastMessage ? clockTime(lastMessage.created_at) : ""}
              </Text>
            </View>
            <View style={styles.rowBottom}>
              {replied ? (
                <View style={styles.replyPreview}>
                  {replied.reply_thumb ? (
                    <Image source={{ uri: replied.reply_thumb }} style={styles.replyThumb} contentFit="cover" cachePolicy="memory-disk" />
                  ) : (
                    <View style={[styles.replyThumb, styles.replyFallback]}>
                      <Icon name={replied.reply_to_type === "moment" ? "flash" : "newspaper"} size={13} color={colors.primary} />
                    </View>
                  )}
                  <Text style={styles.preview} numberOfLines={1}>
                    {replied.reply_to_type === "moment" ? t("chat.repliedToMoment") : t("chat.repliedToPost")}: “{replied.text ?? ""}”
                  </Text>
                </View>
              ) : (
                <Text style={[styles.preview, unread > 0 && styles.previewUnread]} numberOfLines={1}>
                  {lastMessage
                    ? (lastMessage.sender_id === actorId ? `${t("chat.you")}: ` : "") + (lastMessage.text ?? t("chat.photo"))
                    : t("chat.empty")}
                </Text>
              )}
              {unread > 0 ? <View style={styles.unread}><Text style={styles.unreadText}>{unread}</Text></View> : null}
            </View>
          </View>
        </Pressable>
      );
    },
    [actorId, router, t, styles],
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.appbar}>
        <AppWordmark size={26} />
        <Text style={styles.title} numberOfLines={1}>{t("chat.title")}</Text>
        
      </View>

      {!ready && conversations.length === 0 ? (
        <ChatSkeleton rows={7} />
      ) : (
        <FlatList
          data={page}
          keyExtractor={(item) => item.conversation.id}
          renderItem={renderRow}
          contentContainerStyle={styles.body}
          ListEmptyComponent={<EmptyState icon="chatbubbles-outline" title={t("chat.empty")} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.6}
          removeClippedSubviews
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={9}
        />
      )}
    </SafeAreaView>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  appbar: { height: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { flex: 1, textAlign: "center", fontSize: 18, fontWeight: "800", color: colors.text },
  body: { paddingVertical: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  rowBody: { flex: 1, gap: 3 },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  name: { flex: 1, fontSize: 16, fontWeight: "800", color: colors.text },
  time: { fontSize: 12, color: colors.textMuted },
  timeUnread: { color: colors.primary, fontWeight: "800" },
  rowBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  preview: { flex: 1, fontSize: 14, color: colors.textMuted },
  replyPreview: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  replyThumb: { width: 26, height: 26, borderRadius: 6 },
  replyFallback: { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  previewUnread: { color: colors.text, fontWeight: "700" },
  unread: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.primarySolid, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  unreadText: { color: colors.white, fontSize: 12, fontWeight: "800" },
});
