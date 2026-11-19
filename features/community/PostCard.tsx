import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable, Image, Share, Platform } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Avatar } from "@/components/Avatar";
import { Card } from "@/components/ui";
import { ImageLightbox } from "@/components/ImageLightbox";
import { colors, radius, spacing } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { displayName, type Post, type ReactionType } from "@/lib/types";
import { timeAgo } from "@/lib/time";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById } from "@/stores/dataStore";
import { useInterestStore } from "@/stores/interestStore";
import { toast } from "@/stores/toastStore";
import { CommentsSheet } from "./CommentsSheet";
import { ReactionIcon, ReactionPicker, ReactionSummary, countByType } from "./reactions";

export function PostCard({ post }: { post: Post }) {
  const t = useT();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const profiles = useDataStore((s) => s.profiles);
  const likes = useDataStore((s) => s.likes);
  const comments = useDataStore((s) => s.comments);
  const author = profileById(profiles, post.user_id);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const postLikes = likes.filter((l) => l.post_id === post.id);
  const myLike = postLikes.find((l) => l.user_id === actorId) ?? null;
  const myReaction: ReactionType | null = myLike ? (myLike.type ?? "like") : null;
  const reactionSummary = countByType(postLikes);
  const commentCount = comments.filter((c) => c.post_id === post.id).length;

  async function chooseReaction(type: ReactionType) {
    if (!actorId) return;
    setPickerOpen(false);
    useInterestStore.getState().record(myReaction === type ? "unlike" : "like", post);
    await backend.setReaction(actorId, post.id, myReaction === type ? null : type);
  }

  async function sharePost() {
    const message = `${displayName(author)} on Ugo!: ${post.text}`;
    try {
      await Share.share({ message });
      useInterestStore.getState().record("share", post);
      toast(t("community.shared"), "success");
    } catch {
      if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
        try {
          await navigator.clipboard.writeText(message);
          useInterestStore.getState().record("share", post);
          toast(t("community.copied"), "success");
        } catch {
          toast(t("community.shareFailed"), "danger");
        }
      }
    }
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

      {post.text ? <Text style={styles.text}>{post.text}</Text> : null}

      {post.image_paths.length > 0 ? (
        <View style={styles.images}>
          {post.image_paths.map((uri, i) => (
            <Pressable
              key={i}
              onPress={() => setLightboxIndex(i)}
              accessibilityRole="imagebutton"
              accessibilityLabel={t("community.viewImage")}
              style={[styles.imageWrap, post.image_paths.length === 1 && styles.imageWrapSingle]}
            >
              <Image source={{ uri }} style={styles.image} resizeMode="cover" />
            </Pressable>
          ))}
        </View>
      ) : null}

      {reactionSummary.length > 0 ? (
        <View style={styles.reactionSummary}>
          <ReactionSummary counts={reactionSummary} />
        </View>
      ) : null}

      <View style={styles.actions}>
        <View>
          <ReactionPicker open={pickerOpen} selected={myReaction} onPick={(type) => void chooseReaction(type)} />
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
        <Pressable
          style={styles.action}
          onPress={() => setCommentsOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={t("community.comments")}
        >
          <Ionicons name="chatbubble-outline" size={21} color={colors.textMuted} />
          <Text style={styles.actionText}>{commentCount > 0 ? commentCount : t("community.comment")}</Text>
        </Pressable>
        <Pressable
          style={styles.action}
          onPress={() => void sharePost()}
          accessibilityRole="button"
          accessibilityLabel={t("community.share")}
        >
          <Ionicons name="share-social-outline" size={21} color={colors.textMuted} />
          <Text style={styles.actionText}>{t("community.share")}</Text>
        </Pressable>
      </View>

      <CommentsSheet
        post={post}
        visible={commentsOpen}
        onClose={() => setCommentsOpen(false)}
        onOpenPhoto={(i) => {
          setCommentsOpen(false);
          setLightboxIndex(i);
        }}
      />
      <ImageLightbox
        visible={lightboxIndex !== null}
        images={post.image_paths}
        index={lightboxIndex ?? 0}
        onClose={() => setLightboxIndex(null)}
      />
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
  imageWrap: { width: "48%", height: 150, borderRadius: radius.md, overflow: "hidden", flexGrow: 1 },
  imageWrapSingle: { height: 240 },
  image: { width: "100%", height: "100%" },
  actions: {
    flexDirection: "row", alignItems: "center", gap: spacing.xl,
    borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md,
  },
  action: { flexDirection: "row", alignItems: "center", gap: 6 },
  actionText: { fontSize: 14, fontWeight: "700", color: colors.textMuted },
  reactionSummary: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.xs },
});
