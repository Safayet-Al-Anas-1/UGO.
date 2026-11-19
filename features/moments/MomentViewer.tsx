import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View, Text, Modal, Pressable, TextInput, Image, StyleSheet, PanResponder,
  useWindowDimensions, ScrollView, ActivityIndicator,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Avatar } from "@/components/Avatar";
import { colors, radius, spacing } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { displayName, type Moment, type Profile } from "@/lib/types";
import { timeAgo } from "@/lib/time";
import { APP_CONFIG } from "@/config/app.config";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById } from "@/stores/dataStore";
import { useMomentViewerStore } from "@/stores/momentViewerStore";
import { useInterestStore } from "@/stores/interestStore";
import { toast } from "@/stores/toastStore";

const REACTIONS = ["❤️", "😂", "👍", "🔥", "😮"];

function VideoMoment({ uri, paused, onEnded }: { uri: string; paused: boolean; onEnded: () => void }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.play();
  });
  useEffect(() => {
    if (paused) player.pause();
    else player.play();
  }, [paused, player]);
  useEffect(() => {
    const sub = player.addListener("playToEnd", onEnded);
    return () => sub.remove();
  }, [player, onEnded]);
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />;
}

export function MomentViewerHost() {
  const open = useMomentViewerStore((s) => s.open);
  return (
    <Modal visible={open} animationType="fade" transparent={false} onRequestClose={() => useMomentViewerStore.getState().close()}>
      {open ? <Viewer /> : null}
    </Modal>
  );
}

