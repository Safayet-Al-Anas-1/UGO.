import React, { useRef, useState } from "react";
import {
  Modal, View, Text, Pressable, TextInput, ScrollView, StyleSheet, KeyboardAvoidingView, Platform,
} from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { colors, radius, shadow, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { displayName, type Post, type PostComment, type ReactionType } from "@/lib/types";
import { timeAgo } from "@/lib/time";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById, blockedUserIds } from "@/stores/dataStore";
import { useInterestStore } from "@/stores/interestStore";
import { ReactionIcon, ReactionPicker, ReactionSummary, countByType } from "./reactions";

type Props = {
  post: Post;
  visible: boolean;
  onClose: () => void;
  onOpenPhoto?: (index: number) => void;
};

export function CommentsSheet({ post, visible, onClose, onOpenPhoto }: Props) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const profiles = useDataStore((s) => s.profiles);
  const comments = useDataStore((s) => s.comments);
  const commentLikes = useDataStore((s) => s.commentLikes);
  const blocks = useDataStore((s) => s.blocks);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // Opening the sheet always starts a fresh draft.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setText("");
      setReplyTo(null);
      setPickerFor(null);
      setSending(false);
    }
  }

  const author = profileById(profiles, post.user_id);
  const me = profileById(profiles, actorId);
  const hidden = blockedUserIds(blocks, actorId);
  const postComments = comments.filter((c) => c.post_id === post.id && !hidden.has(c.user_id));
  const rootComments = postComments.filter((c) => !c.parent_id);
  const repliesTo = (id: string) => postComments.filter((c) => c.parent_id === id);
  const replyTarget = postComments.find((c) => c.id === replyTo) ?? null;

  function openProfile(userId: string) {
    onClose();
    router.push({ pathname: "/user/[id]", params: { id: userId } });
  }

  async function submit() {
    const value = text.trim();
    if (!value || !actorId || sending) return;
    setSending(true);
    try {
      const parentId = replyTarget ? (replyTarget.parent_id ?? replyTarget.id) : null;
      await backend.addComment(actorId, post.id, value, parentId);
      useInterestStore.getState().record("comment", post);
      setText("");
      setReplyTo(null);
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    } finally {
      setSending(false);
    }
  }

  async function react(comment: PostComment, type: ReactionType) {
    setPickerFor(null);
    if (!actorId) return;
    const mine = commentLikes.find((l) => l.comment_id === comment.id && l.user_id === actorId);
    const current = mine ? (mine.type ?? "like") : null;
    await backend.setCommentReaction(actorId, comment.id, current === type ? null : type);
  }

  function renderComment(c: PostComment, isReply: boolean) {
    const cu = profileById(profiles, c.user_id);
    const reactions = commentLikes.filter((l) => l.comment_id === c.id);
    const mine = reactions.find((l) => l.user_id === actorId) ?? null;
    const myType: ReactionType | null = mine ? (mine.type ?? "like") : null;
    const counts = countByType(reactions);
    const pickerOpen = pickerFor === c.id;
    return (
      <View key={c.id} style={[styles.commentRow, isReply && styles.commentRowReply]}>
        <Avatar profile={cu} size={isReply ? 26 : 34} onPress={() => openProfile(c.user_id)} />
        <View style={styles.commentMain}>
          <View style={styles.commentBubble}>
            <Pressable onPress={() => openProfile(c.user_id)} accessibilityRole="button" accessibilityLabel={displayName(cu)}>
              <Text style={styles.commentName}>{displayName(cu)}</Text>
            </Pressable>
            <Text style={styles.commentText}>{c.text}</Text>
          </View>
          <View style={styles.commentMeta}>
            <Text style={styles.commentTime}>{timeAgo(c.created_at, t)}</Text>
            <ReactionSummary counts={counts} size={13} />
            <View>
              <ReactionPicker
                open={pickerOpen}
                selected={myType}
                onPick={(type) => void react(c, type)}
                compact
              />
              <Pressable
                style={styles.commentAction}
                onPress={() => setPickerFor(pickerOpen ? null : c.id)}
                accessibilityRole="button"
                accessibilityLabel={t("community.react")}
              >
                {myType ? (
                  <ReactionIcon type={myType} size={14} />
                ) : (
                  <Icon name="heart-outline" size={14} color={colors.textMuted} />
                )}
                <Text style={[styles.commentActionText, myType && { color: colors.primary }]}>
                  {myType ? t(`community.reactions.${myType}`) : t("community.like")}
                </Text>
              </Pressable>
            </View>
            <Pressable
              style={styles.commentAction}
              onPress={() => {
                setReplyTo(c.id);
                setPickerFor(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={t("community.reply")}
            >
              <Text style={[styles.commentActionText, replyTo === c.id && { color: colors.primary }]}>
                {t("community.reply")}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.scrim}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t("common.close")} />
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.sheetWrap}
        >
          <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
            <View style={styles.head}>
              <Text style={styles.title}>
                {t("community.comments")}
                {postComments.length > 0 ? ` · ${postComments.length}` : ""}
              </Text>
              <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel={t("common.close")}>
                <Icon name="close" size={24} color={colors.white} />
              </Pressable>
            </View>

            <ScrollView
              ref={scrollRef}
              style={styles.scroll}
              contentContainerStyle={styles.body}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.postPreview}>
                <View style={styles.previewHead}>
                  <Avatar profile={author} size={36} onPress={() => openProfile(post.user_id)} />
                  <Pressable style={{ flex: 1 }} onPress={() => openProfile(post.user_id)} accessibilityRole="button" accessibilityLabel={displayName(author)}>
                    <Text style={styles.previewName}>{displayName(author)}</Text>
                    <Text style={styles.previewTime}>{timeAgo(post.created_at, t)}</Text>
                  </Pressable>
                </View>
                {post.text ? <Text style={styles.previewText}>{post.text}</Text> : null}
                {post.image_paths.length > 0 ? (
                  <View style={styles.previewImages}>
                    {post.image_paths.map((uri, i) => (
                      <Pressable key={i} onPress={() => onOpenPhoto?.(i)} accessibilityRole="imagebutton" accessibilityLabel={t("community.viewImage")}>
                        <Image source={{ uri }} style={styles.previewImage} contentFit="cover" cachePolicy="memory-disk" recyclingKey={uri} />
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>

              {rootComments.length === 0 ? (
                <Text style={styles.empty}>{t("community.noComments")}</Text>
              ) : (
                rootComments.map((c) => (
                  <View key={c.id} style={styles.thread}>
                    {renderComment(c, false)}
                    {repliesTo(c.id).map((r) => renderComment(r, true))}
                  </View>
                ))
              )}
            </ScrollView>

            <View style={styles.footer}>
              {replyTarget ? (
                <View style={styles.replyBar}>
                  <Icon name="return-down-forward" size={14} color={colors.primary} />
                  <Text style={styles.replyBarText} numberOfLines={1}>
                    {t("community.replyingTo", { name: displayName(profileById(profiles, replyTarget.user_id)) })}
                  </Text>
                  <Pressable onPress={() => setReplyTo(null)} accessibilityRole="button" accessibilityLabel={t("common.cancel")}>
                    <Icon name="close" size={16} color={colors.primary} />
                  </Pressable>
                </View>
              ) : null}
              <View style={styles.composer}>
                <Avatar profile={me} size={34} />
                <TextInput
                  value={text}
                  onChangeText={setText}
                  placeholder={t("community.writeComment")}
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                  multiline
                  onSubmitEditing={() => void submit()}
                />
                <Pressable
                  onPress={() => void submit()}
                  disabled={!text.trim() || sending}
                  style={[styles.send, (!text.trim() || sending) && styles.sendDisabled]}
                  accessibilityRole="button"
                  accessibilityLabel={t("chat.send")}
                >
                  <Icon name="send" size={20} color={colors.primary} />
                </Pressable>
              </View>
            </View>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const makeStyles = () => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(4,8,16,0.55)", justifyContent: "flex-end" },
  backdrop: { flex: 1 },
  sheetWrap: { height: "94%", width: "100%" },
  sheet: {
    flex: 1, backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, overflow: "hidden",
  },
  head: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.lg, height: 56, backgroundColor: colors.primarySolid,
  },
  title: { fontSize: 18, fontWeight: "800", color: colors.white },
  close: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  scroll: { flex: 1 },
  body: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.lg },
  postPreview: {
    backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md,
    borderWidth: 1, borderColor: colors.border, gap: spacing.sm,
  },
  previewHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  previewName: { fontSize: 15, fontWeight: "800", color: colors.text },
  previewTime: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  previewText: { fontSize: 15, lineHeight: 21, color: colors.text },
  previewImages: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  previewImage: { width: 120, height: 90, borderRadius: radius.md },
  empty: { fontSize: 14, color: colors.textMuted, textAlign: "center", paddingVertical: spacing.xl },
  thread: { gap: spacing.md },
  commentRow: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" },
  commentRowReply: { marginLeft: spacing.xl + spacing.sm },
  commentMain: { flex: 1, gap: 4 },
  commentBubble: { backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.sm },
  commentName: { fontSize: 13, fontWeight: "800", color: colors.text },
  commentText: { fontSize: 14, color: colors.text, marginTop: 2, lineHeight: 20 },
  commentMeta: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing.md, paddingLeft: 2 },
  commentTime: { fontSize: 11, color: colors.textMuted, fontWeight: "600" },
  commentAction: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 2 },
  commentActionText: { fontSize: 12, fontWeight: "700", color: colors.textMuted },
  footer: {
    paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.sm,
    borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background, gap: spacing.sm,
  },
  replyBar: {
    flexDirection: "row", alignItems: "center", gap: spacing.xs, backgroundColor: colors.primarySoft,
    borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: 6,
  },
  replyBarText: { flex: 1, fontSize: 12, fontWeight: "700", color: colors.primary },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm },
  input: {
    flex: 1, minHeight: 44, maxHeight: 120, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingTop: 11, paddingBottom: 11,
    fontSize: 15, color: colors.text, backgroundColor: colors.surface,
  },
  send: {
    width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.primarySoft, ...shadow.float,
  },
  sendDisabled: { opacity: 0.4 },
});
