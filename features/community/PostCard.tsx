import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable, Image, Share, Platform, Modal, TextInput } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Avatar } from "@/components/Avatar";
import { Card } from "@/components/ui";
import { ImageLightbox } from "@/components/ImageLightbox";
import { ConfirmModal } from "@/components/ConfirmModal";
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(post.text);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const isOwner = !!actorId && post.user_id === actorId;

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

  function openEdit() {
    setMenuOpen(false);
    setDraft(post.text);
    setEditing(true);
  }

  async function saveEdit() {
    if (!actorId || !draft.trim() || busy) return;
    setBusy(true);
    try {
      const ok = await backend.updatePost(actorId, post.id, { text: draft.trim() });
      if (ok) {
        toast(t("community.postUpdated"), "success");
        setEditing(false);
      } else {
        toast(t("common.error"), "danger");
      }
    } finally {
      setBusy(false);
    }
  }

  async function removePost() {
    if (!actorId || busy) return;
    setBusy(true);
    try {
      const ok = await backend.deletePost(actorId, post.id);
      if (ok) toast(t("community.postDeleted"), "success");
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Avatar profile={author} size={44} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{displayName(author)}</Text>
          <Text style={styles.time}>{timeAgo(post.created_at, t)}{post.edited_at ? ` · ${t("common.edited")}` : ""}</Text>
        </View>
        {isOwner ? (
          <Pressable onPress={() => setMenuOpen(true)} style={styles.moreBtn} accessibilityRole="button" accessibilityLabel={t("community.editPost")}>
            <Ionicons name="ellipsis-horizontal" size={20} color={colors.textMuted} />
          </Pressable>
        ) : null}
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

      <Modal visible={menuOpen} transparent animationType="slide" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.sheetScrim} onPress={() => setMenuOpen(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            <Pressable style={styles.sheetItem} onPress={openEdit} accessibilityRole="button">
              <Ionicons name="create-outline" size={20} color={colors.text} />
              <Text style={styles.sheetText}>{t("community.editPost")}</Text>
            </Pressable>
            <Pressable style={styles.sheetItem} onPress={() => { setMenuOpen(false); setConfirmDelete(true); }} accessibilityRole="button">
              <Ionicons name="trash-outline" size={20} color={colors.danger} />
              <Text style={[styles.sheetText, { color: colors.danger }]}>{t("community.deletePost")}</Text>
            </Pressable>
            <Pressable style={[styles.sheetItem, styles.sheetCancel]} onPress={() => setMenuOpen(false)} accessibilityRole="button">
              <Text style={[styles.sheetText, { color: colors.textMuted }]}>{t("common.cancel")}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={editing} transparent animationType="fade" onRequestClose={() => setEditing(false)}>
        <View style={styles.editScrim}>
          <View style={styles.editCard}>
            <Text style={styles.editTitle}>{t("community.editPost")}</Text>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              multiline
              maxLength={1000}
              autoFocus
              placeholder={t("community.whatsOnYourMind")}
              placeholderTextColor={colors.textMuted}
              style={styles.editInput}
            />
            <View style={styles.editActions}>
              <Pressable style={styles.editCancel} onPress={() => setEditing(false)} disabled={busy} accessibilityRole="button">
                <Text style={styles.editCancelText}>{t("common.cancel")}</Text>
              </Pressable>
              <Pressable
                style={[styles.editSave, (!draft.trim() || busy) && styles.editDisabled]}
                onPress={() => void saveEdit()}
                disabled={!draft.trim() || busy}
                accessibilityRole="button"
              >
                <Text style={styles.editSaveText}>{busy ? t("common.loading") : t("common.save")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <ConfirmModal
        visible={confirmDelete}
        title={t("community.deletePost")}
        message={t("community.deleteConfirm")}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        danger
        busy={busy}
        onConfirm={() => void removePost()}
        onCancel={() => setConfirmDelete(false)}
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
  moreBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceAlt },
  sheetScrim: { flex: 1, backgroundColor: colors.scrim, justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.white, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.xs },
  sheetHandle: { alignSelf: "center", width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: spacing.md },
  sheetItem: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.sm, borderRadius: radius.md },
  sheetText: { fontSize: 16, fontWeight: "700", color: colors.text },
  sheetCancel: { marginTop: spacing.sm, backgroundColor: colors.surfaceAlt, justifyContent: "center" },
  editScrim: { flex: 1, backgroundColor: colors.scrim, alignItems: "center", justifyContent: "center", padding: spacing.xl },
  editCard: { width: "100%", maxWidth: 440, backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.xl, gap: spacing.md },
  editTitle: { fontSize: 18, fontWeight: "800", color: colors.text },
  editInput: {
    minHeight: 120, maxHeight: 260, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt, paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    fontSize: 16, color: colors.text, textAlignVertical: "top", lineHeight: 23,
  },
  editActions: { flexDirection: "row", gap: spacing.md },
  editCancel: { flex: 1, height: 46, borderRadius: radius.full, backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
  editCancelText: { color: colors.text, fontWeight: "700", fontSize: 15 },
  editSave: { flex: 1, height: 46, borderRadius: radius.full, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  editSaveText: { color: colors.white, fontWeight: "800", fontSize: 15 },
  editDisabled: { opacity: 0.5 },
});
