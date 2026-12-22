import React from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Icon } from "@/components/Icon";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useVideoPlayer, VideoView } from "expo-video";
import { colors, radius, useThemedStyles } from "@/constants/theme";

const BARS = [10, 16, 8, 20, 12, 18, 9, 15, 11, 19, 8, 14];

function formatTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function VoiceBubble({ uri, duration, mine }: { uri: string; duration: number | null; mine: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  const total = status.duration || duration || 0;
  const progress = total > 0 ? Math.min(1, status.currentTime / total) : 0;

  function toggle() {
    if (status.playing) {
      player.pause();
      return;
    }
    if (status.didJustFinish || (total > 0 && status.currentTime >= total - 0.2)) void player.seekTo(0);
    player.play();
  }

  return (
    <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel="Voice message" style={styles.voice}>
      <View style={[styles.voiceBtn, mine && styles.voiceBtnMine]}>
        <Icon name={status.playing ? "pause" : "play"} size={18} color={mine ? colors.primary : colors.white} />
      </View>
      <View style={styles.bars}>
        {BARS.map((h, i) => (
          <View
            key={i}
            style={[
              styles.bar,
              { height: h },
              mine ? styles.barMine : styles.barTheirs,
              i / BARS.length < progress && (mine ? styles.barMineActive : styles.barTheirsActive),
            ]}
          />
        ))}
      </View>
      <Text style={[styles.voiceTime, mine && { color: "rgba(255,255,255,0.9)" }]}>
        {formatTime(status.playing ? status.currentTime : total)}
      </Text>
    </Pressable>
  );
}

export function VideoBubble({ uri }: { uri: string }) {
  const styles = useThemedStyles(makeStyles);
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });
  return <VideoView player={player} style={styles.video} contentFit="cover" nativeControls />;
}

export function FileBubble({ name, mine }: { name: string; mine: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const ext = name.includes(".") ? name.split(".").pop()!.toUpperCase() : "FILE";
  return (
    <View style={styles.file}>
      <View style={[styles.fileIcon, mine && styles.fileIconMine]}>
        <Icon name="document-text" size={20} color={mine ? colors.primary : colors.white} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.fileName, mine && { color: colors.white }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.fileMeta, mine && { color: "rgba(255,255,255,0.75)" }]}>{ext}</Text>
      </View>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  voice: { flexDirection: "row", alignItems: "center", gap: 8, minWidth: 190, paddingVertical: 2 },
  voiceBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primarySolid, alignItems: "center", justifyContent: "center" },
  voiceBtnMine: { backgroundColor: colors.white },
  bars: { flex: 1, flexDirection: "row", alignItems: "center", gap: 2, height: 24 },
  bar: { width: 3, borderRadius: 2 },
  barTheirs: { backgroundColor: colors.borderStrong },
  barTheirsActive: { backgroundColor: colors.primarySolid },
  barMine: { backgroundColor: "rgba(255,255,255,0.45)" },
  barMineActive: { backgroundColor: colors.white },
  voiceTime: { fontSize: 11, fontWeight: "700", color: colors.textMuted },
  video: { width: 220, height: 160, borderRadius: radius.md, marginBottom: 4, backgroundColor: "#000" },
  file: { flexDirection: "row", alignItems: "center", gap: 10, minWidth: 190, paddingVertical: 2 },
  fileIcon: { width: 38, height: 38, borderRadius: radius.sm, backgroundColor: colors.primarySolid, alignItems: "center", justifyContent: "center" },
  fileIconMine: { backgroundColor: colors.white },
  fileName: { fontSize: 14, fontWeight: "700", color: colors.text },
  fileMeta: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
});