function Viewer() {
  const t = useT();
  const { width, height } = useWindowDimensions();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const close = useMomentViewerStore((s) => s.close);
  const startUserId = useMomentViewerStore((s) => s.userId);
  const startMomentId = useMomentViewerStore((s) => s.momentId);
  const moments = useDataStore((s) => s.moments);
  const profiles = useDataStore((s) => s.profiles);
  const seen = useDataStore((s) => s.seenMomentIds);

  const userOrder = useMemo(() => {
    const byUser = new Map<string, Moment[]>();
    for (const m of moments) {
      const l = byUser.get(m.user_id) ?? [];
      l.push(m);
      byUser.set(m.user_id, l);
    }
    const others = [...byUser.entries()]
      .filter(([id]) => id !== actorId)
      .map(([id, list]) => ({
        id,
        unseen: list.some((m) => !seen.includes(m.id)),
        latest: Math.max(...list.map((m) => new Date(m.created_at).getTime())),
      }))
      .sort((a, b) => Number(b.unseen) - Number(a.unseen) || b.latest - a.latest)
      .map((x) => x.id);
    return actorId && byUser.has(actorId) ? [actorId, ...others] : others;
  }, [moments, seen, actorId]);

  const [userId, setUserId] = useState<string | null>(startUserId ?? userOrder[0] ?? null);
  const playlist = useMemo(
    () => moments.filter((m) => m.user_id === userId).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    [moments, userId],
  );
  const [index, setIndex] = useState(() => {
    const i = playlist.findIndex((m) => m.id === startMomentId);
    if (i >= 0) return i;
    const firstUnseen = playlist.findIndex((m) => !seen.includes(m.id));
    return firstUnseen >= 0 ? firstUnseen : 0;
  });
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reply, setReply] = useState("");
  const [floatReact, setFloatReact] = useState<string | null>(null);
  const [showViewers, setShowViewers] = useState(false);
  const [viewers, setViewers] = useState<{ profile: Profile | null; at: string }[]>([]);
  const [sending, setSending] = useState(false);

  const current = playlist[index] ?? null;
  const currentId = current?.id ?? null;
  const owner = profileById(profiles, userId);
  const isOwner = userId === actorId;
  const duration = current?.media === "video" ? APP_CONFIG.momentVideoMaxSeconds : APP_CONFIG.momentPhotoSeconds;

  // Progress mirror so the auto-advance timer can resume after a press-hold pause.
  const progressRef = useRef(0);
  useEffect(() => { progressRef.current = progress; }, [progress]);
  const getProgress = useCallback(() => progressRef.current, []);

  const gotoMember = useCallback((dir: 1 | -1) => {
    const i = userOrder.indexOf(userId ?? "");
    const nextUser = userOrder[i + dir];
    if (nextUser) {
      setUserId(nextUser);
      setIndex(0);
      setProgress(0);
      progressRef.current = 0;
    } else if (dir === 1) {
      close();
    }
  }, [userOrder, userId, close]);

  const next = useCallback(() => {
    setProgress(0);
    progressRef.current = 0;
    if (index < playlist.length - 1) setIndex((i) => i + 1);
    else gotoMember(1);
  }, [index, playlist.length, gotoMember]);

  const prev = useCallback(() => {
    setProgress(0);
    progressRef.current = 0;
    if (index > 0) setIndex((i) => i - 1);
    else gotoMember(-1);
  }, [index, gotoMember]);

  // Mark seen on moment change (navigation handlers already reset progress).
  useEffect(() => {
    if (currentId && !isOwner && actorId) void backend.markMomentSeen(currentId, actorId);
  }, [currentId, isOwner, actorId]);

  // Auto-advance timer driven by elapsed time so pausing preserves position.
  useEffect(() => {
    if (paused || !currentId) return;
    const start = Date.now() - getProgress() * duration * 1000;
    const id = setInterval(() => {
      const p = Math.min(1, (Date.now() - start) / 1000 / duration);
      setProgress(p);
      if (p >= 1) {
        clearInterval(id);
        if (current && !isOwner && actorId) useInterestStore.getState().recordMoment(current, true);
        next();
      }
    }, 50);
    return () => clearInterval(id);
  }, [paused, currentId, duration, next, getProgress, current, isOwner, actorId]);

  // Gesture state lives in a ref; handlers reach it through deferred callbacks only.
  const gesture = useRef({ x: 0, y: 0, time: 0, moved: false });
  const grantGesture = useCallback((x: number, y: number) => {
    gesture.current = { x, y, time: Date.now(), moved: false };
  }, []);
  const markMoved = useCallback(() => { gesture.current.moved = true; }, []);
  const readGesture = useCallback(() => gesture.current, []);
  const elapsedSinceGrant = useCallback(() => Date.now() - gesture.current.time, []);

  // PanResponder handlers execute at gesture time, never during render; the ref rule misreads the factory.
  // eslint-disable-next-line react-hooks/refs
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => {
      setPaused(true);
      grantGesture(e.nativeEvent.pageX, e.nativeEvent.pageY);
    },
    onPanResponderMove: (_e, g) => {
      if (Math.abs(g.dx) > 10 || Math.abs(g.dy) > 10) markMoved();
    },
    onPanResponderRelease: (e, g) => {
      setPaused(false);
      const start = readGesture();
      const elapsed = elapsedSinceGrant();
      if (g.dy > 80 && Math.abs(g.dy) > Math.abs(g.dx)) { close(); return; }
      if (Math.abs(g.dx) > 60) { gotoMember(g.dx < 0 ? 1 : -1); return; }
      if (!start.moved && elapsed < 300) {
        const x = e.nativeEvent.pageX;
        if (x < width * 0.33) prev();
        else next();
      }
    },
  }), [width, close, gotoMember, next, prev, grantGesture, markMoved, readGesture, elapsedSinceGrant]);

  async function openViewers() {
    if (!current) return;
    const list = await backend.listMomentViews(current.id);
    setViewers(list.map((v) => ({ profile: profileById(profiles, v.viewer_id), at: v.viewed_at })));
    setShowViewers(true);
  }

  async function sendReply(text: string) {
    if (!text.trim() || !userId || !actorId || sending) return;
    setSending(true);
    try {
      const conv = await backend.startConversation(actorId, userId);
      await backend.sendMessage(actorId, conv, text.trim(), null);
      setReply("");
      setFloatReact("✉️");
      setTimeout(() => setFloatReact(null), 900);
    } catch {
      toast(t("chat.blockedCannotMessage"), "danger");
    } finally {
      setSending(false);
    }
  }

  if (!current) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={colors.white} />
        <Pressable onPress={close} style={{ marginTop: spacing.lg }}><Text style={{ color: colors.white }}>{t("common.close")}</Text></Pressable>
      </View>
    );
  }

  const bg = current.bg_color ?? "#1E56C8";

  return (
    <View style={styles.root} {...pan.panHandlers}>
      {/* Media layer */}
      {current.media === "photo" && current.media_path ? (
        <Image source={{ uri: current.media_path }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : current.media === "video" && current.media_path ? (
        <VideoMoment uri={current.media_path} paused={paused} onEnded={next} />
      ) : (
        <LinearGradient colors={[bg, shade(bg)]} style={[StyleSheet.absoluteFill, styles.textLayer]}>
          <Text style={styles.textMoment}>{current.text}</Text>
        </LinearGradient>
      )}
      <View style={styles.scrimTop} pointerEvents="none" />
      <View style={styles.scrimBottom} pointerEvents="none" />

      {/* Progress segments */}
      <View style={[styles.progressRow, { top: 12 }]} pointerEvents="none">
        {playlist.map((m, i) => (
          <View key={m.id} style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${i < index ? 100 : i === index ? progress * 100 : 0}%` }]} />
          </View>
        ))}
      </View>

      {/* Header */}
      <View style={[styles.header, { top: 28 }]}>
        <Avatar profile={owner} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={styles.ownerName}>{displayName(owner)}{isOwner ? " · " + t("moments.yourMoment") : ""}</Text>
          <Text style={styles.time}>{timeAgo(current.created_at, t)}</Text>
        </View>
        {isOwner ? (
          <Pressable onPress={openViewers} style={styles.viewersBtn} accessibilityRole="button">
            <Ionicons name="eye-outline" size={18} color={colors.white} />
            <Text style={styles.viewersText}>{t("moments.seenBy")}</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={close} accessibilityLabel={t("common.close")} style={styles.closeBtn}>
          <Ionicons name="close" size={26} color={colors.white} />
        </Pressable>
      </View>

      {/* Caption */}
      {current.caption ? (
        <View style={[styles.captionWrap, { bottom: isOwner ? 40 : 96 }]} pointerEvents="none">
          <Text style={styles.caption}>{current.caption}</Text>
        </View>
      ) : null}

      {/* Reply / react bar for others' moments */}
      {!isOwner ? (
        <View style={[styles.replyBar, { bottom: 24 }]}>
          <View style={styles.replyInput}>
            <TextInput
              value={reply}
              onChangeText={setReply}
              placeholder={t("moments.reply")}
              placeholderTextColor="rgba(255,255,255,0.6)"
              style={styles.replyText}
              onSubmitEditing={() => void sendReply(reply)}
            />
            <Pressable onPress={() => void sendReply(reply)} accessibilityLabel={t("chat.send")} disabled={sending}>
              <Ionicons name="send" size={22} color={colors.white} />
            </Pressable>
          </View>
          <View style={styles.reactions}>
            {REACTIONS.map((r) => (
              <Pressable key={r} onPress={() => { void sendReply(r); setFloatReact(r); setTimeout(() => setFloatReact(null), 900); }} accessibilityLabel={`${t("moments.react")} ${r}`}>
                <Text style={styles.reaction}>{r}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {floatReact ? <Text style={[styles.floatReact, { left: width / 2 - 40, top: height / 2 }]}>{floatReact}</Text> : null}

      {/* Owner viewer list */}
      <Modal visible={showViewers} transparent animationType="slide" onRequestClose={() => setShowViewers(false)}>
        <Pressable style={styles.sheetScrim} onPress={() => setShowViewers(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{t("moments.viewers")} · {viewers.length}</Text>
            <ScrollView style={{ maxHeight: 360 }}>
              {viewers.length === 0 ? <Text style={styles.emptyText}>{t("common.empty")}</Text> : null}
              {viewers.map((v, i) => (
                <View key={i} style={styles.viewerRow}>
                  <Avatar profile={v.profile} size={40} />
                  <Text style={styles.viewerName}>{displayName(v.profile)}</Text>
                  <Text style={styles.viewerTime}>{timeAgo(v.at, t)}</Text>
                </View>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function shade(hex: string): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = Math.max(0, ((n >> 16) & 255) - 50);
  const g = Math.max(0, ((n >> 8) & 255) - 50);
  const b = Math.max(0, (n & 255) - 50);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.navy },
  textLayer: { alignItems: "center", justifyContent: "center", padding: spacing.xxl },
  textMoment: { color: colors.white, fontSize: 30, fontWeight: "800", textAlign: "center", lineHeight: 40 },
  scrimTop: { position: "absolute", top: 0, left: 0, right: 0, height: 140, backgroundColor: "rgba(0,0,0,0.35)" },
  scrimBottom: { position: "absolute", bottom: 0, left: 0, right: 0, height: 160, backgroundColor: "rgba(0,0,0,0.4)" },
  progressRow: { position: "absolute", left: 12, right: 12, flexDirection: "row", gap: 4 },
  progressTrack: { flex: 1, height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.35)", overflow: "hidden" },
  progressFill: { height: 3, backgroundColor: colors.white, borderRadius: 2 },
  header: { position: "absolute", left: 12, right: 12, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  ownerName: { color: colors.white, fontWeight: "800", fontSize: 15 },
  time: { color: "rgba(255,255,255,0.75)", fontSize: 12 },
  closeBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  viewersBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full, backgroundColor: "rgba(255,255,255,0.2)" },
  viewersText: { color: colors.white, fontSize: 12, fontWeight: "700" },
  captionWrap: { position: "absolute", left: 16, right: 16 },
  caption: { color: colors.white, fontSize: 16, fontWeight: "600", textAlign: "center", textShadowColor: "rgba(0,0,0,0.5)", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  replyBar: { position: "absolute", left: 12, right: 12, gap: spacing.sm },
  replyInput: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderWidth: 1, borderColor: "rgba(255,255,255,0.6)", borderRadius: radius.full, paddingHorizontal: spacing.lg, height: 48, backgroundColor: "rgba(0,0,0,0.25)" },
  replyText: { flex: 1, color: colors.white, fontSize: 15, height: 46 },
  reactions: { flexDirection: "row", justifyContent: "center", gap: spacing.lg },
  reaction: { fontSize: 28 },
  floatReact: { position: "absolute", fontSize: 72 },
  sheetScrim: { flex: 1, backgroundColor: colors.scrim, justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.white, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: spacing.lg, paddingBottom: spacing.xxl },
  sheetHandle: { alignSelf: "center", width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: spacing.md },
  sheetTitle: { fontSize: 18, fontWeight: "800", color: colors.text, marginBottom: spacing.md },
  emptyText: { color: colors.textMuted, textAlign: "center", padding: spacing.lg },
  viewerRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm },
  viewerName: { flex: 1, fontSize: 15, fontWeight: "600", color: colors.text },
  viewerTime: { fontSize: 12, color: colors.textMuted },
});