/**
 * Live ride panel — shown to BOTH parties from acceptance until completion.
 *
 * - map with the other person's moving marker (bike/car for the driver, a person
 *   for the passenger) plus the planned route once the ride has started
 * - distance and ETA
 * - "Sharing location" indicator with Stop sharing and Report
 *
 * Only the two people on this ride ever receive these positions (enforced by the
 * backend / RLS). Nothing is kept after the ride ends.
 */
import React, { useEffect, useMemo } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/Icon";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Button } from "@/components/Button";
import { DhakaMap, type LiveMarker } from "./DhakaMap";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { RIDE_SAFETY } from "@/config/safety";
import { estimateRoute, type LatLng } from "@/lib/dhaka";
import { metersBetween, withinArrivalRadius } from "@/lib/rideSafety";
import { backend } from "@/lib/backend";
import type { RideRequest } from "@/lib/types";
import { toast } from "@/stores/toastStore";
import { useRideLive, useRideLiveStore } from "@/stores/rideLiveStore";
import { useLocationStore } from "@/stores/locationStore";

type Props = {
  request: RideRequest;
  actorId: string;
  /** Only the driver sees the start-ride controls. */
  isDriver: boolean;
  onStartRide?: () => void;
  onArrived?: () => void;
  onComplete?: () => void;
  busy?: boolean;
};

const NOTICE_KEY = "ugo.safety.noticeSeen";

