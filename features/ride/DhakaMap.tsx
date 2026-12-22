import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, StyleSheet, Pressable, Platform, Text, Image } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Icon } from "@/components/Icon";
import { colors, radius, shadow, useThemedStyles } from "@/constants/theme";
import { DHAKA_CENTER, type LatLng } from "@/lib/dhaka";
import { TILE_PROVIDERS, clampZoom, clampZoomFloat, metersPerPixel, project, screenPoint, unproject, viewportTiles } from "@/lib/tiles";

export type MemberMarker = { id: string; location: LatLng; hue: number; name?: string };

/** A live participant marker: the driver's bike/car, or the passenger. */
export type LiveMarker = { id: string; location: LatLng; icon?: string; tint?: string };

type Props = {
  userLocation?: LatLng | null;
  userAccuracy?: number | null;
  members?: MemberMarker[];
  liveMarkers?: LiveMarker[];
  pickup?: LatLng | null;
  destination?: LatLng | null;
  acceptorLocation?: LatLng | null;
  route?: LatLng[];
  mode?: "view" | "pickup" | "destination";
  onCenterChange?: (p: LatLng) => void;
  onLocate?: () => void;
  centerOverride?: LatLng | null;
  height?: number;
  rounded?: boolean;
  showControls?: boolean;
  attributionOffset?: number;
};

