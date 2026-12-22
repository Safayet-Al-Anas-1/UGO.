import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { Loading } from "@/components/ui";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { displayName } from "@/lib/types";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore } from "@/stores/dataStore";

function clock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function Control({
  icon,
  label,
  active,
  onPress,
}: {
  icon: string;
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.control, active && styles.controlActive]}
    >
      <Icon name={icon} size={24} color={active ? colors.navy : colors.white} />
    </Pressable>
  );
}

export default function CallScreen() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string; mode?: string }>();
  const id = params.id;
  const mode = params.mode === "video" ? "video" : "audio";
  const { height } = useWindowDimensions();
  const compact = height < 640;

  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const conversations = useDataStore((s) => s.conversations);
  const summary = conversations.find((c) => c.conversation.id === id);
  const other = summary?.members.find((m) => m.id !== actorId) ?? null;

  const [connected, setConnected] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(true);
  const [cameraOn, setCameraOn] = useState(mode === "video");
  const [permission, requestPermission] = useCameraPermissions();

  useEffect(() => {
    const ring = setTimeout(() => setConnected(true), 2400);
    return () => clearTimeout(ring);
  }, []);

  useEffect(() => {
    if (!connected) return;
    const timer = setInterval(() => setElapsed((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [connected]);

  useEffect(() => {
    if (mode !== "video" || !permission || permission.granted || !permission.canAskAgain) return;
    void requestPermission();
  }, [mode, permission, requestPermission]);

  if (!summary) return <Loading />;

  const name = displayName(other);

  function endCall() {
    router.back();
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.topBar}>
        <Pressable onPress={endCall} accessibilityRole="button" accessibilityLabel={t("common.back")} hitSlop={8}>
          <Icon name="chevron-down" size={26} color={colors.white} />
        </Pressable>
        <View style={styles.modePill}>
          <Icon name={mode === "video" ? "videocam" : "call"} size={14} color={colors.white} />
          <Text style={styles.modeText}>{mode === "video" ? t("call.videoTitle") : t("call.audioTitle")}</Text>
        </View>
        <View style={{ width: 26 }} />
      </View>

      <View style={styles.stage}>
        {mode === "video" ? (
          <>
            <View style={styles.remote}>
              <Avatar profile={other} size={compact ? 92 : 116} />
              <Text style={[styles.name, compact && styles.nameCompact]}>{name}</Text>
              <View style={styles.statusRow}>
                <View style={[styles.statusDot, connected ? styles.statusDotLive : null]} />
                <Text style={styles.status}>
                  {connected ? `${t("call.connected")} · ${clock(elapsed)}` : t("call.calling", { name })}
                </Text>
              </View>
            </View>

            <View style={styles.selfTile}>
              {cameraOn && permission?.granted ? (
                <CameraView style={StyleSheet.absoluteFill} facing="front" />
              ) : (
                <View style={styles.selfPlaceholder}>
                  <Icon name="videocam-off" size={22} color="rgba(255,255,255,0.7)" />
                </View>
              )}
              <View style={styles.selfLabelWrap}>
                <Text style={styles.selfLabel}>{t("call.you")}</Text>
              </View>
            </View>
          </>
        ) : (
          <View style={styles.remote}>
            <View style={[styles.haloOuter, compact && styles.haloOuterCompact]}>
              <View style={[styles.haloInner, compact && styles.haloInnerCompact]}>
                <Avatar profile={other} size={compact ? 84 : 112} />
              </View>
            </View>
            <Text style={[styles.name, compact && styles.nameCompact]}>{name}</Text>
            <View style={styles.statusRow}>
              <View style={[styles.statusDot, connected ? styles.statusDotLive : null]} />
              <Text style={styles.status}>
                {connected ? `${t("call.connected")} · ${clock(elapsed)}` : t("call.ringing")}
              </Text>
            </View>
          </View>
        )}
      </View>

      <Text style={styles.demoNote}>{t("call.demoNote")}</Text>

      <View style={styles.controls}>
        <Control
          icon={muted ? "mic-off" : "mic"}
          label={muted ? t("call.unmute") : t("call.mute")}
          active={muted}
          onPress={() => setMuted((v) => !v)}
        />
        <Control
          icon={speaker ? "volume-high" : "volume-mute"}
          label={t("call.speaker")}
          active={!speaker}
          onPress={() => setSpeaker((v) => !v)}
        />
        {mode === "video" ? (
          <Control
            icon={cameraOn ? "videocam" : "videocam-off"}
            label={cameraOn ? t("call.cameraOff") : t("call.camera")}
            active={!cameraOn}
            onPress={() => setCameraOn((v) => !v)}
          />
        ) : null}
        <Pressable onPress={endCall} accessibilityRole="button" accessibilityLabel={t("call.end")} style={styles.endBtn}>
          <Icon name="call" size={26} color={colors.white} style={styles.endIcon} />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.navy },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  modePill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.full, backgroundColor: "rgba(255,255,255,0.12)" },
  modeText: { fontSize: 12, fontWeight: "800", color: colors.white },
  stage: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl },
  remote: { alignItems: "center", gap: spacing.md },
  name: { fontSize: 24, fontWeight: "800", color: colors.white, textAlign: "center" },
  nameCompact: { fontSize: 20 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.warning },
  statusDotLive: { backgroundColor: colors.success },
  status: { fontSize: 13, fontWeight: "600", color: "rgba(255,255,255,0.78)" },
  haloOuter: { width: 176, height: 176, borderRadius: 88, backgroundColor: "rgba(245,185,33,0.10)", alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  haloOuterCompact: { width: 132, height: 132, borderRadius: 66, marginBottom: spacing.sm },
  haloInner: { width: 144, height: 144, borderRadius: 72, backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center" },
  haloInnerCompact: { width: 108, height: 108, borderRadius: 54 },
  selfTile: { position: "absolute", top: spacing.lg, right: spacing.lg, width: 96, height: 132, borderRadius: radius.lg, overflow: "hidden", backgroundColor: "#16233B", borderWidth: 1, borderColor: "rgba(255,255,255,0.2)" },
  selfPlaceholder: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  selfLabelWrap: { position: "absolute", left: 0, right: 0, bottom: 0, paddingVertical: 4, alignItems: "center", backgroundColor: "rgba(11,18,32,0.65)" },
  selfLabel: { fontSize: 11, fontWeight: "700", color: colors.white },
  demoNote: { fontSize: 11, color: "rgba(255,255,255,0.55)", textAlign: "center", paddingHorizontal: spacing.xxl, paddingTop: spacing.md },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.lg, paddingVertical: spacing.xl },
  control: { width: 58, height: 58, borderRadius: 29, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  controlActive: { backgroundColor: colors.white },
  endBtn: { width: 66, height: 66, borderRadius: 33, backgroundColor: colors.danger, alignItems: "center", justifyContent: "center", marginLeft: spacing.sm },
  endIcon: { transform: [{ rotate: "135deg" }] },
});
