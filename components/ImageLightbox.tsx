import React, { useRef, useState } from "react";
import { Modal, View, Text, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, radius, spacing } from "@/constants/theme";
import { useT } from "@/i18n";
import { saveImageToDevice } from "@/lib/saveMedia";

type Props = {
  visible: boolean;
  images: string[];
  index?: number;
  onClose: () => void;
};

const MAX_SCALE = 4;
const DOUBLE_ZOOM = 2.5;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

type Gesture = {
  mode: "drag" | "pinch";
  startX: number;
  startY: number;
  startScale: number;
  startOffsetX: number;
  startOffsetY: number;
  pinchDist: number;
  moved: boolean;
  lastTapAt: number;
};

export function ImageLightbox({ visible, images, index = 0, onClose }: Props) {
  const t = useT();
  const { width, height } = useWindowDimensions();
  const [current, setCurrent] = useState(Math.min(index, Math.max(0, images.length - 1)));
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragY, setDragY] = useState(0);
  const [saveNotice, setSaveNotice] = useState<{ text: string; tone: "success" | "danger" } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef(0);

  // Reopening or a new starting index resets the viewer.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setCurrent(Math.min(index, Math.max(0, images.length - 1)));
      setScale(1);
      setOffset({ x: 0, y: 0 });
      setDragY(0);
    }
  }
  const [lastIndex, setLastIndex] = useState(index);
  if (index !== lastIndex) {
    setLastIndex(index);
    setCurrent(Math.min(index, Math.max(0, images.length - 1)));
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setDragY(0);
  }

  function resetZoom() {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }

  function go(delta: number) {
    setCurrent((c) => clamp(c + delta, 0, Math.max(0, images.length - 1)));
    resetZoom();
    setDragY(0);
  }

  function toggleZoom() {
    if (scale > 1) resetZoom();
    else setScale(DOUBLE_ZOOM);
  }

  async function saveCurrent() {
    const outcome = await saveImageToDevice(images[clamp(current, 0, images.length - 1)]);
    setSaveNotice(
      outcome === "saved"
        ? { text: t("common.photoSaved"), tone: "success" }
        : outcome === "denied"
          ? { text: t("common.permissionNeeded"), tone: "danger" }
          : { text: t("common.saveFailed"), tone: "danger" },
    );
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setSaveNotice(null), 2600);
  }

  function onGrant(px: number, py: number, touches: readonly { pageX: number; pageY: number }[]) {
    if (touches.length >= 2) {
      const [a, b] = touches;
      gesture.current = {
        mode: "pinch",
        startX: px, startY: py,
        startScale: scale,
        startOffsetX: offset.x, startOffsetY: offset.y,
        pinchDist: Math.max(1, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY)),
        moved: false,
        lastTapAt: lastTap.current,
      };
      return;
    }
    gesture.current = {
      mode: "drag",
      startX: px, startY: py,
      startScale: scale,
      startOffsetX: offset.x, startOffsetY: offset.y,
      pinchDist: 1,
      moved: false,
      lastTapAt: lastTap.current,
    };
  }

  function onMove(px: number, py: number, touches: readonly { pageX: number; pageY: number }[]) {
    const g = gesture.current;
    if (!g) return;
    if (touches.length >= 2) {
      if (g.mode !== "pinch") {
        const [a, b] = touches;
        g.mode = "pinch";
        g.startScale = scale;
        g.pinchDist = Math.max(1, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY));
        g.startX = px;
        g.startY = py;
        return;
      }
      const [a, b] = touches;
      const dist = Math.max(1, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY));
      setScale(clamp(g.startScale * (dist / g.pinchDist), 1, MAX_SCALE));
      g.moved = true;
      return;
    }
    const dx = px - g.startX;
    const dy = py - g.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) g.moved = true;
    if (scale > 1) {
      setOffset({ x: g.startOffsetX + dx, y: g.startOffsetY + dy });
    } else if (dy > 0 && Math.abs(dy) > Math.abs(dx)) {
      setDragY(dy);
    }
  }

  function onRelease(px: number, py: number) {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const dx = px - g.startX;
    const dy = py - g.startY;

    if (g.mode === "pinch") {
      if (scale <= 1.02) resetZoom();
      return;
    }

    if (!g.moved) {
      const now = Date.now();
      if (now - lastTap.current < 280) {
        lastTap.current = 0;
        toggleZoom();
      } else {
        lastTap.current = now;
      }
      return;
    }

    if (scale > 1) {
      const maxX = (width * (scale - 1)) / 2;
      const maxY = (height * (scale - 1)) / 2;
      setOffset({ x: clamp(offset.x, -maxX, maxX), y: clamp(offset.y, -maxY, maxY) });
      return;
    }

    if (dy > 110) {
      onClose();
      return;
    }
    setDragY(0);
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) && images.length > 1) {
      go(dx < 0 ? 1 : -1);
    }
  }

  if (images.length === 0) return null;
  const uri = images[clamp(current, 0, images.length - 1)];
  const backdrop = 1 - Math.min(dragY / 500, 0.7);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: `rgba(4,8,16,${backdrop})` }]}>
        <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
          <View style={styles.topBar}>
            <Pressable onPress={onClose} style={styles.circleBtn} accessibilityRole="button" accessibilityLabel={t("common.close")}>
              <Ionicons name="close" size={26} color={colors.white} />
            </Pressable>
            {images.length > 1 ? (
              <Text style={styles.counter}>{current + 1} / {images.length}</Text>
            ) : <View />}
            <Pressable onPress={() => void saveCurrent()} style={styles.circleBtn} accessibilityRole="button" accessibilityLabel={t("common.savePhoto")}>
              <Ionicons name="download-outline" size={24} color={colors.white} />
            </Pressable>
          </View>

          {saveNotice ? (
            <View style={[styles.notice, saveNotice.tone === "danger" && styles.noticeDanger]} pointerEvents="none">
              <Ionicons
                name={saveNotice.tone === "success" ? "checkmark-circle" : "alert-circle"}
                size={18}
                color={saveNotice.tone === "success" ? colors.success : colors.danger}
              />
              <Text style={styles.noticeText}>{saveNotice.text}</Text>
            </View>
          ) : null}

          <View
            style={styles.stage}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderTerminationRequest={() => false}
            onResponderGrant={(e) => {
              const n = e.nativeEvent;
              onGrant(n.pageX, n.pageY, n.touches ?? []);
            }}
            onResponderMove={(e) => {
              const n = e.nativeEvent;
              onMove(n.pageX, n.pageY, n.touches ?? []);
            }}
            onResponderRelease={(e) => {
              const n = e.nativeEvent;
              onRelease(n.pageX, n.pageY);
            }}
            onResponderTerminate={() => { gesture.current = null; setDragY(0); }}
          >
            <Image
              source={{ uri }}
              contentFit="contain"
              cachePolicy="memory-disk"
              style={[
                styles.image,
                {
                  opacity: scale > 1 ? 1 : 1 - Math.min(dragY / 700, 0.5),
                  transform: [{ translateX: offset.x }, { translateY: offset.y + dragY }, { scale }],
                },
              ]}
            />
          </View>

          {images.length > 1 ? (
            <View style={styles.footer}>
              <Pressable
                onPress={() => go(-1)}
                disabled={current === 0}
                style={[styles.circleBtn, current === 0 && styles.disabled]}
                accessibilityRole="button"
                accessibilityLabel={t("common.previous")}
              >
                <Ionicons name="chevron-back" size={26} color={colors.white} />
              </Pressable>
              <View style={styles.dots}>
                {images.map((_, i) => (
                  <View key={i} style={[styles.dot, i === current && styles.dotActive]} />
                ))}
              </View>
              <Pressable
                onPress={() => go(1)}
                disabled={current === images.length - 1}
                style={[styles.circleBtn, current === images.length - 1 && styles.disabled]}
                accessibilityRole="button"
                accessibilityLabel={t("common.next")}
              >
                <Ionicons name="chevron-forward" size={26} color={colors.white} />
              </Pressable>
            </View>
          ) : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1 },
  topBar: { height: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md },
  counter: { color: colors.white, fontSize: 15, fontWeight: "700" },
  circleBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.3 },
  notice: { position: "absolute", top: 64, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.white, borderRadius: radius.full, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, zIndex: 30 },
  noticeDanger: { backgroundColor: colors.dangerSoft },
  noticeText: { fontSize: 13, fontWeight: "700", color: colors.text },
  stage: { flex: 1, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  image: { width: "100%", height: "100%" },
  footer: { height: 72, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.xl },
  dots: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.35)" },
  dotActive: { backgroundColor: colors.white, width: 18, borderRadius: 4 },
});
