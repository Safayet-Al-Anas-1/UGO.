import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, Image } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Avatar } from "@/components/Avatar";
import { Card } from "@/components/ui";
import { colors, radius, spacing, shadow } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { displayName, type Post, type PostComment, type ReactionType } from "@/lib/types";
import { timeAgo } from "@/lib/time";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById } from "@/stores/dataStore";
import { toast } from "@/stores/toastStore";

const SMILE_IMAGE = require("../../assets/emoji-smile.png");

const REACTION_EMOJI: Record<Exclude<ReactionType, "smile">, string> = {
  like: "👍",
  love: "❤️",
  haha: "😆",
  wow: "😮",
  sad: "😢",
  angry: "😡",
};
const REACTION_ORDER: ReactionType[] = ["like", "love", "haha", "wow", "sad", "angry", "smile"];

function ReactionIcon({ type, size = 20 }: { type: ReactionType; size?: number }) {
  if (type === "smile") {
    return <Image source={SMILE_IMAGE} style={{ width: size, height: size }} />;
  }
  return <Text style={{ fontSize: size, lineHeight: size + 4 }}>{REACTION_EMOJI[type]}</Text>;
}

export function PostCard({ post }: { post: Post }) {
  const t = useT();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const profiles = useDataStore((s) => s.profiles);
  const likes = useDataStore((s) => s.likes);
  const comments = useDataStore((s) => s.comments);
  const commentLikes = useDataStore((s) => s.commentLikes);
  const author = profileById(profiles, post.user_id);
  const [showComments, setShowComments] = useState(false);
  const [comment, setComment] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [commentPicker, setCommentPicker] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<string | null>(null);

  const postLikes = likes.filter((l) => l.post_id === post.id);
  const myLike = postLikes.find((l) => l.user_id === actorId) ?? null;
  const myReaction: ReactionType | null = myLike ? (myLike.type ?? "like") : null;
  const reactionSummary = REACTION_ORDER.map((type) => ({
    type,
    count: postLikes.filter((l) => (l.type ?? "like") === type).length,
  })).filter((s) => s.count > 0);
  const postComments = comments.filter((c) => c.post_id === post.id);
  const rootComments = postComments.filter((c) => !c.parent_id);
  const repliesTo = (id: string) => postComments.filter((c) => c.parent_id === id);
  const replyTarget = postComments.find((c) => c.id === replyTo) ?? null;

  async function chooseReaction(type: ReactionType) {
    if (!actorId) return;
    setPickerOpen(false);
    await backend.setReaction(actorId, post.id, myReaction === type ? null : type);
  }

  async function chooseCommentReaction(commentId: string, type: ReactionType, current: ReactionType | null) {
    if (!actorId) return;
    setCommentPicker(null);
    await backend.setCommentReaction(actorId, commentId, current === type ? null : type);
  }

  async function submitComment() {
    if (!comment.trim() || !actorId) return;
    const parentId = replyTarget ? (replyTarget.parent_id ?? replyTarget.id) : null;
    await backend.addComment(actorId, post.id, comment.trim(), parentId);
    setComment("");
    setReplyTo(null);
  }

  function startReply(c: PostComment) {
    setReplyTo(c.id);
    setCommentPicker(null);
  }

  function renderComment(c: PostComment, isReply: boolean) {
    const cu = profileById(profiles, c.user_id);
    const reactions = commentLikes.filter((l) => l.comment_id === c.id);
    const mine = reactions.find((l) => l.user_id === actorId) ?? null;
    const myType: ReactionType | null = mine ? (mine.type ?? "like") : null;
    const summary = REACTION_ORDER.map((type) => ({
      type,
      count: reactions.filter((l) => (l.type ?? "like") === type).length,
    })).filter((s) => s.count > 0);
    const isPickerOpen = commentPicker === c.id;
    return (
      <View key={c.id} style={[styles.commentRow, isReply && styles.commentRowReply]}>
        <Avatar profile={cu} size={isReply ? 24 : 30} />
        <View style={styles.commentMain}>
          <View style={styles.commentBubble}>
            <Text style={styles.commentName}>{displayName(cu)}</Text>
            <Text style={styles.commentText}>{c.text}</Text>
          </View>
          <View style={styles.commentMeta}>
            {summary.map(({ type, count }) => (
              <View key={type} style={styles.commentReactionChip}>
                <ReactionIcon type={type} size={13} />
                <Text style={styles.commentReactionCount}>{count}</Text>
              </View>
            ))}
            <View>
              {isPickerOpen ? (
                <View style={styles.commentPicker}>
                  {REACTION_ORDER.map((type) => (
                    <Pressable
                      key={type}
                      onPress={() => void chooseCommentReaction(c.id, type, myType)}
                      style={[styles.commentPickerItem, myType === type && styles.pickerItemActive]}
                      accessibilityRole="button"
                      accessibilityLabel={t(`community.reactions.${type}`)}
                    >
                      <ReactionIcon type={type} size={18} />
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <Pressable
                style={styles.commentAction}
                onPress={() => setCommentPicker(isPickerOpen ? null : c.id)}
                accessibilityRole="button"
                accessibilityLabel={t("community.react")}
              >
                {myType ? (
                  <ReactionIcon type={myType} size={14} />
                ) : (
                  <Ionicons name="heart-outline" size={14} color={colors.textMuted} />
                )}
                <Text style={[styles.commentActionText, myType && { color: colors.primary }]}>
                  {myType ? t(`community.reactions.${myType}`) : t("community.like")}
                </Text>
              </Pressable>
            </View>
            <Pressable
              style={styles.commentAction}
              onPress={() => startReply(c)}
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
    <Card style={styles.card}>
      <View style={styles.head}>
        <Avatar profile={author} size={44} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{displayName(author)}</Text>
          <Text style={styles.time}>{timeAgo(post.created_at, t)}</Text>
        </View>
      </View>

      <Text style={styles.text}>{post.text}</Text>

      {post.image_paths.length > 0 ? (
        <View style={styles.images}>
          {post.image_paths.map((uri, i) => (
            <Image key={i} source={{ uri }} style={[styles.image, post.image_paths.length === 1 && { height: 240 }]} resizeMode="cover" />
          ))}
        </View>
      ) : null}

      {reactionSummary.length > 0 ? (
        <View style={styles.reactionSummary}>
          {reactionSummary.map(({ type, count }) => (
            <View key={type} style={styles.reactionSummaryItem}>
              <ReactionIcon type={type} size={14} />
              <Text style={styles.reactionSummaryCount}>{count}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.actions}>
        <View>
          {pickerOpen ? (
            <View style={styles.picker}>
              {REACTION_ORDER.map((type) => (
                <Pressable
                  key={type}
                  onPress={() => void chooseReaction(type)}
                  style={[styles.pickerItem, myReaction === type && styles.pickerItemActive]}
                  accessibilityRole="button"
                  accessibilityLabel={t(`community.reactions.${type}`)}
                >
                  <ReactionIcon type={type} size={24} />
                </Pressable>
              ))}
            </View>
          ) : null}
          <Pressable
            style={styles.action}
            onPress={() => actorId && setPickerOpen((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={t("community.react")}
          >
            {myReaction ? (
              <ReactionIcon type={myReaction} size={20} />
            ) : (
              <Ionicons name="heart-outline" size={22} color={colors.textMuted} />
            )}
            <Text style={[styles.actionText, myReaction && { color: colors.primary }]}>
              {myReaction ? t(`community.reactions.${myReaction}`) : t("community.like")}
            </Text>
          </Pressable>
        </View>
        <Pressable style={styles.action} onPress={() => setShowComments((v) => !v)} accessibilityRole="button" accessibilityLabel={t("community.comment")}>
          <Ionicons name="chatbubble-outline" size={21} color={colors.textMuted} />
          <Text style={styles.actionText}>{postComments.length}</Text>
        </Pressable>
        <Pressable style={styles.action} onPress={() => toast(t("community.shared"), "success")} accessibilityRole="button" accessibilityLabel={t("community.share")}>
          <Ionicons name="share-social-outline" size={21} color={colors.textMuted} />
          <Text style={styles.actionText}>{t("community.share")}</Text>
        </Pressable>
      </View>

      {showComments ? (
        <View style={styles.comments}>
          {rootComments.map((c) => (
            <View key={c.id} style={styles.commentThread}>
              {renderComment(c, false)}
              {repliesTo(c.id).map((r) => renderComment(r, true))}
            </View>
          ))}
          {postComments.length === 0 ? (
            <Text style={styles.commentsEmpty}>{t("community.noComments")}</Text>
          ) : null}
          {replyTarget ? (
            <View style={styles.replyBar}>
              <Ionicons name="return-down-forward" size={14} color={colors.primary} />
              <Text style={styles.replyBarText} numberOfLines={1}>
                {t("community.replyingTo", { name: displayName(profileById(profiles, replyTarget.user_id)) })}
              </Text>
              <Pressable onPress={() => setReplyTo(null)} accessibilityRole="button" accessibilityLabel={t("common.cancel")}>
                <Ionicons name="close" size={16} color={colors.primary} />
              </Pressable>
            </View>
          ) : null}
          <View style={styles.commentInputRow}>
            <TextInput
              value={comment}
              onChangeText={setComment}
              placeholder={t("community.writeComment")}
              placeholderTextColor={colors.textMuted}
              style={styles.commentInput}
              onSubmitEditing={() => void submitComment()}
            />
            <Pressable onPress={() => void submitComment()} accessibilityLabel={t("chat.send")} style={styles.commentSend}>
              <Ionicons name="send" size={20} color={colors.primary} />
            </Pressable>
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  name: { fontSize: 16, fontWeight: "800", color: colors.text },
  time: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  images: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  image: { width: "48%", height: 150, borderRadius: radius.md, flexGrow: 1 },
  actions: { flexDirection: "row", alignItems: "center", gap: spacing.xl, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  action: { flexDirection: "row", alignItems: "center", gap: 6 },
  actionText: { fontSize: 14, fontWeight: "700", color: colors.textMuted },
  reactionSummary: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.xs, flexWrap: "wrap" },
  reactionSummaryItem: { flexDirection: "row", alignItems: "center", gap: 3 },
  reactionSummaryCount: { fontSize: 13, fontWeight: "700", color: colors.textMuted },
  picker: { position: "absolute", bottom: 42, left: -8, flexDirection: "row", alignItems: "center", gap: 2, backgroundColor: colors.surface, borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 6, borderWidth: 1, borderColor: colors.border, ...shadow.float, zIndex: 20 },
  pickerItem: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  pickerItemActive: { backgroundColor: colors.primarySoft },
  comments: { gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  commentsEmpty: { fontSize: 13, color: colors.textMuted },
  commentThread: { gap: spacing.sm },
  commentRow: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" },
  commentRowReply: { marginLeft: spacing.xl + spacing.md },
  commentMain: { flex: 1, gap: 4 },
  commentBubble: { backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.sm },
  commentName: { fontSize: 13, fontWeight: "800", color: colors.text },
  commentText: { fontSize: 14, color: colors.text, marginTop: 2 },
  commentMeta: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing.md, paddingLeft: 2 },
  commentReactionChip: { flexDirection: "row", alignItems: "center", gap: 2, backgroundColor: colors.surfaceAlt, borderRadius: radius.full, paddingHorizontal: 6, paddingVertical: 1 },
  commentReactionCount: { fontSize: 11, fontWeight: "700", color: colors.textMuted },
  commentAction: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 2 },
  commentActionText: { fontSize: 12, fontWeight: "700", color: colors.textMuted },
  commentPicker: { position: "absolute", bottom: 24, left: -8, flexDirection: "row", alignItems: "center", gap: 1, backgroundColor: colors.surface, borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 4, borderWidth: 1, borderColor: colors.border, ...shadow.float, zIndex: 30 },
  commentPickerItem: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  replyBar: { flexDirection: "row", alignItems: "center", gap: spacing.xs, backgroundColor: colors.primarySoft, borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: 6, marginTop: spacing.xs },
  replyBarText: { flex: 1, fontSize: 12, fontWeight: "700", color: colors.primary },
  commentInputRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.xs },
  commentInput: { flex: 1, height: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.full, paddingHorizontal: spacing.lg, fontSize: 14, color: colors.text, backgroundColor: colors.background },
  commentSend: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
