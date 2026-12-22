import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Animated, Linking, Alert, Modal, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Card, Badge, IconButton, Loading } from "@/components/ui";
import { DhakaMap } from "@/features/ride/DhakaMap";
import { LiveRidePanel } from "@/features/ride/LiveRidePanel";
import { SafetyAlertCard } from "@/features/ride/SafetyAlertCard";
import { loadRoute } from "@/lib/route";
import { useRideLiveStore } from "@/stores/rideLiveStore";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend, isDemoMode } from "@/lib/backend";
import { DEMO_MEMBERS } from "@/lib/demoBackend";
import { displayName } from "@/lib/types";
import type { RideRating, RideRequest } from "@/lib/types";
import { estimateRoute, formatBdt } from "@/lib/dhaka";
import { platformChargeFor } from "@/config/pricing";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById } from "@/stores/dataStore";
import { useLocationStore } from "@/stores/locationStore";
import { toast } from "@/stores/toastStore";

function SearchingPulse() {
  const styles = useThemedStyles(makeStyles);
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0, duration: 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);
  const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.8] });
  const opacity = anim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] });
  return (
    <View style={styles.pulseWrap}>
      <Animated.View style={[styles.pulseRing, { transform: [{ scale }], opacity }]} />
      <View style={styles.pulseCore}><Icon name="radio" size={26} color={colors.white} /></View>
    </View>
  );
}