export function LiveRidePanel({ request, actorId, isDriver, onStartRide, onArrived, onComplete, busy }: Props) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const live = useRideLive(request.id);
  const myCoords = useLocationStore((s) => s.coords);
  const inProgress = request.status === "in_progress";

  useEffect(() => {
    useRideLiveStore.getState().open(request.id);
    return () => useRideLiveStore.getState().close(request.id);
  }, [request.id]);

  // Web: the browser pauses GPS when the tab is hidden — say so instead of
  // pretending the position is still live.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () =>
      useRideLiveStore.getState().setBackgrounded(request.id, document.visibilityState === "hidden");
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [request.id]);

  // One explanation before the first ride that shares a location.
  useEffect(() => {
    let alive = true;
    void AsyncStorage.getItem(NOTICE_KEY).then((seen) => {
      if (!alive || seen) return;
      Alert.alert(t("safety.permissionTitle"), t("safety.permissionBody"), [
        { text: t("safety.permissionAllow"), onPress: () => void AsyncStorage.setItem(NOTICE_KEY, "1") },
      ]);
    });
    return () => {
      alive = false;
    };
  }, [t]);

  const driver = live.positions.find((p) => p.role === "acceptor") ?? null;
  const passenger = live.positions.find((p) => p.role === "requester") ?? null;
  const other = isDriver ? passenger : driver;
  const me = live.positions.find((p) => p.user_id === actorId) ?? null;

  // Distance + ETA: the other person while they are on the way, the destination
  // once the ride is running.
  const anchor: LatLng | null = inProgress ? driver?.location ?? myCoords : other?.location ?? null;
  const target: LatLng = inProgress ? request.destination : isDriver ? request.pickup : (driver?.location ?? request.pickup);
  const stats = useMemo(() => {
    if (!anchor) return null;
    const straight = metersBetween(anchor, target);
    const estimate = estimateRoute(anchor, target);
    return { straightM: Math.round(straight), km: estimate.distanceKm, eta: estimate.durationMin };
  }, [anchor, target]);

  const vehicleIcon: string =
    request.service === "bike" ? "bicycle" : request.service === "car" ? "car" : "cube";
  const liveMarkers = useMemo<LiveMarker[]>(() => {
    const markers: LiveMarker[] = [];
    if (driver) markers.push({ id: `drv-${driver.user_id}`, location: driver.location, icon: vehicleIcon });
    if (passenger) markers.push({ id: `psg-${passenger.user_id}`, location: passenger.location, icon: "person", tint: "#16A34A" });
    return markers;
  }, [driver, passenger, vehicleIcon]);

  const route = inProgress && request.route_polyline?.length ? request.route_polyline : [request.pickup, request.destination];

  // Arrival at the destination: the driver's live position decides, so both
  // phones agree.
  const driverPoint = driver?.location ?? (isDriver ? myCoords : null);
  const arrivedAtDestination =
    !!driverPoint && metersBetween(driverPoint, request.destination) <= RIDE_SAFETY.proximity.radiusM;

  const sharingLabel = live.paused
    ? t("safety.paused")
    : live.backgrounded
      ? t("safety.backgroundPaused")
      : t("safety.sharing");

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <View style={[styles.dot, live.paused || live.backgrounded ? styles.dotOff : null]} />
        <Text style={styles.title}>{inProgress ? t("safety.routeTitle") : t("safety.liveMapTitle")}</Text>
        {request.flagged ? (
          <View style={styles.flag}>
            <Icon name="flag" size={11} color={colors.danger} />
            <Text style={styles.flagText}>{t("safety.flaggedShort")}</Text>
          </View>
        ) : null}
      </View>

      <DhakaMap
        height={210}
        pickup={request.pickup}
        destination={request.destination}
        userLocation={myCoords ?? me?.location ?? null}
        liveMarkers={liveMarkers}
        route={route}
        centerOverride={driver?.location ?? request.pickup}
        showControls={false}
      />

      {stats ? (
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{stats.km} km</Text>
            <Text style={styles.statLabel}>{inProgress ? t("safety.toDestination") : t("safety.distanceToYou")}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={styles.statValue}>{stats.eta} min</Text>
            <Text style={styles.statLabel}>{t("safety.eta")}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={[styles.statValue, { color: colors.primary }]}>{request.seats ?? 1}</Text>
            <Text style={styles.statLabel}>{t("ride.seats")}</Text>
          </View>
        </View>
      ) : null}

      {inProgress && live.offRouteM !== null && live.offRouteM > RIDE_SAFETY.deviation.thresholdM ? (
        <View style={styles.warnRow}>
          <Icon name="navigate-outline" size={15} color={colors.warning} />
          <Text style={styles.warnText}>{t("safety.offRoute", { meters: live.offRouteM })}</Text>
        </View>
      ) : null}

      <View style={styles.shareRow}>
        <Icon
          name={live.paused || live.backgrounded ? "location-outline" : "location"}
          size={15}
          color={live.paused || live.backgrounded ? colors.textMuted : colors.success}
        />
        <Text style={styles.shareText}>{sharingLabel}</Text>
        <Pressable
          onPress={() => void useRideLiveStore.getState().setPaused(request.id, !live.paused)}
          accessibilityRole="button"
          hitSlop={6}
        >
          <Text style={styles.shareAction}>{live.paused ? t("safety.shareAgain") : t("safety.stopSharing")}</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            void backend
              .reportRideSafety(actorId, request.id, `Reported from the ride screen: ${request.pickup_label} → ${request.destination_label}`)
              .then((ok) => toast(ok ? t("safety.reportSent") : t("common.error"), ok ? "success" : "danger"));
          }}
          accessibilityRole="button"
          hitSlop={6}
          style={styles.reportBtn}
        >
          <Icon name="flag-outline" size={13} color={colors.danger} />
          <Text style={styles.reportText}>{t("safety.report")}</Text>
        </Pressable>
      </View>

      <Text style={styles.notice}>{t("safety.notice")}</Text>

      {live.backgroundTrackingRisk ? <Text style={styles.webNote}>{t("safety.webPause")}</Text> : null}
      {live.error === "accuracy" ? <Text style={styles.webNote}>{t("safety.accuracyWeak")}</Text> : null}
      {live.error === "rate_limited" ? <Text style={styles.webNote}>{t("safety.rateLimited")}</Text> : null}

      {!inProgress && isDriver ? (
        <View style={styles.actions}>
          <Button
            title={t("safety.iveArrived")}
            variant="ghost"
            onPress={() => onArrived?.()}
            disabled={busy || request.status === "on_the_way"}
            style={{ flex: 1 }}
          />
          <Button
            title={t("safety.startRide")}
            variant="primary"
            onPress={() => onStartRide?.()}
            loading={busy}
            style={{ flex: 1 }}
          />
        </View>
      ) : null}

      {!inProgress && !isDriver ? (
        <View style={styles.arrivedNote}>
          <Icon name="car-outline" size={15} color={colors.primary} />
          <Text style={styles.arrivedText}>
            {driver && withinArrivalRadius(driver.location, request.pickup)
              ? t("safety.driverArrived")
              : t("safety.driverOnTheWay")}
          </Text>
        </View>
      ) : null}

      {inProgress ? (
        <View style={styles.arrivedBlock}>
          {arrivedAtDestination ? (
            <>
              <Text style={styles.arrivedTitle}>{t("safety.arrivedTitle")}</Text>
              <Text style={styles.arrivedSub}>{t("safety.arrivedBody")}</Text>
            </>
          ) : null}
          <Button
            title={t("safety.completeRide")}
            variant="primary"
            onPress={() => onComplete?.()}
            loading={busy}
            disabled={!arrivedAtDestination}
          />
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    wrap: { gap: spacing.sm },
    head: { flexDirection: "row", alignItems: "center", gap: 6 },
    dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success },
    dotOff: { backgroundColor: colors.textMuted },
    title: { fontSize: 15, fontWeight: "800", color: colors.text, flex: 1 },
    flag: {
      flexDirection: "row", alignItems: "center", gap: 4,
      backgroundColor: colors.dangerSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full,
    },
    flagText: { fontSize: 11, fontWeight: "800", color: colors.danger },
    stats: {
      flexDirection: "row", alignItems: "center", backgroundColor: colors.surface,
      borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border,
    },
    stat: { flex: 1, alignItems: "center", gap: 2 },
    statDivider: { width: 1, height: 28, backgroundColor: colors.border },
    statValue: { fontSize: 17, fontWeight: "800", color: colors.text },
    statLabel: { fontSize: 11, color: colors.textMuted, textAlign: "center" },
    warnRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    warnText: { flex: 1, fontSize: 12, color: colors.warning, fontWeight: "600" },
    shareRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    shareText: { flex: 1, fontSize: 12, fontWeight: "700", color: colors.textMuted },
    shareAction: { fontSize: 12, fontWeight: "800", color: colors.primary },
    reportBtn: { flexDirection: "row", alignItems: "center", gap: 3, marginLeft: spacing.sm },
    reportText: { fontSize: 12, fontWeight: "800", color: colors.danger },
    notice: { fontSize: 11, color: colors.textMuted, lineHeight: 16 },
    webNote: { fontSize: 11, color: colors.warning, lineHeight: 16 },
    actions: { flexDirection: "row", gap: spacing.sm },
    arrivedNote: { flexDirection: "row", alignItems: "center", gap: 6 },
    arrivedText: { fontSize: 13, fontWeight: "700", color: colors.primary },
    arrivedBlock: { gap: spacing.xs },
    arrivedTitle: { fontSize: 15, fontWeight: "800", color: colors.text },
    arrivedSub: { fontSize: 12, color: colors.textMuted },
  });