export function DhakaMap({
  userLocation, userAccuracy, members = [], liveMarkers = [], pickup, destination, acceptorLocation, route,
  mode = "view", onCenterChange, onLocate, centerOverride, height = 320, rounded = true, showControls = true,
  attributionOffset = 4,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const [center, setCenter] = useState<LatLng>(centerOverride ?? pickup ?? userLocation ?? DHAKA_CENTER);
  const [zoom, setZoom] = useState(mode === "view" ? 15 : 16);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const wrapRef = useRef<React.ComponentRef<typeof View>>(null);

  // Controlled center (e.g. live acceptor location) via render-phase adjustment.
  const [prevOverride, setPrevOverride] = useState<LatLng | null | undefined>(centerOverride);
  if (centerOverride !== prevOverride) {
    setPrevOverride(centerOverride);
    if (centerOverride) setCenter(centerOverride);
  }

  // Snap to the first precise GPS fix, then leave the camera under the user's control.
  const [followedFix, setFollowedFix] = useState(false);
  if (!followedFix && userLocation && !pickup && !centerOverride) {
    setFollowedFix(true);
    setCenter(userLocation);
  }

  // Recentre once when a trip's pickup becomes available or changes.
  const pickupKey = pickup ? `${pickup.lat},${pickup.lng}` : null;
  const [followedKey, setFollowedKey] = useState<string | null>(null);
  if (pickupKey && pickupKey !== followedKey && !centerOverride) {
    setFollowedKey(pickupKey);
    setCenter(pickup!);
  }

  // Gesture handlers read these refs outside render.
  const live = useRef({ center, zoom });
  useEffect(() => { live.current = { center, zoom }; }, [center, zoom]);
  const drag = useRef<{ start: LatLng; x: number; y: number } | null>(null);
  const pinch = useRef<{ dist: number; zoom: number; center: LatLng; midX: number; midY: number } | null>(null);

  // Fall back to the next tile host if the current one is blocked on this network.
  const [providerIndex, setProviderIndex] = useState(0);
  const provider = TILE_PROVIDERS[providerIndex] ?? TILE_PROVIDERS[0];
  const tileFailures = useRef(0);
  const onTileError = useCallback(() => {
    tileFailures.current += 1;
    if (tileFailures.current < 3) return;
    tileFailures.current = 0;
    setProviderIndex((i) => Math.min(i + 1, TILE_PROVIDERS.length - 1));
  }, []);

  const tiles = useMemo(
    () => viewportTiles(center, zoom, size.width, size.height, provider.id),
    [center, zoom, size.width, size.height, provider.id],
  );

  const routeD = useMemo(() => {
    if (!route || route.length < 2 || size.width === 0) return "";
    return route
      .map((p, i) => {
        const q = screenPoint(p, center, zoom, size.width, size.height);
        return `${i === 0 ? "M" : "L"}${q.x},${q.y}`;
      })
      .join(" ");
  }, [route, center, zoom, size.width, size.height]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = wrapRef.current as unknown as HTMLElement | null;
    if (!node) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) => clampZoom(z + (e.deltaY < 0 ? 1 : -1)));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);

  const marker = (p: LatLng) => screenPoint(p, center, zoom, size.width, size.height);

  function zoomBy(delta: number) {
    setZoom((z) => clampZoom(z + delta));
  }

  function finishDrag() {
    drag.current = null;
    pinch.current = null;
    if (mode !== "view" && onCenterChange) onCenterChange(live.current.center);
  }

  function handlePinch(touches: readonly { pageX: number; pageY: number }[]) {
    if (touches.length < 2 || size.width === 0 || size.height === 0) return;
    const [a, b] = touches;
    const dist = Math.max(1, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY));
    const midX = (a.pageX + b.pageX) / 2;
    const midY = (a.pageY + b.pageY) / 2;
    if (!pinch.current) {
      drag.current = null;
      pinch.current = { dist, zoom: live.current.zoom, center: live.current.center, midX, midY };
      return;
    }
    const p = pinch.current;
    const nextZoom = clampZoomFloat(p.zoom + Math.log2(dist / p.dist));
    // Keep the geography under the first midpoint anchored while the fingers move.
    const anchorWorld = project(p.center, p.zoom);
    const anchor = {
      x: anchorWorld.x + (p.midX - size.width / 2),
      y: anchorWorld.y + (p.midY - size.height / 2),
    };
    const scale = 2 ** (nextZoom - p.zoom);
    const nextCenter = unproject(
      anchor.x * scale - (midX - size.width / 2),
      anchor.y * scale - (midY - size.height / 2),
      nextZoom,
    );
    setZoom(nextZoom);
    setCenter(nextCenter);
  }

  const accuracyRadius = userLocation && userAccuracy
    ? Math.max(8, Math.min(120, userAccuracy / metersPerPixel(userLocation.lat, zoom)))
    : 0;

  return (
    <View
      ref={wrapRef}
      style={[styles.wrap, { height }, rounded && { borderRadius: radius.lg, overflow: "hidden" }, Platform.OS === "web" ? ({ touchAction: "none" } as unknown as object) : null]}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        const touches = e.nativeEvent.touches ?? [];
        if (touches.length >= 2) {
          pinch.current = null;
          handlePinch(touches);
          return;
        }
        const { pageX, pageY } = e.nativeEvent;
        drag.current = { start: live.current.center, x: pageX, y: pageY };
      }}
      onResponderMove={(e) => {
        const touches = e.nativeEvent.touches ?? [];
        if (touches.length >= 2) {
          handlePinch(touches);
          return;
        }
        if (pinch.current) pinch.current = null;
        const d = drag.current;
        if (!d) return;
        const { pageX, pageY } = e.nativeEvent;
        const z = clampZoomFloat(live.current.zoom);
        const start = project(d.start, z);
        setCenter(unproject(start.x - (pageX - d.x), start.y - (pageY - d.y), z));
      }}
      onResponderRelease={finishDrag}
      onResponderTerminate={finishDrag}
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }}
    >
      <View style={styles.tileLayer} pointerEvents="none">
        {tiles.map((t) => (
          <Image
            key={t.key}
            source={{ uri: t.url }}
            style={{ position: "absolute", left: t.left, top: t.top, width: t.size, height: t.size }}
            fadeDuration={0}
            onError={onTileError}
          />
        ))}
      </View>

      {routeD ? (
        <Svg width={size.width} height={size.height} style={styles.overlay} pointerEvents="none">
          <Path d={routeD} fill="none" stroke="#FFFFFF" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
          <Path d={routeD} fill="none" stroke={colors.primary} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      ) : null}

      {members.map((m) => {
        const q = marker(m.location);
        if (q.x < -40 || q.y < -40 || q.x > size.width + 40 || q.y > size.height + 40) return null;
        return (
          <View key={m.id} pointerEvents="none" style={[styles.member, { left: q.x - 13, top: q.y - 13 }]}>
            <View style={[styles.memberOuter, { backgroundColor: `hsl(${m.hue},60%,92%)` }]}>
              <View style={[styles.memberInner, { backgroundColor: `hsl(${m.hue},62%,45%)` }]} />
            </View>
          </View>
        );
      })}

      {liveMarkers.map((m) => {
        const q = marker(m.location);
        return (
          <View
            key={m.id}
            pointerEvents="none"
            style={[styles.carMarker, { left: q.x - 17, top: q.y - 17 }, m.tint ? { backgroundColor: m.tint } : null]}
          >
            <Icon name={m.icon ?? "car"} size={18} color={colors.white} />
          </View>
        );
      })}

      {acceptorLocation ? (() => {
        const q = marker(acceptorLocation);
        return (
          <View pointerEvents="none" style={[styles.carMarker, { left: q.x - 17, top: q.y - 17 }]}>
            <Icon name="car" size={18} color={colors.white} />
          </View>
        );
      })() : null}

      {userLocation ? (() => {
        const q = marker(userLocation);
        return (
          <View pointerEvents="none" style={[styles.userWrap, { left: q.x, top: q.y }]}>
            {accuracyRadius > 0 ? (
              <View style={[styles.accuracy, { width: accuracyRadius * 2, height: accuracyRadius * 2, borderRadius: accuracyRadius, left: -accuracyRadius, top: -accuracyRadius }]} />
            ) : null}
            <View style={styles.userGlow} />
            <View style={styles.userDot} />
          </View>
        );
      })() : null}

      {pickup ? <Pin p={marker(pickup)} label="A" color={colors.accentDark} /> : null}
      {destination ? <Pin p={marker(destination)} label="B" color={colors.primary} /> : null}

      {mode !== "view" ? (
        <View style={styles.centerPin} pointerEvents="none">
          <Icon name="location" size={40} color={mode === "pickup" ? colors.accentDark : colors.primary} />
          <View style={styles.centerPinShadow} />
        </View>
      ) : null}

      {showControls ? (
        <View style={styles.controlsWrap} pointerEvents="box-none">
          <View style={styles.controls}>
            <Pressable style={styles.ctrlBtn} onPress={() => zoomBy(1)} accessibilityLabel="Zoom in">
              <Icon name="add" size={22} color={colors.text} />
            </Pressable>
            <Pressable style={styles.ctrlBtn} onPress={() => zoomBy(-1)} accessibilityLabel="Zoom out">
              <Icon name="remove" size={22} color={colors.text} />
            </Pressable>
            {onLocate ? (
              <Pressable style={[styles.ctrlBtn, { backgroundColor: colors.primarySolid }]} onPress={onLocate} accessibilityLabel="Locate me">
                <Icon name="locate" size={20} color={colors.white} />
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={[styles.attribution, { bottom: attributionOffset }]} pointerEvents="none">
        <Text style={styles.attributionText}>{provider.attribution}</Text>
      </View>
    </View>
  );
}

function Pin({ p, label, color }: { p: { x: number; y: number }; label: string; color: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View pointerEvents="none" style={[styles.pin, { left: p.x - 18, top: p.y - 46 }]}>
      <View style={[styles.pinHead, { backgroundColor: color }]}>
        <Text style={styles.pinText}>{label}</Text>
      </View>
      <View style={[styles.pinTail, { backgroundColor: color }]} />
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  wrap: { width: "100%", backgroundColor: "#DDE6F0", position: "relative", overflow: "hidden" },
  tileLayer: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  overlay: { position: "absolute", top: 0, left: 0 },
  controlsWrap: { position: "absolute", left: 12, top: 0, bottom: 0, justifyContent: "center" },
  controls: { gap: 8 },
  ctrlBtn: { width: 42, height: 42, borderRadius: radius.md, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, ...shadow.card },
  attribution: { position: "absolute", left: 6, backgroundColor: "rgba(255,255,255,0.82)", paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 },
  attributionText: { fontSize: 9, color: "#4B5563" },
  centerPin: { position: "absolute", top: "50%", left: "50%", marginTop: -40, marginLeft: -20, alignItems: "center" },
  centerPinShadow: { width: 14, height: 5, borderRadius: 3, backgroundColor: "rgba(0,0,0,0.2)", marginTop: -4 },
  member: { position: "absolute", width: 26, height: 26 },
  memberOuter: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.white },
  memberInner: { width: 10, height: 10, borderRadius: 5 },
  carMarker: { position: "absolute", width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primarySolid, borderWidth: 3, borderColor: colors.white, alignItems: "center", justifyContent: "center" },
  carGlyph: { fontSize: 15 },
  userWrap: { position: "absolute", width: 0, height: 0, alignItems: "center", justifyContent: "center" },
  accuracy: { position: "absolute", backgroundColor: "rgba(30,86,200,0.14)", borderWidth: 1, borderColor: "rgba(30,86,200,0.28)" },
  userGlow: { position: "absolute", width: 44, height: 44, borderRadius: 22, left: -22, top: -22, backgroundColor: "rgba(30,86,200,0.18)" },
  userDot: { position: "absolute", width: 18, height: 18, borderRadius: 9, left: -9, top: -9, backgroundColor: colors.primarySolid, borderWidth: 3, borderColor: colors.white },
  pin: { position: "absolute", width: 36, alignItems: "center" },
  pinHead: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: colors.white },
  pinText: { color: colors.white, fontSize: 15, fontWeight: "900" },
  pinTail: { width: 10, height: 10, marginTop: -6, transform: [{ rotate: "45deg" }], borderRadius: 1 },
});
