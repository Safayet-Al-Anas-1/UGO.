import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, Image, ActivityIndicator, useWindowDimensions, type GestureResponderEvent } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { colors, radius, spacing } from "@/constants/theme";
import { useT } from "@/i18n";

type Props = {
  uri: string;
  visible: boolean;
  onCancel: () => void;
  onDone: (uri: string) => void;
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function ImageCropper({ uri, visible, onCancel, onDone }: Props) {
  const t = useT();
  const { width, height } = useWindowDimensions();
  const viewportW = Math.min(width - 32, 420);
  const viewportH = Math.min(height * 0.55, 520);
  const [measured, setMeasured] = useState<{ uri: string; w: number; h: number } | null>(null);
  const [offset, setOffset] = useState({ uri: "", x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const dims = measured && measured.uri === uri ? measured : null;
  const pan = offset.uri === uri ? offset : { uri, x: 0, y: 0 };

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

  const layout = useMemo(() => {
    if (!dims) return null;
    const scale = Math.min(viewportW / dims.w, viewportH / dims.h);
    const dw = dims.w * scale;
    const dh = dims.h * scale;
    const ox = (viewportW - dw) / 2;
    const oy = (viewportH - dh) / 2;
    return { scale, dw, dh, ox, oy };
  }, [dims, viewportW, viewportH]);

  const size = layout ? Math.min(layout.dw, layout.dh) * 0.82 : 0;
  const baseX = layout ? layout.ox + (layout.dw - size) / 2 : 0;
  const baseY = layout ? layout.oy + (layout.dh - size) / 2 : 0;
  const limitX = layout ? (layout.dw - size) / 2 : 0;
  const limitY = layout ? (layout.dh - size) / 2 : 0;
  const frameX = baseX + clamp(pan.x, -limitX, limitX);
  const frameY = baseY + clamp(pan.y, -limitY, limitY);

  function grant(e: GestureResponderEvent) {
    drag.current = { x: pan.x, y: pan.y, px: e.nativeEvent.pageX, py: e.nativeEvent.pageY };
  }

  function move(e: GestureResponderEvent) {
    const d = drag.current;
    if (!d) return;
    setOffset({
      uri,
      x: clamp(d.x + (e.nativeEvent.pageX - d.px), -limitX, limitX),
      y: clamp(d.y + (e.nativeEvent.pageY - d.py), -limitY, limitY),
    });
  }

  function release() {
    drag.current = null;
  }

  async function apply() {
    if (!layout || !dims || !size) return;
    setBusy(true);
    try {
      const cropW = Math.min(dims.w, size / layout.scale);
      const cropH = Math.min(dims.h, size / layout.scale);
      const originX = clamp((frameX - layout.ox) / layout.scale, 0, Math.max(0, dims.w - cropW));
      const originY = clamp((frameY - layout.oy) / layout.scale, 0, Math.max(0, dims.h - cropH));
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
            <Ionicons name="close" size={26} color={colors.white} />
          </Pressable>
          <Text style={styles.title}>{t("chat.cropTitle")}</Text>
          <View style={{ width: 26 }} />
        </View>

        <View style={styles.body}>
          {layout && dims ? (
            <View style={[styles.viewport, { width: viewportW, height: viewportH }]}>
              <Image
                source={{ uri }}
                style={{ position: "absolute", left: layout.ox, top: layout.oy, width: layout.dw, height: layout.dh }}
                resizeMode="stretch"
              />
              {size > 0 ? (
                <>
                  <View style={[styles.shade, { left: layout.ox, top: layout.oy, width: layout.dw, height: Math.max(0, frameY - layout.oy) }]} pointerEvents="none" />
                  <View
                    style={[styles.shade, { left: layout.ox, top: frameY + size, width: layout.dw, height: Math.max(0, layout.oy + layout.dh - frameY - size) }]}
                    pointerEvents="none"
                  />
                  <View style={[styles.shade, { left: layout.ox, top: frameY, width: Math.max(0, frameX - layout.ox), height: size }]} pointerEvents="none" />
                  <View
                    style={[styles.shade, { left: frameX + size, top: frameY, width: Math.max(0, layout.ox + layout.dw - frameX - size), height: size }]}
                    pointerEvents="none"
                  />
                  <View
                    onStartShouldSetResponder={() => true}
                    onMoveShouldSetResponder={() => true}
                    onResponderGrant={grant}
                    onResponderMove={move}
                    onResponderRelease={release}
                    onResponderTerminate={release}
                    style={[styles.frame, { left: frameX, top: frameY, width: size, height: size }]}
                  >
                    <View style={[styles.corner, styles.cornerTL]} />
                    <View style={[styles.corner, styles.cornerTR]} />
                    <View style={[styles.corner, styles.cornerBL]} />
                    <View style={[styles.corner, styles.cornerBR]} />
                  </View>
                </>
              ) : null}
            </View>
          ) : (
            <ActivityIndicator color={colors.brandYellow} size="large" />
          )}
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

const styles = StyleSheet.create({
  overlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 40, backgroundColor: "rgba(11,18,32,0.98)" },
  safe: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  title: { fontSize: 16, fontWeight: "800", color: colors.white },
  body: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md },
  viewport: { overflow: "hidden", borderRadius: radius.md, backgroundColor: "#000" },
  shade: { position: "absolute", backgroundColor: "rgba(0,0,0,0.55)" },
  frame: { position: "absolute", borderWidth: 1.5, borderColor: colors.white },
  corner: { position: "absolute", width: 18, height: 18, borderColor: colors.brandYellow },
  cornerTL: { left: -1.5, top: -1.5, borderLeftWidth: 3, borderTopWidth: 3 },
  cornerTR: { right: -1.5, top: -1.5, borderRightWidth: 3, borderTopWidth: 3 },
  cornerBL: { left: -1.5, bottom: -1.5, borderLeftWidth: 3, borderBottomWidth: 3 },
  cornerBR: { right: -1.5, bottom: -1.5, borderRightWidth: 3, borderBottomWidth: 3 },
  hint: { fontSize: 12, color: "rgba(255,255,255,0.7)", paddingHorizontal: spacing.xl, textAlign: "center" },
  // Kept clear of the preview modal's Send button below so a double-tap on
  // Apply can't land on Send after the cropper closes.
  actions: { flexDirection: "row", gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xxl + spacing.xl },
  btn: { flex: 1, height: 48, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  btnPrimary: { backgroundColor: colors.primary },
  btnPrimaryText: { color: colors.white, fontWeight: "800", fontSize: 15 },
  btnGhost: { backgroundColor: "rgba(255,255,255,0.12)" },
  btnGhostText: { color: colors.white, fontWeight: "700", fontSize: 15 },
});
