import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TextInput, Pressable, KeyboardAvoidingView, Platform, Modal } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Avatar } from "@/components/Avatar";
import { IconButton, Loading } from "@/components/ui";
import { ImageCropper } from "@/components/chat/ImageCropper";
import { FileBubble, VideoBubble, VoiceBubble } from "@/components/chat/MediaBubble";
import { ImageLightbox } from "@/components/ImageLightbox";
import { colors, radius, spacing } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend, isDemoMode } from "@/lib/backend";
import { DEMO_MEMBERS } from "@/lib/demoBackend";
import { displayName, type Message, type MessageAttachmentKind } from "@/lib/types";
import { clockTime } from "@/lib/time";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById, iBlocked } from "@/stores/dataStore";
import { toast } from "@/stores/toastStore";

const DEMO_REPLIES = [
  "Sounds good! See you soon 🙌",
  "Great, thanks for letting me know!",
  "On my way, give me a few minutes.",
  "Perfect, see you at the pickup point!",
];

type Draft = { kind: Exclude<MessageAttachmentKind, "voice">; uri: string; name: string };

// Monotonic id for an optimistically-rendered message, replaced by the saved row.
let pendingSeq = 0;

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export default function Conversation() {
  const t = useT();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const profiles = useDataStore((s) => s.profiles);
  const conversations = useDataStore((s) => s.conversations);
  const blocks = useDataStore((s) => s.blocks);
  const summary = conversations.find((c) => c.conversation.id === id);
  const other = summary?.members.find((m) => m.id !== actorId) ?? null;
  const blocked = iBlocked(blocks, actorId, other?.id);

  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const [actionMsg, setActionMsg] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [cropping, setCropping] = useState(false);
  const [photo, setPhoto] = useState<{ images: string[]; index: number } | null>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 200);

  const reload = useCallback(async () => {
    if (!id) return;
    setMessages(await backend.listMessages(id));
  }, [id]);

  const otherId = other?.id ?? null;
  useEffect(() => {
    if (!id || !actorId) return;
    let active = true;
    void (async () => {
      const msgs = await backend.listMessages(id);
      if (active) setMessages(msgs);
      await backend.markConversationRead(id, actorId);
    })();
    const unsub = backend.subscribe((e) => {
      if (e.scope === "messages" || e.scope === "all" || e.scope === "chats") {
        void reload();
        void backend.markConversationRead(id, actorId);
      }
      if (otherId && e.scope === `typing:${id}:${otherId}`) {
        setTyping(true);
        if (typingTimer.current) clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setTyping(false), 2200);
      }
    });
    return () => { active = false; unsub(); if (typingTimer.current) clearTimeout(typingTimer.current); };
  }, [id, actorId, reload, otherId]);

  useEffect(() => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
  }, [messages.length, typing]);

  useEffect(() => {
    return () => {
      void recorder.stop().catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function send(
    imageUri: string | null = null,
    attachment?: { kind: MessageAttachmentKind; name?: string; duration?: number },
  ) {
    if (!id || !actorId) return;
    const body = text.trim();
    if (editing) {
      if (!body) return;
      const ok = await backend.editMessage(actorId, editing.id, body);
      if (ok) {
        setEditing(null);
        setText("");
      }
      return;
    }
    if (!body && !imageUri && !attachment) return;
    // Optimistic: the bubble and cleared input appear on tap; on failure both revert.
    const pending: Message = {
      id: `pending-${++pendingSeq}`,
      conversation_id: id,
      sender_id: actorId,
      text: body || null,
      image_path: imageUri,
      attachment_kind: attachment?.kind ?? (imageUri ? "image" : null),
      attachment_name: attachment?.name ?? null,
      duration_sec: attachment?.duration ?? null,
      created_at: new Date().toISOString(),
      read_by: [actorId],
    };
    setMessages((prev) => [...prev, pending]);
    setText("");
    try {
      const saved = await backend.sendMessage(actorId, id, body || null, imageUri, attachment);
      setMessages((prev) => prev.map((m) => (m.id === pending.id ? saved : m)));
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== pending.id));
      setText(body);
      toast(e instanceof Error && e.message === "blocked" ? t("chat.blockedCannotMessage") : t("common.error"), "danger");
      return;
    }
    // Demo: the other member types back and replies, showcasing realtime + receipts.
    if (isDemoMode && other && DEMO_MEMBERS.some((m) => m.id === other.id)) {
      const otherId = other.id;
      setTimeout(() => backend.emitTyping(id, otherId), 700);
      setTimeout(async () => {
        await backend.markConversationRead(id, otherId);
        await backend.sendMessage(otherId, id, DEMO_REPLIES[Math.floor(Math.random() * DEMO_REPLIES.length)], null);
      }, 2100);
    }
  }

  function startEdit(m: Message) {
    setEditing(m);
    setText(m.text ?? "");
    setActionMsg(null);
  }

  function cancelEdit() {
    setEditing(null);
    setText("");
  }

  async function removeMessage(m: Message) {
    if (!actorId) return;
    setActionMsg(null);
    // Optimistic: the bubble disappears immediately and comes back if the delete fails.
    setMessages((prev) => prev.filter((x) => x.id !== m.id));
    try {
      if (await backend.deleteMessage(actorId, m.id)) toast(t("chat.messageDeleted"), "success");
      else setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
    } catch {
      setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      toast(t("common.error"), "danger");
    }
  }

  async function blockContact() {
    if (!actorId || !other || blockBusy) return;
    setBlockBusy(true);
    try {
      await backend.blockUser(actorId, other.id);
      setConfirmBlock(false);
      toast(t("chat.blockDone", { name: displayName(other) }), "success");
    } finally {
      setBlockBusy(false);
    }
  }

  async function unblockContact() {
    if (!actorId || !other) return;
    setMenuOpen(false);
    await backend.unblockUser(actorId, other.id);
    toast(t("chat.unblockDone"), "success");
  }

  async function pickPicture() {
    setAttachOpen(false);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85 });
      const asset = res.canceled ? null : res.assets?.[0];
      if (asset) setDraft({ kind: "image", uri: asset.uri, name: asset.fileName ?? `photo-${Date.now()}.jpg` });
    } catch {
      toast(t("common.error"), "danger");
    }
  }

  async function pickVideo() {
    setAttachOpen(false);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"], quality: 0.8 });
      const asset = res.canceled ? null : res.assets?.[0];
      if (asset) setDraft({ kind: "video", uri: asset.uri, name: asset.fileName ?? `video-${Date.now()}.mp4` });
    } catch {
      toast(t("common.error"), "danger");
    }
  }

  async function pickFile() {
    setAttachOpen(false);
    try {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      const asset = res.canceled ? null : res.assets?.[0];
      if (asset) setDraft({ kind: "file", uri: asset.uri, name: asset.name });
    } catch {
      toast(t("common.error"), "danger");
    }
  }

  async function sendDraft() {
    if (!draft) return;
    const selected = draft;
    setDraft(null);
    setCropping(false);
    await send(selected.uri, { kind: selected.kind, name: selected.name });
  }

  async function startRecording() {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        toast(t("chat.micDenied"), "danger");
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }).catch(() => {});
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch {
      toast(t("chat.recordError"), "danger");
    }
  }

  async function finishRecording(keep: boolean) {
    if (!recorderState.isRecording) return;
    const seconds = Math.max(1, Math.round(recorderState.durationMillis / 1000));
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      const uri = recorder.uri;
      if (keep && uri) await send(uri, { kind: "voice", duration: seconds });
    } catch {
      toast(t("chat.recordError"), "danger");
    }
  }

  if (!summary) return <Loading />;

  const imageMsgs = messages.filter(
    (m) => (m.attachment_kind ?? (m.image_path ? "image" : null)) === "image" && m.image_path,
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
        <Pressable
          style={styles.headerUser}
          onPress={() => other ? router.push({ pathname: "/user/[id]", params: { id: other.id } }) : undefined}
          accessibilityRole="button"
          accessibilityLabel={displayName(other)}
        >
          <Avatar profile={other} size={38} />
          <View style={{ flex: 1 }}>
            <Text style={styles.headerName} numberOfLines={1}>{displayName(other)}</Text>
            <Text style={styles.headerStatus}>{typing ? t("chat.typing") : t("chat.online")}</Text>
          </View>
        </Pressable>
        {!blocked ? (
          <>
            <IconButton
              name="call-outline"
              onPress={() => router.push(`/call/${id}?mode=audio`)}
              label={t("chat.audioCall")}
              size={21}
              color={colors.primary}
            />
            <IconButton
              name="videocam-outline"
              onPress={() => router.push(`/call/${id}?mode=video`)}
              label={t("chat.videoCall")}
              size={22}
              color={colors.primary}
            />
          </>
        ) : null}
        <IconButton
          name="ellipsis-horizontal"
          onPress={() => setMenuOpen(true)}
          label={t("chat.more")}
          size={22}
          color={colors.primary}
        />
      </View>

      {blocked ? (
        <View style={styles.blockedBanner}>
          <Ionicons name="ban" size={16} color={colors.danger} />
          <Text style={styles.blockedBannerText} numberOfLines={1}>
            {t("chat.blockedBanner", { name: displayName(other) })}
          </Text>
          <Pressable onPress={() => void unblockContact()} accessibilityRole="button">
            <Text style={styles.blockedBannerAction}>{t("chat.unblock")}</Text>
          </Pressable>
        </View>
      ) : null}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={0}>
        <ScrollView ref={scrollRef} contentContainerStyle={styles.messages} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}>
          {messages.map((m) => {
            const mine = m.sender_id === actorId;
            const read = other ? m.read_by.includes(other.id) : false;
            const kind = m.attachment_kind ?? (m.image_path ? "image" : null);
            return (
              <View key={m.id} style={[styles.bubbleRow, mine && styles.bubbleRowMine]}>
                {!mine ? <Avatar profile={profileById(profiles, m.sender_id)} size={28} /> : null}
                <Pressable
                  onLongPress={mine ? () => setActionMsg(m) : undefined}
                  delayLongPress={350}
                  style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}
                >
                  {m.reply_to_type ? (
                    <View style={[styles.contextCard, mine && styles.contextCardMine]}>
                      {m.reply_thumb ? (
                        <Image source={{ uri: m.reply_thumb }} style={styles.contextThumb} contentFit="cover" cachePolicy="memory-disk" />
                      ) : (
                        <View style={[styles.contextThumb, styles.contextFallback]}>
                          <Ionicons name={m.reply_to_type === "moment" ? "flash-outline" : "newspaper-outline"} size={16} color={mine ? colors.white : colors.primary} />
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.contextLabel, mine && { color: "rgba(255,255,255,0.85)" }]}>
                          {m.reply_to_type === "moment" ? t("chat.repliedToMoment") : t("chat.repliedToPost")}
                        </Text>
                        {m.reply_excerpt ? (
                          <Text style={[styles.contextText, mine && { color: "rgba(255,255,255,0.95)" }]} numberOfLines={1}>{m.reply_excerpt}</Text>
                        ) : null}
                      </View>
                    </View>
                  ) : null}
                  {kind === "image" && m.image_path ? (
                    <Pressable
                      onPress={() =>
                        setPhoto({
                          images: imageMsgs.map((x) => x.image_path as string),
                          index: Math.max(0, imageMsgs.findIndex((x) => x.id === m.id)),
                        })
                      }
                      accessibilityRole="imagebutton"
                      accessibilityLabel={t("community.viewImage")}
                    >
                      <Image source={{ uri: m.image_path }} style={styles.bubbleImage} contentFit="cover" cachePolicy="memory-disk" recyclingKey={m.image_path} />
                    </Pressable>
                  ) : null}
                  {kind === "video" && m.image_path ? <VideoBubble uri={m.image_path} /> : null}
                  {kind === "file" ? <FileBubble name={m.attachment_name ?? t("chat.file")} mine={mine} /> : null}
                  {kind === "voice" && m.image_path ? (
                    <VoiceBubble uri={m.image_path} duration={m.duration_sec ?? null} mine={mine} />
                  ) : null}
                  {m.text ? (
                    <Text style={[styles.bubbleText, mine && { color: colors.white }, kind ? { marginTop: 4 } : null]}>{m.text}</Text>
                  ) : null}
                  <View style={styles.bubbleMeta}>
                    {m.edited_at ? <Text style={[styles.bubbleEdited, mine && { color: "rgba(255,255,255,0.75)" }]}>{t("chat.edited")} ·</Text> : null}
                    <Text style={[styles.bubbleTime, mine && { color: "rgba(255,255,255,0.75)" }]}>{clockTime(m.created_at)}</Text>
                    {mine ? <Ionicons name={read ? "checkmark-done" : "checkmark"} size={15} color={read ? "#9BE7FF" : "rgba(255,255,255,0.75)"} /> : null}
                  </View>
                </Pressable>
              </View>
            );
          })}
          {typing ? (
            <View style={styles.bubbleRow}>
              <Avatar profile={other} size={28} />
              <View style={[styles.bubble, styles.bubbleTheirs, styles.typingBubble]}>
                <Text style={styles.typingDots}>• • •</Text>
              </View>
            </View>
          ) : null}
        </ScrollView>

        {editing ? (
          <View style={styles.editBar}>
            <Ionicons name="create-outline" size={16} color={colors.primary} />
            <Text style={styles.editBarText} numberOfLines={1}>{t("chat.editing")}</Text>
            <Pressable onPress={cancelEdit} accessibilityLabel={t("common.cancel")} hitSlop={8}>
              <Ionicons name="close" size={20} color={colors.textMuted} />
            </Pressable>
          </View>
        ) : null}

        {blocked ? (
          <View style={styles.blockedComposer}>
            <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />
            <Text style={styles.blockedComposerText} numberOfLines={1}>
              {t("chat.blockedComposer", { name: displayName(other) })}
            </Text>
            <Pressable onPress={() => void unblockContact()} accessibilityRole="button">
              <Text style={styles.blockedBannerAction}>{t("chat.unblock")}</Text>
            </Pressable>
          </View>
        ) : recorderState.isRecording ? (
          <View style={styles.recordingBar}>
            <View style={styles.recDot} />
            <Text style={styles.recTime}>{formatDuration(recorderState.durationMillis)}</Text>
            <Text style={styles.recHint} numberOfLines={1}>{t("chat.recording")}</Text>
            <Pressable
              onPress={() => void finishRecording(false)}
              accessibilityLabel={t("chat.cancelRecording")}
              hitSlop={8}
              style={styles.recCancel}
            >
              <Ionicons name="trash-outline" size={20} color={colors.danger} />
            </Pressable>
            <Pressable onPress={() => void finishRecording(true)} accessibilityLabel={t("chat.send")} style={styles.sendBtn}>
              <Ionicons name="send" size={20} color={colors.white} />
            </Pressable>
          </View>
        ) : (
          <View style={styles.inputBar}>
            <Pressable onPress={() => setAttachOpen(true)} accessibilityLabel={t("chat.attach")} style={styles.attach}>
              <Ionicons name="attach" size={26} color={colors.primary} />
            </Pressable>
            <TextInput
              value={text}
              onChangeText={(v) => { setText(v); if (id && actorId) backend.emitTyping(id, actorId); }}
              placeholder={t("chat.typeMessage")}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              multiline
              onSubmitEditing={() => void send()}
            />
            {text.trim() ? (
              <Pressable onPress={() => void send()} accessibilityLabel={t("chat.send")} style={styles.sendBtn}>
                <Ionicons name="send" size={22} color={colors.white} />
              </Pressable>
            ) : (
              <Pressable onPress={() => void startRecording()} accessibilityLabel={t("chat.voiceMessage")} style={styles.micBtn}>
                <Ionicons name="mic" size={22} color={colors.white} />
              </Pressable>
            )}
          </View>
        )}
      </KeyboardAvoidingView>

      <ImageLightbox
        visible={!!photo}
        images={photo?.images ?? []}
        index={photo?.index ?? 0}
        onClose={() => setPhoto(null)}
      />

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <View style={styles.sheetScrim}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} accessibilityLabel={t("common.close")} />
          <View style={styles.sheet}>
            {blocked ? (
              <Pressable style={styles.sheetItem} onPress={() => void unblockContact()} accessibilityRole="button">
                <Ionicons name="person-add-outline" size={20} color={colors.success} />
                <Text style={styles.sheetText}>{t("chat.unblock")}</Text>
              </Pressable>
            ) : (
              <Pressable
                style={styles.sheetItem}
                onPress={() => { setMenuOpen(false); setConfirmBlock(true); }}
                accessibilityRole="button"
              >
                <Ionicons name="ban-outline" size={20} color={colors.danger} />
                <Text style={[styles.sheetText, { color: colors.danger }]}>{t("chat.block")}</Text>
              </Pressable>
            )}
            <Pressable style={[styles.sheetItem, styles.sheetCancel]} onPress={() => setMenuOpen(false)} accessibilityRole="button">
              <Text style={[styles.sheetText, { color: colors.textMuted }]}>{t("common.cancel")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={confirmBlock} transparent animationType="fade" onRequestClose={() => setConfirmBlock(false)}>
        <View style={styles.dialogScrim}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>{t("chat.blockTitle", { name: displayName(other) })}</Text>
            <Text style={styles.dialogBody}>{t("chat.blockBody")}</Text>
            <View style={styles.dialogActions}>
              <Pressable
                style={[styles.dialogBtn, styles.dialogCancel]}
                onPress={() => setConfirmBlock(false)}
                disabled={blockBusy}
                accessibilityRole="button"
              >
                <Text style={styles.dialogCancelText}>{t("common.cancel")}</Text>
              </Pressable>
              <Pressable
                style={[styles.dialogBtn, styles.dialogDanger]}
                onPress={() => void blockContact()}
                disabled={blockBusy}
                accessibilityRole="button"
              >
                <Text style={styles.dialogDangerText}>{blockBusy ? t("common.loading") : t("chat.block")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!actionMsg} transparent animationType="fade" onRequestClose={() => setActionMsg(null)}>
        <View style={styles.sheetScrim}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setActionMsg(null)} accessibilityLabel={t("common.close")} />
          <View style={styles.sheet}>
            {actionMsg?.text ? (
              <Pressable style={styles.sheetItem} onPress={() => actionMsg && startEdit(actionMsg)} accessibilityRole="button">
                <Ionicons name="create-outline" size={20} color={colors.text} />
                <Text style={styles.sheetText}>{t("chat.edit")}</Text>
              </Pressable>
            ) : null}
            <Pressable style={styles.sheetItem} onPress={() => actionMsg && void removeMessage(actionMsg)} accessibilityRole="button">
              <Ionicons name="trash-outline" size={20} color={colors.danger} />
              <Text style={[styles.sheetText, { color: colors.danger }]}>{t("chat.delete")}</Text>
            </Pressable>
            <Pressable style={[styles.sheetItem, styles.sheetCancel]} onPress={() => setActionMsg(null)} accessibilityRole="button">
              <Text style={[styles.sheetText, { color: colors.textMuted }]}>{t("common.cancel")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={attachOpen} transparent animationType="fade" onRequestClose={() => setAttachOpen(false)}>
        <View style={styles.sheetScrim}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setAttachOpen(false)} accessibilityLabel={t("common.close")} />
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{t("chat.shareTitle")}</Text>
            <Pressable style={styles.sheetItem} onPress={() => void pickPicture()} accessibilityRole="button">
              <View style={[styles.sheetIcon, { backgroundColor: colors.primarySoft }]}>
                <Ionicons name="image" size={20} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetText}>{t("chat.attachPicture")}</Text>
                <Text style={styles.sheetSub}>{t("chat.attachPictureHint")}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
            <Pressable style={styles.sheetItem} onPress={() => void pickVideo()} accessibilityRole="button">
              <View style={[styles.sheetIcon, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name="videocam" size={20} color={colors.accentDark} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetText}>{t("chat.attachVideo")}</Text>
                <Text style={styles.sheetSub}>{t("chat.attachVideoHint")}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
            <Pressable style={styles.sheetItem} onPress={() => void pickFile()} accessibilityRole="button">
              <View style={[styles.sheetIcon, { backgroundColor: colors.infoSoft }]}>
                <Ionicons name="document-attach" size={20} color={colors.info} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetText}>{t("chat.attachFile")}</Text>
                <Text style={styles.sheetSub}>{t("chat.attachFileHint")}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
            <Pressable style={[styles.sheetItem, styles.sheetCancel]} onPress={() => setAttachOpen(false)} accessibilityRole="button">
              <Text style={[styles.sheetText, { color: colors.textMuted }]}>{t("common.cancel")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={!!draft} transparent animationType="slide" onRequestClose={() => setDraft(null)}>
        <View style={styles.previewScrim}>
          <SafeAreaView style={styles.previewSafe} edges={["top", "bottom"]}>
            <View style={styles.previewHeader}>
              <Text style={styles.previewTitle}>
                {draft?.kind === "image"
                  ? t("chat.attachPicture")
                  : draft?.kind === "video"
                    ? t("chat.attachVideo")
                    : t("chat.attachFile")}
              </Text>
              <Pressable onPress={() => setDraft(null)} accessibilityLabel={t("common.close")} hitSlop={8}>
                <Ionicons name="close" size={24} color={colors.white} />
              </Pressable>
            </View>

            <View style={styles.previewBody}>
              {draft?.kind === "image" ? (
                <Image source={{ uri: draft.uri }} style={styles.previewImage} contentFit="contain" />
              ) : null}
              {draft?.kind === "video" ? <VideoBubble uri={draft.uri} /> : null}
              {draft?.kind === "file" ? (
                <View style={styles.previewCard}>
                  <FileBubble name={draft.name} mine={false} />
                </View>
              ) : null}
            </View>

            {text.trim() ? (
              <Text style={styles.previewCaption} numberOfLines={2}>{text.trim()}</Text>
            ) : null}

            <View style={styles.previewActions}>
              {draft?.kind === "image" ? (
                <Pressable style={[styles.previewBtn, styles.previewBtnGhost]} onPress={() => setCropping(true)} accessibilityRole="button">
                  <Ionicons name="crop-outline" size={18} color={colors.white} />
                  <Text style={styles.previewBtnGhostText}>{t("chat.crop")}</Text>
                </Pressable>
              ) : null}
              <Pressable style={[styles.previewBtn, styles.previewBtnPrimary]} onPress={() => void sendDraft()} accessibilityRole="button">
                <Ionicons name="send" size={18} color={colors.white} />
                <Text style={styles.previewBtnPrimaryText}>{t("chat.send")}</Text>
              </Pressable>
            </View>

            <ImageCropper
              uri={draft?.uri ?? ""}
              visible={cropping}
              onCancel={() => setCropping(false)}
              onDone={(uri) => {
                setDraft((d) => (d ? { ...d, uri } : d));
                setCropping(false);
              }}
            />
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerUser: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  headerName: { fontSize: 16, fontWeight: "800", color: colors.text },
  headerStatus: { fontSize: 12, color: colors.success, fontWeight: "600" },
  blockedBanner: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: colors.dangerSoft, borderBottomWidth: 1, borderBottomColor: colors.border },
  blockedBannerText: { flex: 1, fontSize: 12, fontWeight: "600", color: colors.danger },
  blockedBannerAction: { fontSize: 13, fontWeight: "800", color: colors.primary },
  blockedComposer: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, backgroundColor: colors.surfaceAlt, borderTopWidth: 1, borderTopColor: colors.border },
  blockedComposerText: { flex: 1, fontSize: 13, fontWeight: "600", color: colors.textMuted },
  messages: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.lg },
  bubbleRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, maxWidth: "85%" },
  bubbleRowMine: { alignSelf: "flex-end", flexDirection: "row-reverse" },
  bubble: { borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, maxWidth: "100%" },
  bubbleMine: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: colors.surface, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: colors.border },
  contextCard: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.xs, marginBottom: spacing.xs },
  contextCardMine: { backgroundColor: "rgba(255,255,255,0.18)" },
  contextThumb: { width: 38, height: 38, borderRadius: radius.sm },
  contextFallback: { backgroundColor: "rgba(255,255,255,0.25)", alignItems: "center", justifyContent: "center" },
  contextLabel: { fontSize: 10, fontWeight: "800", color: colors.primary, textTransform: "uppercase", letterSpacing: 0.4 },
  contextText: { fontSize: 12, color: colors.text, marginTop: 1 },
  bubbleText: { fontSize: 15, color: colors.text, lineHeight: 21 },
  bubbleImage: { width: 200, height: 160, borderRadius: radius.md, marginBottom: 4 },
  bubbleMeta: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 4, marginTop: 3 },
  bubbleTime: { fontSize: 11, color: colors.textMuted },
  bubbleEdited: { fontSize: 10, color: colors.textMuted, fontStyle: "italic" },
  typingBubble: { paddingVertical: spacing.md },
  typingDots: { fontSize: 16, color: colors.textMuted, letterSpacing: 2 },
  editBar: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: colors.primarySoft, borderTopWidth: 1, borderTopColor: colors.border },
  editBarText: { flex: 1, fontSize: 13, fontWeight: "700", color: colors.primary },
  inputBar: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  attach: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, paddingHorizontal: spacing.lg, paddingTop: 12, paddingBottom: 12, fontSize: 15, color: colors.text, backgroundColor: colors.background },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  micBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accentDark, alignItems: "center", justifyContent: "center" },
  recordingBar: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger },
  recTime: { fontSize: 14, fontWeight: "800", color: colors.text, fontVariant: ["tabular-nums"] },
  recHint: { flex: 1, fontSize: 12, fontWeight: "600", color: colors.danger },
  recCancel: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.dangerSoft, alignItems: "center", justifyContent: "center" },
  sheetScrim: { flex: 1, backgroundColor: colors.scrim, justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: spacing.sm, paddingBottom: spacing.lg, gap: spacing.xs },
  sheetTitle: { fontSize: 13, fontWeight: "800", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.6, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xs },
  sheetItem: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.md },
  sheetIcon: { width: 40, height: 40, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  sheetText: { fontSize: 16, fontWeight: "700", color: colors.text },
  sheetSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  sheetCancel: { marginTop: spacing.xs, backgroundColor: colors.surfaceAlt, justifyContent: "center" },
  previewScrim: { flex: 1, backgroundColor: "rgba(11,18,32,0.96)" },
  previewSafe: { flex: 1 },
  previewHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  previewTitle: { fontSize: 16, fontWeight: "800", color: colors.white },
  previewBody: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.lg },
  previewImage: { width: "100%", height: "100%", maxHeight: 520 },
  previewCard: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, width: "100%" },
  previewCaption: { fontSize: 13, color: "rgba(255,255,255,0.8)", paddingHorizontal: spacing.xl, paddingTop: spacing.md, textAlign: "center" },
  previewActions: { flexDirection: "row", gap: spacing.md, padding: spacing.lg },
  previewBtn: { flex: 1, height: 50, borderRadius: radius.full, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  previewBtnPrimary: { backgroundColor: colors.primary },
  previewBtnPrimaryText: { color: colors.white, fontWeight: "800", fontSize: 15 },
  previewBtnGhost: { backgroundColor: "rgba(255,255,255,0.14)" },
  previewBtnGhostText: { color: colors.white, fontWeight: "700", fontSize: 15 },
  dialogScrim: { flex: 1, backgroundColor: colors.scrim, alignItems: "center", justifyContent: "center", padding: spacing.xl },
  dialog: { width: "100%", maxWidth: 420, backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.xl, gap: spacing.sm },
  dialogTitle: { fontSize: 18, fontWeight: "800", color: colors.text },
  dialogBody: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  dialogActions: { flexDirection: "row", gap: spacing.md, marginTop: spacing.md },
  dialogBtn: { flex: 1, height: 48, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  dialogCancel: { backgroundColor: colors.surfaceAlt },
  dialogCancelText: { fontSize: 15, fontWeight: "800", color: colors.text },
  dialogDanger: { backgroundColor: colors.danger },
  dialogDangerText: { fontSize: 15, fontWeight: "800", color: colors.white },
});