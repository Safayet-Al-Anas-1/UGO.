import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/Icon";
import { Image } from "expo-image";
import { useIsFocused } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import Svg, { Circle } from "react-native-svg";
import { colors, radius, useThemedStyles } from "@/constants/theme";
import { perfLog } from "@/lib/chatVideo";
import { useVideoStore } from "@/stores/videoStore";

const WIDTH = 220;
const HEIGHT = 160;

type Props = {
  messageId: string;
  uri: string;
  /** Small JPEG stored with the message; the list never loads the video itself. */
  thumb?: string | null;
  /** 0..1 while the sender's own copy is still uploading, null once settled. */
  progress?: number | null;
  failed?: boolean;
  failedText?: string;
  onRetry?: () => void;
};

/**
 * Receiving side: only the thumbnail is drawn until a tap, so scrolling a chat
 * never downloads a video. Tapping mounts one expo-video player that streams the
 * file, shows a spinner while it buffers and plays with sound.
 */
export function ChatVideoBubble({ messageId, uri, thumb, progress = null, failed = false, failedText, onRetry }: Props) {
  const styles = useThemedStyles(makeStyles);
  const focused = useIsFocused();
  const activeId = useVideoStore((s) => s.activeId);
  const setActive = useVideoStore((s) => s.setActive);
  const [open, setOpen] = useState(false);

  const uploading = progress !== null;
  const playing = open && !uploading && !failed && focused && activeId === messageId;

  // Another video took over, or the screen lost focus: stop immediately.
  useEffect(() => {
    if (open && (!focused || activeId !== messageId)) setOpen(false);
  }, [open, focused, activeId, messageId]);

  useEffect(
    () => () => {
      if (useVideoStore.getState().activeId === messageId) useVideoStore.getState().setActive(null);
    },
    [messageId],
  );

  function openVideo() {
    setActive(messageId);
    setOpen(true);
  }

  return (
    <View style={styles.frame}>
      {playing ? (
        <ChatVideoPlayer uri={uri} />
      ) : (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={uploading ? undefined : failed ? onRetry : openVideo}
          accessibilityRole="button"
          accessibilityLabel={failed ? failedText : "Play video"}
        >
          {thumb ? (
            <Image
              source={{ uri: thumb }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              cachePolicy="memory-disk"
              recyclingKey={thumb}
              transition={120}
            />
          ) : (
            <View style={[StyleSheet.absoluteFill, styles.placeholder]} />
          )}

          {uploading ? (
            <ProgressRing progress={progress ?? 0} />
          ) : failed ? (
            <View style={styles.failedPill}>
              <Icon name="refresh" size={13} color={colors.white} />
              <Text style={styles.failedText} numberOfLines={2}>
                {failedText}
              </Text>
            </View>
          ) : (
            <View style={styles.playCircle}>
              <Icon name="play" size={22} color={colors.white} style={{ marginLeft: 2 }} />
            </View>
          )}
        </Pressable>
      )}
    </View>
  );
}

function ProgressRing({ progress }: { progress: number }) {
  const styles = useThemedStyles(makeStyles);
  const size = 46;
  const stroke = 4;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  return (
    <View style={styles.ringWrap} pointerEvents="none">
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.35)" strokeWidth={stroke} fill="rgba(11,18,32,0.35)" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={colors.white}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - Math.min(1, Math.max(0, progress)))}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={styles.ringText}>{Math.round(progress * 100)}%</Text>
    </View>
  );
}

function ChatVideoPlayer({ uri }: { uri: string }) {
  const styles = useThemedStyles(makeStyles);
  const muted = useVideoStore((s) => s.muted);
  const toggleMuted = useVideoStore((s) => s.toggleMuted);
  const [buffering, setBuffering] = useState(true);

  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.volume = 1;
    p.muted = useVideoStore.getState().muted;
    p.play();
  });

  // expo-video players are imperative objects; the compiler's immutability rule misreads the assignments.
  /* eslint-disable react-hooks/immutability */
  useEffect(() => {
    player.muted = muted;
    player.volume = 1;
  }, [player, muted]);
  /* eslint-enable react-hooks/immutability */

  useEffect(() => {
    const startedAt = Date.now();
    let logged = false;
    const subscription = player.addListener("statusChange", ({ status }) => {
      setBuffering(status === "loading");
      if (status !== "loading" && !logged) {
        logged = true;
        perfLog("first frame", Date.now() - startedAt);
      }
    });
    return () => subscription.remove();
  }, [player]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls />
      {buffering ? (
        <View style={styles.buffering} pointerEvents="none">
          <ActivityIndicator color={colors.white} />
        </View>
      ) : null}
      <Pressable
        onPress={toggleMuted}
        style={styles.soundBtn}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={muted ? "Unmute video" : "Mute video"}
        accessibilityState={{ selected: muted }}
      >
        <Icon name={muted ? "volume-mute" : "volume-high"} size={14} color={colors.white} />
      </Pressable>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  frame: { width: WIDTH, height: HEIGHT, borderRadius: radius.md, overflow: "hidden", backgroundColor: "#000", marginBottom: 4 },
  placeholder: { backgroundColor: "#111827" },
  playCircle: {
    position: "absolute", top: HEIGHT / 2 - 22, left: WIDTH / 2 - 22, width: 44, height: 44, borderRadius: 22,
    backgroundColor: "rgba(11,18,32,0.5)", alignItems: "center", justifyContent: "center",
  },
  ringWrap: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  ringText: { position: "absolute", color: colors.white, fontSize: 11, fontWeight: "800", fontVariant: ["tabular-nums"] },
  failedPill: {
    position: "absolute", left: 10, right: 10, bottom: 34, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.full, backgroundColor: "rgba(11,18,32,0.72)",
  },
  failedText: { color: colors.white, fontSize: 11, fontWeight: "700", flexShrink: 1, textAlign: "center" },
  buffering: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(11,18,32,0.25)" },
  soundBtn: {
    position: "absolute", right: 8, top: 8, width: 28, height: 28, borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center",
  },
});