export default function RequestDetail() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const requests = useDataStore((s) => s.requests);
  const profiles = useDataStore((s) => s.profiles);
  const ready = useDataStore((s) => s.ready);
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const updateRequest = useDataStore((s) => s.updateRequest);
  const [ratings, setRatings] = useState<RideRating[]>([]);
  const [endOpen, setEndOpen] = useState(false);
  const [endReason, setEndReason] = useState("");
  const [endReported, setEndReported] = useState(false);
  const [stars, setStars] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [ratingBusy, setRatingBusy] = useState(false);
  const [rerouting, setRerouting] = useState(false);
  const gpsCoords = useLocationStore((s) => s.coords);
  const gpsPermission = useLocationStore((s) => s.permission);

  useEffect(() => {
    if (!actorId || !id) return;
    let cancelled = false;
    void backend.listRideRatings(actorId, String(id)).then((rs) => { if (!cancelled) setRatings(rs); });
    return () => { cancelled = true; };
  }, [actorId, id, requests]);

  // While a trip is live, follow this device (no report here — that would re-trigger on every write).
  useEffect(() => {
    if (!actorId || !id) return;
    const req = requests.find((r) => r.id === id);
    if (!req || !["taken", "on_the_way", "in_progress", "picked_up"].includes(req.status)) return;
    if (req.requester_id !== actorId && req.acceptor_id !== actorId) return;
    void useLocationStore.getState().watch();
  }, [actorId, id, requests]);

  // Publish each new GPS fix to the ride history for the admin, at most once per grid point.
  const lastReported = useRef<string | null>(null);
  useEffect(() => {
    if (!actorId || !id || !gpsCoords) return;
    const req = useDataStore.getState().requests.find((r) => r.id === id);
    if (!req || !["taken", "on_the_way", "in_progress", "picked_up"].includes(req.status)) return;
    if (req.requester_id !== actorId && req.acceptor_id !== actorId) return;
    const key = `${gpsCoords.lat.toFixed(4)},${gpsCoords.lng.toFixed(4)}`;
    if (lastReported.current === key) return;
    lastReported.current = key;
    void backend.reportLocation(actorId, req.id, gpsCoords);
  }, [actorId, id, gpsCoords]);

  const found = requests.find((r) => r.id === id);
  if (!found) {
    return (
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <View style={styles.header}><IconButton name="arrow-back" onPress={() => router.back()} /><Text style={styles.headerTitle}>{t("ride.yourRequest")}</Text><View style={{ width: 44 }} /></View>
        {ready ? <View style={styles.center}><Text style={styles.muted}>{t("common.empty")}</Text></View> : <Loading />}
      </SafeAreaView>
    );
  }
  const request = found;

  const isRequester = request.requester_id === actorId;
  const isAcceptor = request.acceptor_id === actorId;
  const requester = profileById(profiles, request.requester_id);
  const acceptor = profileById(profiles, request.acceptor_id);
  const other = isRequester ? acceptor : requester;
  const vehicle = DEMO_MEMBERS.find((m) => m.id === request.acceptor_id)?.vehicle ?? "Member vehicle";
  const eta = request.acceptor_location ? estimateRoute(request.acceptor_location, request.pickup).durationMin : request.duration_min;
  const activeTrip = ["taken", "on_the_way", "in_progress", "picked_up"].includes(request.status);
  const liveSharing = activeTrip;

  // Optimistic ride actions: the screen updates on tap, the backend call follows.
  // If it fails the previous row is restored and the user is told it is retryable.
  async function cancelRide(rebroadcast = false) {
    if (!actorId || cancelling) return;
    setCancelling(true);
    const previous = request;
    const optimistic: RideRequest = rebroadcast
      ? { ...previous, status: "open", acceptor_id: null, acceptor_location: null, taken_at: null }
      : { ...previous, status: "cancelled" };
    updateRequest(optimistic);
    toast(t(rebroadcast ? "ride.requestAgainAvailable" : "ride.cancelDone"), "success");
    try {
      const res = await backend.cancelRequest(actorId, previous.id);
      if (!res.ok) throw new Error("cancel_failed");
    } catch {
      updateRequest(previous);
      toast(t("ride.cancelFailed"), "danger");
    } finally {
      setCancelling(false);
    }
  }

  async function acceptRequest() {
    if (!actorId || busy) return;
    setBusy(true);
    const previous = request;
    updateRequest({ ...previous, status: "taken", acceptor_id: actorId, taken_at: new Date().toISOString() });
    try {
      const res = await backend.acceptRequest(actorId, previous.id);
      if (!res.ok) {
        updateRequest(previous);
        const msg =
          res.reason === "taken"
            ? t("ride.alreadyTaken")
            : res.reason === "suspended"
              ? t("ride.accountSuspended")
              : res.reason === "not_verified"
                ? t("ride.driverNeedsId")
                : t("ride.cantAcceptOwn");
        toast(msg, "danger");
      }
    } catch {
      updateRequest(previous);
      toast(t("common.error"), "danger");
    } finally {
      setBusy(false);
    }
  }

  async function advance(status: "on_the_way" | "picked_up") {
    if (!actorId || busy) return;
    setBusy(true);
    const previous = request;
    updateRequest({ ...previous, status });
    try {
      const res = await backend.advanceRequest(actorId, previous.id, status);
      if (!res.ok) updateRequest(previous);
    } catch {
      updateRequest(previous);
      toast(t("common.error"), "danger");
    } finally {
      setBusy(false);
    }
  }

  /** Driver starts the ride: keep the planned route on the ride, flip to in_progress. */
  async function startRideNow() {
    if (!actorId || busy) return;
    setBusy(true);
    try {
      const from = request.acceptor_location ?? request.pickup;
      const route = await loadRoute(from, request.destination);
      const res = await backend.startRide(actorId, request.id, route?.path ?? [from, request.destination]);
      if (!res.ok) {
        toast(res.reason === "not_verified" ? t("ride.driverNeedsId") : t("common.error"), "danger");
      }
    } catch {
      toast(t("common.error"), "danger");
    } finally {
      setBusy(false);
    }
  }

  /** Either party confirms arrival → completed, billed, location sharing stops. */
  async function completeRideNow() {
    if (!actorId || busy) return;
    setBusy(true);
    try {
      const res = await backend.completeRide(actorId, request.id);
      if (!res.ok) toast(t("common.error"), "danger");
    } catch {
      toast(t("common.error"), "danger");
    } finally {
      setBusy(false);
    }
  }

  /** "Show new route": re-route from the current position to the destination. */
  async function showNewRoute() {
    if (!actorId || rerouting) return;
    setRerouting(true);
    try {
      const live = useRideLiveStore.getState().rides[request.id];
      const driver = live?.positions.find((p) => p.role === "acceptor");
      const from = driver?.location ?? request.acceptor_location ?? gpsCoords ?? request.pickup;
      const route = await loadRoute(from, request.destination);
      await backend.updatePlannedRoute(actorId, request.id, route?.path ?? [from, request.destination]);
    } catch {
      toast(t("common.error"), "danger");
    } finally {
      setRerouting(false);
    }
  }

  async function openChat() {
    if (!actorId || !other) return;
    try {
      const conv = await backend.startConversation(actorId, other.id);
      router.push(`/chat/${conv}`);
    } catch {
      toast(t("chat.blockedCannotMessage"), "danger");
    }
  }

  function call() {
    const phone = "+8801700000000";
    Linking.openURL(`tel:${phone}`).catch(() => Alert.alert(t("ride.call"), phone));
  }

  async function simulate() {
    const member = DEMO_MEMBERS.find((m) => m.id !== request.requester_id);
    if (!member) return;
    const res = await backend.acceptRequest(member.id, request.id);
    if (res.ok) toast(t("ride.accepted"), "success");
    else toast(t("ride.alreadyTaken"), "info");
  }

  function openEnd() {
    setEndReason("");
    setEndReported(false);
    setEndOpen(true);
  }

  async function submitEnd() {
    if (!actorId) return;
    const reason = endReason.trim();
    setBusy(true);
    try {
      const res = await backend.endRide(actorId, request.id, reason || undefined);
      if (res.ok) setEndReported(true);
      else toast(t("ride.alreadyTaken"), "info");
    } finally {
      setBusy(false);
    }
  }

  async function submitRating() {
    if (!actorId || stars < 1) return;
    setRatingBusy(true);
    try {
      const res = await backend.rateRide(actorId, request.id, stars, feedback.trim() || undefined);
      if (res.ok) {
        setStars(0);
        setFeedback("");
        toast(t("ride.ratingSent"), "success");
      } else if (res.reason === "rated") {
        toast(t("ride.ratingSent"), "info");
      }
    } finally {
      setRatingBusy(false);
    }
  }

  const myRating = ratings.find((r) => r.rater_id === actorId);
  const theirRating = ratings.find((r) => r.rater_id !== actorId);
  const isRated = !!myRating;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
        <Text style={styles.headerTitle}>{isRequester ? t("ride.yourRequest") : t("ride.title")}</Text>
        <Badge label={t(`status.${request.status}`)} tone={request.status === "open" ? "accent" : request.status === "completed" ? "success" : activeTrip ? "info" : "muted"} />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {liveSharing && actorId ? (
          <LiveRidePanel
            request={request}
            actorId={actorId}
            isDriver={isAcceptor}
            busy={busy}
            onArrived={() => void advance("on_the_way")}
            onStartRide={() => void startRideNow()}
            onComplete={() => void completeRideNow()}
          />
        ) : (
          <DhakaMap
            height={220}
            pickup={request.pickup}
            destination={request.destination}
            acceptorLocation={request.acceptor_location}
            route={request.route_polyline ?? [request.pickup, request.destination]}
            centerOverride={request.acceptor_location ?? request.pickup}
            showControls={false}
          />
        )}

        {liveSharing && actorId ? (
          <SafetyAlertCard
            request={request}
            actorId={actorId}
            rerouting={rerouting}
            onShowNewRoute={() => void showNewRoute()}
          />
        ) : null}

        {/* Route + fare summary */}
        <Card style={styles.summary}>
          <View style={styles.routeRow}>
            <View style={[styles.tag, { backgroundColor: colors.accent }]}><Text style={styles.tagText}>A</Text></View>
            <Text style={styles.routeText} numberOfLines={1}>{request.pickup_label}</Text>
          </View>
          <View style={styles.routeRow}>
            <View style={[styles.tag, { backgroundColor: colors.primarySolid }]}><Text style={styles.tagText}>B</Text></View>
            <Text style={styles.routeText} numberOfLines={1}>{request.destination_label}</Text>
          </View>
          <View style={styles.summaryStats}>
            <View style={styles.sumStat}><Text style={styles.sumValue}>{request.distance_km} km</Text><Text style={styles.sumLabel}>{t("ride.distance")}</Text></View>
            <View style={styles.sumStat}><Text style={styles.sumValue}>{request.duration_min} min</Text><Text style={styles.sumLabel}>{t("ride.eta")}</Text></View>
            {request.service === "car" ? (
              <View style={styles.sumStat}><Text style={styles.sumValue}>{request.seats ?? 1}</Text><Text style={styles.sumLabel}>{t("ride.seats")}</Text></View>
            ) : null}
            <View style={styles.sumStat}><Text style={[styles.sumValue, { color: colors.primary }]}>{formatBdt(request.fare)}</Text><Text style={styles.sumLabel}>{t("ride.fare")}</Text></View>
          </View>
          {isAcceptor && request.service !== "parcel" ? (
            <View style={styles.chargeRow}>
              <Icon name="shield-checkmark-outline" size={15} color={colors.textMuted} />
              <Text style={styles.chargeText}>{t("ride.serviceChargeByRider", { amount: platformChargeFor(request.fare) })}</Text>
            </View>
          ) : null}
        </Card>

        {isAcceptor && request.status === "completed" && request.service !== "parcel" ? (
          <Card style={{ gap: spacing.sm }}>
            <Text style={styles.cardTitle}>{t("ride.yourEarnings")}</Text>
            <View style={styles.earningRow}>
              <Text style={styles.earningLabel}>{t("ride.fare")}</Text>
              <Text style={styles.earningValue}>{formatBdt(request.fare)}</Text>
            </View>
            <View style={styles.earningRow}>
              <Text style={styles.earningLabel}>{t("ride.serviceCharge")}</Text>
              <Text style={[styles.earningValue, { color: colors.danger }]}>−{formatBdt(platformChargeFor(request.fare))}</Text>
            </View>
            <View style={[styles.earningRow, styles.earningTotal]}>
              <Text style={styles.earningTotalLabel}>{t("ride.netEarnings")}</Text>
              <Text style={styles.earningTotalValue}>{formatBdt(Math.max(0, request.fare - platformChargeFor(request.fare)))}</Text>
            </View>
          </Card>
        ) : null}

        {isAcceptor && request.status === "completed" && request.service !== "parcel" ? (
                      <Card style={styles.chargeSummary}>
              <Text style={styles.chargeSummaryLabel}>{t("ride.serviceChargeBreakdown")}</Text>
              <View style={styles.chargeSummaryRow}>
                <Text style={styles.chargeSummaryFare}>{t("ride.fare")}</Text>
                <Text style={styles.chargeSummaryValue}>{formatBdt(request.fare)}</Text>
              </View>
              <View style={styles.chargeSummaryRow}>
                <Text style={styles.chargeSummaryFare}>{t("ride.serviceCharge")}</Text>
                <Text style={[styles.chargeSummaryValue, { color: colors.danger }]}>{formatBdt(platformChargeFor(request.fare))}</Text>
              </View>
              <View style={[styles.chargeSummaryRow, styles.chargeSummaryNet]}>
                <Text style={styles.chargeSummaryFare}>{t("ride.netEarnings")}</Text>
                <Text style={styles.chargeSummaryNetValue}>{formatBdt(Math.max(0, request.fare - platformChargeFor(request.fare)))}</Text>
              </View>
            </Card>
        ) : null}

        {/* Parcel details */}
        {request.parcel ? (
          <Card style={{ gap: spacing.sm }}>
            <Text style={styles.cardTitle}>{t("ride.parcelDetails")}</Text>
            <Text style={styles.parcelLine}>{t("ride.receiver")}: {request.parcel.receiver_name} · {request.parcel.receiver_phone}</Text>
            <Text style={styles.parcelLine}>{t("ride.deliveryLocation", { place: request.destination_label })}</Text>
            {request.parcel.receiver_office ? <Text style={styles.parcelLine}>{t("ride.parcelOfficeLabel")}: {request.parcel.receiver_office}</Text> : null}
            <Text style={styles.parcelLine}>{t("ride.size")}: {t(`ride.${request.parcel.size}`)} · {request.parcel.weight_kg} kg</Text>
            {request.parcel.note ? <Text style={styles.parcelNote}>{request.parcel.note}</Text> : null}
          </Card>
        ) : null}

        {request.ended_early ? (
          <View style={[styles.notice, { backgroundColor: colors.warningSoft }]}>
            <Icon name="alert-circle-outline" size={18} color={colors.warning} />
            <Text style={styles.noticeText}>
              {t("ride.endedEarly")}{request.end_reason ? ` · ${t("ride.endReason", { reason: request.end_reason })}` : ""}
            </Text>
          </View>
        ) : null}

        {/* Requester: searching */}
        {isRequester && request.status === "open" ? (
          <Card style={styles.searchingCard}>
            <SearchingPulse />
            <Text style={styles.searchingText}>{t("ride.searching")}</Text>
            <Button title={t("ride.cancel")} variant="ghost" loading={cancelling} disabled={cancelling} onPress={() => void cancelRide()} />
            {isDemoMode ? (
              <Pressable onPress={() => void simulate()} style={styles.simBtn} accessibilityRole="button">
                <Icon name="flask-outline" size={16} color={colors.primary} />
                <Text style={styles.simText}>{t("ride.simulateAccept")}</Text>
              </Pressable>
            ) : null}
          </Card>
        ) : null}

        {/* Acceptor card (requester view, once taken) */}
        {isRequester && activeTrip && acceptor ? (
          <Card style={styles.driverCard}>
            <View style={styles.driverHead}>
              <Pressable
                style={styles.headUser}
                onPress={() => router.push({ pathname: "/user/[id]", params: { id: acceptor.id } })}
                accessibilityRole="button"
                accessibilityLabel={displayName(acceptor)}
              >
                <Avatar profile={acceptor} size={56} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.driverName}>{displayName(acceptor)}</Text>
                  <View style={styles.driverMeta}>
                    <Icon name="star" size={14} color={colors.accent} />
                    <Text style={styles.driverRating}>{acceptor.rating.toFixed(1)}</Text>
                    <Text style={styles.driverVehicle} numberOfLines={1}>{vehicle}</Text>
                  </View>
                </View>
              </Pressable>
              <View style={styles.etaBadge}><Text style={styles.etaValue}>{eta}</Text><Text style={styles.etaLabel}>min</Text></View>
            </View>
            <View style={styles.liveRow}><View style={styles.liveDot} /><Text style={styles.liveText}>{t("ride.liveLocation")} · {t(`status.${request.status}`)}</Text></View>
            {gpsPermission !== "granted" ? (
              <View style={styles.trackRow}>
                <Icon name="location-outline" size={15} color={colors.textMuted} />
                <Text style={styles.trackText}>{t("ride.liveTrackingOff")}</Text>
                <Pressable onPress={() => void useLocationStore.getState().locate()} accessibilityRole="button">
                  <Text style={styles.trackAction}>{t("ride.turnOnLocation")}</Text>
                </Pressable>
              </View>
            ) : null}
            <View style={styles.contactRow}>
              <Button title={t("ride.call")} variant="ghost" onPress={call} style={{ flex: 1 }} />
              <Button title={t("ride.chat")} variant="primary" onPress={() => void openChat()} style={{ flex: 1 }} />
            </View>
            <Button title={t("ride.endRide")} variant="danger" onPress={openEnd} />
            {request.flagged ? (
              <Button title={t("safety.openSafety")} variant="ghost" onPress={() => router.push(`/safety/${request.id}`)} />
            ) : null}
          </Card>
        ) : null}

        {/* Acceptor controls */}
        {isAcceptor && activeTrip ? (
          <Card style={{ gap: spacing.md }}>
            <Text style={styles.cardTitle}>{t("ride.yourRequest")}</Text>
            {gpsPermission !== "granted" ? (
              <View style={styles.trackRow}>
                <Icon name="location-outline" size={15} color={colors.textMuted} />
                <Text style={styles.trackText}>{t("ride.liveTrackingOff")}</Text>
                <Pressable onPress={() => void useLocationStore.getState().locate()} accessibilityRole="button">
                  <Text style={styles.trackAction}>{t("ride.turnOnLocation")}</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.liveRow}><View style={styles.liveDot} /><Text style={styles.liveText}>{t("ride.liveTracking")}</Text></View>
            )}
            <View style={styles.contactRow}>
              <Button title={t("ride.call")} variant="ghost" onPress={call} style={{ flex: 1 }} />
              <Button title={t("ride.chat")} variant="ghost" onPress={() => void openChat()} style={{ flex: 1 }} />
            </View>
            <Button title={t("ride.endRide")} variant="danger" loading={busy} onPress={openEnd} />
            {["taken", "on_the_way"].includes(request.status) ? (
              <Button title={t("ride.acceptorCancel")} variant="ghost" loading={cancelling} disabled={cancelling} onPress={() => void cancelRide(true)} />
            ) : null}
          </Card>
        ) : null}

        {/* Other member: accept open request */}
        {!isRequester && !isAcceptor && request.status === "open" ? (
          <View style={{ gap: spacing.sm }}>
            <Button title={t("ride.accept")} variant="primary" loading={busy} onPress={() => void acceptRequest()} />
            <Button title={t("common.cancel")} variant="ghost" onPress={() => router.back()} />
          </View>
        ) : null}

        {/* Completed with post-ride rating */}
        {request.status === "completed" ? (
          <Card style={{ gap: spacing.md }}>
            <View style={styles.center}>
              <Icon name="checkmark-circle" size={46} color={colors.success} />
              <Text style={styles.cardTitle}>
                {isAcceptor ? t("ride.completePromptAcceptor") : isRequester ? t("ride.completePromptRequester") : t(`status.${request.status}`)}
              </Text>
            </View>

            {isRequester || isAcceptor ? (
              isRated ? (
                <View style={styles.ratingBlock}>
                  <View style={styles.starsRow}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Icon key={n} name={n <= (myRating?.stars ?? 0) ? "star" : "star-outline"} size={24} color={colors.accent} />
                    ))}
                  </View>
                  <Text style={styles.ratedText}>{t("ride.youRated", { stars: myRating?.stars ?? 0 })}</Text>
                  {myRating?.feedback ? <Text style={styles.ratedFeedback}>“{myRating.feedback}”</Text> : null}
                  <View style={styles.sentRow}>
                    <Icon name="checkmark-done-circle" size={18} color={colors.success} />
                    <Text style={styles.sentText}>{t("ride.feedbackSent")}</Text>
                  </View>
                </View>
              ) : (
                <View style={styles.ratingBlock}>
                  <Text style={styles.ratePrompt}>{t("ride.rateStars")}</Text>
                  <View style={styles.starsRow}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Pressable key={n} onPress={() => setStars(n)} accessibilityRole="button" accessibilityLabel={`${n} / 5`} hitSlop={6}>
                        <Icon name={n <= stars ? "star" : "star-outline"} size={32} color={colors.accent} />
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.feedbackLabel}>{t("ride.feedbackOptional")}</Text>
                  <TextInput
                    style={styles.feedbackInput}
                    value={feedback}
                    onChangeText={setFeedback}
                    placeholder={t("ride.feedbackPlaceholder")}
                    placeholderTextColor={colors.textMuted}
                    multiline
                  />
                  <Button title={t("ride.submitRating")} variant="primary" disabled={stars < 1} loading={ratingBusy} onPress={() => void submitRating()} />
                </View>
              )
            ) : null}

            {theirRating ? (
              <View style={styles.theirRating}>
                <Text style={styles.theirLabel}>{t("ride.theirRating")}</Text>
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Icon key={n} name={n <= theirRating.stars ? "star" : "star-outline"} size={16} color={colors.accent} />
                  ))}
                </View>
              </View>
            ) : null}

            {isRequester ? <Button title={t("ride.requestRide")} variant="secondary" onPress={() => router.replace("/(tabs)/rideshare")} /> : null}
          </Card>
        ) : ["cancelled", "expired"].includes(request.status) ? (
          <Card style={styles.center}>
            <Icon name="close-circle" size={48} color={colors.textMuted} />
            <Text style={styles.cardTitle}>{t(`status.${request.status}`)}</Text>
            {isRequester ? <Button title={t("ride.requestRide")} variant="secondary" onPress={() => router.replace("/(tabs)/rideshare")} /> : null}
          </Card>
        ) : null}
      </ScrollView>

      <Modal visible={endOpen} transparent animationType="fade" onRequestClose={() => setEndOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {endReported ? (
              <View style={styles.center}>
                <Icon name="checkmark-done-circle" size={56} color={colors.success} />
                <Text style={styles.modalTitle}>{t("ride.endReported")}</Text>
                <Button title={t("common.done")} variant="primary" onPress={() => setEndOpen(false)} />
              </View>
            ) : (
              <>
                <Text style={styles.modalTitle}>{t("ride.endRideTitle")}</Text>
                <Text style={styles.modalHint}>{t("ride.whatsWrongHint")}</Text>
                <TextInput
                  style={styles.feedbackInput}
                  value={endReason}
                  onChangeText={setEndReason}
                  placeholder={t("ride.whatsWrong")}
                  placeholderTextColor={colors.textMuted}
                  multiline
                />
                <View style={styles.contactRow}>
                  <Button title={t("common.cancel")} variant="ghost" onPress={() => setEndOpen(false)} style={{ flex: 1 }} />
                  <Button title={t("ride.endRideConfirm")} variant="danger" loading={busy} onPress={() => void submitEnd()} style={{ flex: 1 }} />
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerTitle: { fontSize: 18, fontWeight: "800", color: colors.text },
  body: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  center: { alignItems: "center", justifyContent: "center", gap: spacing.md, padding: spacing.lg },
  muted: { color: colors.textMuted },
  summary: { gap: spacing.sm },
  routeRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  tag: { width: 24, height: 24, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  tagText: { color: colors.white, fontWeight: "800", fontSize: 13 },
  routeText: { flex: 1, fontSize: 15, fontWeight: "600", color: colors.text },
  summaryStats: { flexDirection: "row", marginTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  sumStat: { flex: 1, alignItems: "center", gap: 2 },
  sumValue: { fontSize: 18, fontWeight: "800", color: colors.text },
  sumLabel: { fontSize: 12, color: colors.textMuted },
  chargeRow: { flexDirection: "row", alignItems: "flex-start", gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm },
  chargeText: { flex: 1, fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  earningRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  earningLabel: { fontSize: 14, color: colors.textMuted },
  earningValue: { fontSize: 14, fontWeight: "700", color: colors.text },
  earningTotal: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm, marginTop: spacing.xs },
  earningTotalLabel: { fontSize: 15, fontWeight: "800", color: colors.text },
  earningTotalValue: { fontSize: 18, fontWeight: "800", color: colors.success },
  chargeSummary: { gap: spacing.sm },
  chargeSummaryLabel: { fontSize: 13, fontWeight: "800", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.5 },
  chargeSummaryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  chargeSummaryFare: { fontSize: 14, color: colors.textMuted },
  chargeSummaryValue: { fontSize: 14, fontWeight: "700", color: colors.text },
  chargeSummaryNet: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm, marginTop: spacing.xs },
  chargeSummaryNetValue: { fontSize: 17, fontWeight: "800", color: colors.success },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md },
  noticeText: { flex: 1, fontSize: 13, fontWeight: "600", color: colors.text, lineHeight: 18 },
  cardTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  parcelLine: { fontSize: 14, color: colors.text },
  parcelNote: { fontSize: 13, color: colors.textMuted, fontStyle: "italic" },
  searchingCard: { alignItems: "center", gap: spacing.md, paddingVertical: spacing.xl },
  pulseWrap: { width: 72, height: 72, alignItems: "center", justifyContent: "center" },
  pulseRing: { position: "absolute", width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primarySolid },
  pulseCore: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primarySolid, alignItems: "center", justifyContent: "center" },
  searchingText: { fontSize: 16, fontWeight: "700", color: colors.text },
  simBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.full, backgroundColor: colors.primarySoft },
  simText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  driverCard: { gap: spacing.md },
  driverHead: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  headUser: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md },
  driverName: { fontSize: 18, fontWeight: "800", color: colors.text },
  driverMeta: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 3 },
  driverRating: { fontSize: 13, fontWeight: "700", color: colors.text },
  driverVehicle: { flex: 1, fontSize: 12, color: colors.textMuted, marginLeft: 4 },
  etaBadge: { alignItems: "center", backgroundColor: colors.primarySoft, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 6 },
  etaValue: { fontSize: 20, fontWeight: "800", color: colors.primary },
  etaLabel: { fontSize: 11, color: colors.primary },
  liveRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success },
  liveText: { fontSize: 13, color: colors.textMuted, fontWeight: "600" },
  trackRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  trackText: { flex: 1, fontSize: 12, color: colors.textMuted },
  trackAction: { fontSize: 12, fontWeight: "800", color: colors.primary },
  contactRow: { flexDirection: "row", gap: spacing.md },
  ratingBlock: { gap: spacing.sm, alignItems: "stretch" },
  starsRow: { flexDirection: "row", justifyContent: "center", gap: 8 },
  ratePrompt: { fontSize: 14, color: colors.textMuted, textAlign: "center", fontWeight: "600" },
  feedbackLabel: { fontSize: 13, fontWeight: "700", color: colors.text },
  feedbackInput: { minHeight: 52, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, fontSize: 14, color: colors.text, textAlignVertical: "top" },
  ratedText: { fontSize: 14, fontWeight: "700", color: colors.text, textAlign: "center" },
  ratedFeedback: { fontSize: 13, color: colors.textMuted, fontStyle: "italic", textAlign: "center" },
  sentRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  sentText: { fontSize: 13, fontWeight: "700", color: colors.success },
  theirRating: { gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md, alignItems: "center" },
  theirLabel: { fontSize: 12, fontWeight: "700", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.5 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", padding: spacing.lg },
  modalCard: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.xl, gap: spacing.md },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.text, textAlign: "center" },
  modalHint: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
});