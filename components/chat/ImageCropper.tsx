import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, Image, ActivityIndicator, useWindowDimensions, type GestureResponderEvent } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon } from "@/components/Icon";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { Chip } from "@/components/ui";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";

type Props = {
  uri: string;
  visible: boolean;
  onCancel: () => void;
  onDone: (uri: string) => void;
};

type Shape = "free" | "square" | "portrait" | "wide";
type Viewport = { uri: string; zoom: number; x: number; y: number };
type Gesture = {
  mode: "drag" | "pinch";
  startZoom: number;
  startX: number;
  startY: number;
  pinchDist: number;
  fromX: number;
  fromY: number;
};

const MAX_ZOOM = 4;

const SHAPES: { key: Shape; ratio: number | null; labelKey: string }[] = [
  { key: "free", ratio: null, labelKey: "chat.cropFree" },
  { key: "square", ratio: 1, labelKey: "chat.cropSquare" },
  { key: "portrait", ratio: 4 / 5, labelKey: "chat.cropPortrait" },
  { key: "wide", ratio: 16 / 9, labelKey: "chat.cropWide" },
];

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const touchDist = (a: { pageX: number; pageY: number }, b: { pageX: number; pageY: number }) =>
  Math.max(1, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY));

export function ImageCropper({ uri, visible, onCancel, onDone }: Props) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { width, height } = useWindowDimensions();
  const viewportW = Math.min(width - 32, 420);
  // Reserve room for the zoom row, hint and gaps; on short windows the
  // preview must shrink or it overflows and covers the shape chips.
  const [bodyH, setBodyH] = useState(0);
  const viewportH = Math.max(
    96,
    Math.min(bodyH ? bodyH - 104 : Math.round(height * 0.5), 470, Math.round(height * 0.55)),
  );
  const [measured, setMeasured] = useState<{ uri: string; w: number; h: number } | null>(null);
  const [shape, setShape] = useState<Shape>("free");
  const [viewport, setViewport] = useState<Viewport>({ uri: "", zoom: 1, x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const gesture = useRef<Gesture | null>(null);

  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setViewport({ uri, zoom: 1, x: 0, y: 0 });
  }

  const dims = measured && measured.uri === uri ? measured : null;
  const view = viewport.uri === uri ? viewport : { uri, zoom: 1, x: 0, y: 0 };

  function applyView(next: Viewport) {
    setViewport(next);
  }

  useEffect(() => {
    if (!visible) return;
    let active = true;
    Image.getSize(
      uri,
      (w, h) => {
        if (active) setMeasured({ uri, w, h });
      },
      () => {
        if (active) setMeasured({ uri, w: viewportW, h: viewportH });
      },
    );
    return () => {
      active = false;
    };
  }, [uri, visible, viewportW, viewportH]);

  // Image box at zoom 1 (contain), so the frame can size itself from pixels.
  const layout = useMemo(() => {
    if (!dims) return null;
    const base = Math.min(viewportW / dims.w, viewportH / dims.h);
    return { base, dw: dims.w * base, dh: dims.h * base };
  }, [dims, viewportW, viewportH]);

  const ratio = shape === "free" ? (dims ? dims.w / dims.h : 1) : SHAPES.find((s) => s.key === shape)!.ratio!;
  const maxW = viewportW * 0.86;
  const maxH = viewportH * 0.86;
  const frameW = Math.min(maxW, maxH * ratio);
  const frameH = Math.min(frameW / ratio, maxH);

  // At zoom 1 the photo must fully cover the frame (no empty corners).
  const coverScale = layout ? Math.max(frameW / layout.dw, frameH / layout.dh) : 1;
  const displayScale = layout ? layout.base * coverScale * view.zoom : 1;
  const imgW = dims ? dims.w * displayScale : 0;
  const imgH = dims ? dims.h * displayScale : 0;
  const maxPanX = Math.max(0, (imgW - frameW) / 2);
  const maxPanY = Math.max(0, (imgH - frameH) / 2);
  const panX = clamp(view.x, -maxPanX, maxPanX);
  const panY = clamp(view.y, -maxPanY, maxPanY);
  const frameLeft = (viewportW - frameW) / 2;
  const frameTop = (viewportH - frameH) / 2;
  const imgLeft = (viewportW - imgW) / 2 + panX;
  const imgTop = (viewportH - imgH) / 2 + panY;

  function grant(e: GestureResponderEvent) {
    const n = e.nativeEvent;
    const touches = n.touches ?? [];
    if (touches.length >= 2) {
      const [a, b] = touches;
      gesture.current = {
        mode: "pinch",
        startZoom: view.zoom,
        startX: view.x,
        startY: view.y,
        pinchDist: touchDist(a, b),
        fromX: (a.pageX + b.pageX) / 2,
        fromY: (a.pageY + b.pageY) / 2,
      };
      return;
    }
    gesture.current = {
      mode: "drag",
      startZoom: view.zoom,
      startX: view.x,
      startY: view.y,
      pinchDist: 1,
      fromX: n.pageX,
      fromY: n.pageY,
    };
  }

  function move(e: GestureResponderEvent) {
    const g = gesture.current;
    if (!g) return;
    const n = e.nativeEvent;
    const touches = n.touches ?? [];
    if (touches.length >= 2) {
      const [a, b] = touches;
      const midX = (a.pageX + b.pageX) / 2;
      const midY = (a.pageY + b.pageY) / 2;
      if (g.mode !== "pinch") {
        g.mode = "pinch";
        g.startZoom = view.zoom;
        g.startX = view.x;
        g.startY = view.y;
        g.pinchDist = touchDist(a, b);
        g.fromX = midX;
        g.fromY = midY;
        return;
      }
      applyView({
        uri,
        zoom: clamp(g.startZoom * (touchDist(a, b) / g.pinchDist), 1, MAX_ZOOM),
        x: g.startX + (midX - g.fromX),
        y: g.startY + (midY - g.fromY),
      });
      return;
    }
    if (g.mode === "pinch") {
      // A finger lifted mid-pinch: keep following the remaining one as a drag.
      g.mode = "drag";
      g.startZoom = view.zoom;
      g.startX = view.x;
      g.startY = view.y;
      g.fromX = n.pageX;
      g.fromY = n.pageY;
      return;
    }
    applyView({ uri, zoom: g.startZoom, x: g.startX + (n.pageX - g.fromX), y: g.startY + (n.pageY - g.fromY) });
  }

  function release() {
    gesture.current = null;
    applyView({ ...view, x: clamp(view.x, -maxPanX, maxPanX), y: clamp(view.y, -maxPanY, maxPanY) });
  }

  function bumpZoom(factor: number) {
    applyView({ ...view, zoom: clamp(Math.round(view.zoom * factor * 100) / 100, 1, MAX_ZOOM) });
  }

  function chooseShape(key: Shape) {
    setShape(key);
    applyView({ ...view, x: 0, y: 0 });
  }

  async function apply() {
    if (!layout || !dims || busy) return;
    setBusy(true);
    try {
      const cropW = Math.min(dims.w, frameW / displayScale);
      const cropH = Math.min(dims.h, frameH / displayScale);
      const originX = clamp((frameLeft - imgLeft) / displayScale, 0, Math.max(0, dims.w - cropW));
      const originY = clamp((frameTop - imgTop) / displayScale, 0, Math.max(0, dims.h - cropH));
      const crop = { originX, originY, width: cropW, height: cropH };
      // Cap the output so cropped photos stay small enough for the demo store.
      const result = await manipulateAsync(
        uri,
        cropW > 1080 ? [{ crop }, { resize: { width: 1080 } }] : [{ crop }],
        { compress: 0.8, format: SaveFormat.JPEG },
      );
      onDone(result.uri);
    } finally {
      setBusy(false);
    }
  }

  if (!visible) return null;

  return (
    <View style={styles.overlay}>
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Pressable onPress={onCancel} accessibilityRole="button" accessibilityLabel={t("common.cancel")} hitSlop={8}>
            <Icon name="close" size={26} color={colors.white} />
          </Pressable>
          <Text style={styles.title}>{t("chat.cropTitle")}</Text>
          <View style={{ width: 26 }} />
        </View>

        <View style={styles.shapes}>
          {SHAPES.map((s) => (
            <Chip key={s.key} label={t(s.labelKey)} active={shape === s.key} onPress={() => chooseShape(s.key)} />
          ))}
        </View>

        <View style={styles.body} onLayout={(e) => setBodyH(Math.round(e.nativeEvent.layout.height))}>
          {layout && dims ? (
            <View
              style={[styles.viewport, { width: viewportW, height: viewportH }]}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderTerminationRequest={() => false}
              onResponderGrant={grant}
              onResponderMove={move}
              onResponderRelease={release}
              onResponderTerminate={release}
            >
              <Image
                source={{ uri }}
                style={{ position: "absolute", left: imgLeft, top: imgTop, width: imgW, height: imgH }}
                resizeMode="stretch"
              />
              <View style={[styles.shade, { left: 0, top: 0, width: viewportW, height: Math.max(0, frameTop) }]} pointerEvents="none" />
              <View style={[styles.shade, { left: 0, top: frameTop + frameH, width: viewportW, height: Math.max(0, viewportH - frameTop - frameH) }]} pointerEvents="none" />
              <View style={[styles.shade, { left: 0, top: frameTop, width: Math.max(0, frameLeft), height: frameH }]} pointerEvents="none" />
              <View style={[styles.shade, { left: frameLeft + frameW, top: frameTop, width: Math.max(0, viewportW - frameLeft - frameW), height: frameH }]} pointerEvents="none" />
              <View style={[styles.frame, { left: frameLeft, top: frameTop, width: frameW, height: frameH }]} pointerEvents="none">
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
              </View>
            </View>
          ) : (
            <ActivityIndicator color={colors.brandYellow} size="large" />
          )}

          <View style={styles.zoomRow}>
            <Pressable style={styles.zoomBtn} onPress={() => bumpZoom(1 / 1.3)} accessibilityRole="button" accessibilityLabel={t("chat.zoomOut")}>
              <Icon name="remove" size={20} color={colors.white} />
            </Pressable>
            <Text style={styles.zoomValue}>{view.zoom.toFixed(1)}×</Text>
            <Pressable style={styles.zoomBtn} onPress={() => bumpZoom(1.3)} accessibilityRole="button" accessibilityLabel={t("chat.zoomIn")}>
              <Icon name="add" size={20} color={colors.white} />
            </Pressable>
          </View>

          <Text style={styles.hint}>{t("chat.cropHint")}</Text>
        </View>

        <View style={styles.actions}>
          <Pressable style={[styles.btn, styles.btnGhost]} onPress={onCancel} accessibilityRole="button" disabled={busy}>
            <Text style={styles.btnGhostText}>{t("common.cancel")}</Text>
          </Pressable>
          <Pressable style={[styles.btn, styles.btnPrimary]} onPress={() => void apply()} accessibilityRole="button" disabled={busy || !layout}>
            {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.btnPrimaryText}>{t("chat.applyCrop")}</Text>}
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  overlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 40, backgroundColor: "rgba(11,18,32,0.98)" },
  safe: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  title: { fontSize: 16, fontWeight: "800", color: colors.white },
  shapes: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  body: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md },
  viewport: { overflow: "hidden", borderRadius: radius.md, backgroundColor: "#000" },
  shade: { position: "absolute", backgroundColor: "rgba(0,0,0,0.55)" },
  frame: { position: "absolute", borderWidth: 1.5, borderColor: colors.white },
  corner: { position: "absolute", width: 18, height: 18, borderColor: colors.brandYellow },
  cornerTL: { left: -1.5, top: -1.5, borderLeftWidth: 3, borderTopWidth: 3 },
  cornerTR: { right: -1.5, top: -1.5, borderRightWidth: 3, borderTopWidth: 3 },
  cornerBL: { left: -1.5, bottom: -1.5, borderLeftWidth: 3, borderBottomWidth: 3 },
  cornerBR: { right: -1.5, bottom: -1.5, borderRightWidth: 3, borderBottomWidth: 3 },
  zoomRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  zoomBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  zoomValue: { color: colors.white, fontWeight: "800", fontSize: 14, minWidth: 44, textAlign: "center" },
  hint: { fontSize: 12, color: "rgba(255,255,255,0.7)", paddingHorizontal: spacing.xl, textAlign: "center" },
  // Kept clear of the preview modal's Send button below so a double-tap on
  // Apply can't land on Send after the cropper closes.
  actions: { flexDirection: "row", gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xxl + spacing.xl },
  btn: { flex: 1, height: 48, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  btnPrimary: { backgroundColor: colors.primarySolid },
  btnPrimaryText: { color: colors.white, fontWeight: "800", fontSize: 15 },
  btnGhost: { backgroundColor: "rgba(255,255,255,0.12)" },
  btnGhostText: { color: colors.white, fontWeight: "700", fontSize: 15 },
});
