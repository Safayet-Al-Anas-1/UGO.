import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Animated, Linking, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Card, Badge, IconButton, Loading } from "@/components/ui";
import { DhakaMap } from "@/features/ride/DhakaMap";
import { colors, radius, spacing } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend, isDemoMode } from "@/lib/backend";
import { DEMO_MEMBERS } from "@/lib/demoBackend";
import { displayName } from "@/lib/types";
import type { PlatformSummary } from "@/lib/types";
import { estimateRoute, formatBdt } from "@/lib/dhaka";
import { platformChargeFor, PRICING } from "@/config/pricing";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById } from "@/stores/dataStore";
import { toast } from "@/stores/toastStore";

function SearchingPulse() {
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
      <View style={styles.pulseCore}><Ionicons name="radio" size={26} color={colors.white} /></View>
    </View>
  );
}

export default function RequestDetail() {
  const t = useT();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const requests = useDataStore((s) => s.requests);
  const profiles = useDataStore((s) => s.profiles);
  const ready = useDataStore((s) => s.ready);
  const [busy, setBusy] = useState(false);
  const [platform, setPlatform] = useState<PlatformSummary | null>(null);

  useEffect(() => {
    if (!actorId) return;
    let cancelled = false;
    void backend.getPlatformSummary(actorId).then((s) => { if (!cancelled) setPlatform(s); });
    return () => { cancelled = true; };
  }, [actorId, id, requests]);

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
  const activeTrip = ["taken", "on_the_way", "picked_up"].includes(request.status);

  async function run(fn: () => Promise<unknown>, msg?: string) {
    setBusy(true);
    try { await fn(); if (msg) toast(msg, "success"); } finally { setBusy(false); }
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

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
        <Text style={styles.headerTitle}>{isRequester ? t("ride.yourRequest") : t("ride.title")}</Text>
        <Badge label={t(`status.${request.status}`)} tone={request.status === "open" ? "accent" : request.status === "completed" ? "success" : activeTrip ? "info" : "muted"} />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <DhakaMap
          height={220}
          pickup={request.pickup}
          destination={request.destination}
          acceptorLocation={request.acceptor_location}
          route={[request.pickup, request.destination]}
          centerOverride={request.acceptor_location ?? request.pickup}
          showControls={false}
        />

        {/* Route + fare summary */}
        <Card style={styles.summary}>
          <View style={styles.routeRow}>
            <View style={[styles.tag, { backgroundColor: colors.accent }]}><Text style={styles.tagText}>A</Text></View>
            <Text style={styles.routeText} numberOfLines={1}>{request.pickup_label}</Text>
          </View>
          <View style={styles.routeRow}>
            <View style={[styles.tag, { backgroundColor: colors.primary }]}><Text style={styles.tagText}>B</Text></View>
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
          {isRequester && request.service !== "parcel" ? (
            <View style={styles.chargeRow}>
              <Ionicons name="receipt-outline" size={15} color={colors.textMuted} />
              <Text style={styles.chargeText}>
                {request.status === "completed"
                  ? t("ride.chargeAdded", { amount: platformChargeFor(request.fare) })
                  : t("ride.chargePending", { amount: platformChargeFor(request.fare) })}
              </Text>
            </View>
          ) : null}
        </Card>

        {isRequester && platform?.suspended ? (
          <View style={[styles.notice, { backgroundColor: colors.dangerSoft }]}>
            <Ionicons name="ban-outline" size={18} color={colors.danger} />
            <Text style={[styles.noticeText, { color: colors.danger }]}>{t("ride.suspendedNotice", { reason: `${platform.due} TK` })}</Text>
          </View>
        ) : isRequester && platform && platform.unpaidCount >= PRICING.reminderAfterUnpaidRides ? (
          <View style={[styles.notice, { backgroundColor: colors.warningSoft }]}>
            <Ionicons name="alert-circle-outline" size={18} color={colors.warning} />
            <Text style={styles.noticeText}>{t("ride.payChargeNotice", { count: platform.unpaidCount, due: platform.due })}</Text>
          </View>
        ) : null}

        {/* Parcel details */}
        {request.parcel ? (
          <Card style={{ gap: spacing.sm }}>
            <Text style={styles.cardTitle}>{t("ride.parcelDetails")}</Text>
            <Text style={styles.parcelLine}>{t("ride.receiver")}: {request.parcel.receiver_name} · {request.parcel.receiver_phone}</Text>
            <Text style={styles.parcelLine}>{t("ride.size")}: {t(`ride.${request.parcel.size}`)} · {request.parcel.weight_kg} kg</Text>
            {request.parcel.note ? <Text style={styles.parcelNote}>{request.parcel.note}</Text> : null}
          </Card>
        ) : null}

        {/* Requester: searching */}
        {isRequester && request.status === "open" ? (
          <Card style={styles.searchingCard}>
            <SearchingPulse />
            <Text style={styles.searchingText}>{t("ride.searching")}</Text>
            <Button title={t("ride.cancel")} variant="ghost" onPress={() => void run(() => backend.cancelRequest(actorId!, request.id))} />
            {isDemoMode ? (
              <Pressable onPress={() => void simulate()} style={styles.simBtn} accessibilityRole="button">
                <Ionicons name="flask-outline" size={16} color={colors.primary} />
                <Text style={styles.simText}>{t("ride.simulateAccept")}</Text>
              </Pressable>
            ) : null}
          </Card>
        ) : null}

        {/* Acceptor card (requester view, once taken) */}
        {isRequester && activeTrip && acceptor ? (
          <Card style={styles.driverCard}>
            <View style={styles.driverHead}>
              <Avatar profile={acceptor} size={56} />
              <View style={{ flex: 1 }}>
                <Text style={styles.driverName}>{displayName(acceptor)}</Text>
                <View style={styles.driverMeta}>
                  <Ionicons name="star" size={14} color={colors.accent} />
                  <Text style={styles.driverRating}>{acceptor.rating.toFixed(1)}</Text>
                  <Text style={styles.driverVehicle} numberOfLines={1}>{vehicle}</Text>
                </View>
              </View>
              <View style={styles.etaBadge}><Text style={styles.etaValue}>{eta}</Text><Text style={styles.etaLabel}>min</Text></View>
            </View>
            <View style={styles.liveRow}><View style={styles.liveDot} /><Text style={styles.liveText}>{t("ride.liveLocation")} · {t(`status.${request.status}`)}</Text></View>
            <View style={styles.contactRow}>
              <Button title={t("ride.call")} variant="ghost" onPress={call} style={{ flex: 1 }} />
              <Button title={t("ride.chat")} variant="primary" onPress={() => void openChat()} style={{ flex: 1 }} />
            </View>
          </Card>
        ) : null}

        {/* Acceptor controls */}
        {isAcceptor && activeTrip ? (
          <Card style={{ gap: spacing.md }}>
            <Text style={styles.cardTitle}>{t("ride.yourRequest")}</Text>
            <View style={styles.contactRow}>
              <Button title={t("ride.call")} variant="ghost" onPress={call} style={{ flex: 1 }} />
              <Button title={t("ride.chat")} variant="ghost" onPress={() => void openChat()} style={{ flex: 1 }} />
            </View>
            {request.status === "taken" ? <Button title={t("ride.startTrip")} variant="primary" loading={busy} onPress={() => void run(() => backend.advanceRequest(actorId!, request.id, "on_the_way"))} /> : null}
            {request.status === "on_the_way" ? <Button title={t("ride.markPickedUp")} variant="primary" loading={busy} onPress={() => void run(() => backend.advanceRequest(actorId!, request.id, "picked_up"))} /> : null}
            {request.status === "picked_up" ? <Button title={t("ride.completeTrip")} variant="secondary" loading={busy} onPress={() => void run(() => backend.advanceRequest(actorId!, request.id, "completed"), t("ride.completed"))} /> : null}
            {["taken", "on_the_way"].includes(request.status) ? (
              <Button title={t("ride.acceptorCancel")} variant="ghost" onPress={() => void run(() => backend.cancelRequest(actorId!, request.id), t("ride.requestAgainAvailable"))} />
            ) : null}
          </Card>
        ) : null}

        {/* Other member: accept open request */}
        {!isRequester && !isAcceptor && request.status === "open" ? (
          <View style={{ gap: spacing.sm }}>
            <Button title={t("ride.accept")} variant="primary" loading={busy} onPress={() => void run(async () => {
              const res = await backend.acceptRequest(actorId!, request.id);
              if (!res.ok) {
                const msg = res.reason === "taken" ? t("ride.alreadyTaken") : res.reason === "suspended" ? t("ride.accountSuspended") : t("ride.cantAcceptOwn");
                toast(msg, "danger");
              }
            })} />
            <Button title={t("common.cancel")} variant="ghost" onPress={() => router.back()} />
          </View>
        ) : null}

        {/* Completed / cancelled / expired */}
        {["completed", "cancelled", "expired"].includes(request.status) ? (
          <Card style={styles.center}>
            <Ionicons name={request.status === "completed" ? "checkmark-circle" : "close-circle"} size={48} color={request.status === "completed" ? colors.success : colors.textMuted} />
            <Text style={styles.cardTitle}>{t(`status.${request.status}`)}</Text>
            {isRequester ? <Button title={t("ride.requestRide")} variant="secondary" onPress={() => router.replace("/(tabs)/rideshare")} /> : null}
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  notice: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md },
  noticeText: { flex: 1, fontSize: 13, fontWeight: "600", color: colors.text, lineHeight: 18 },
  cardTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  parcelLine: { fontSize: 14, color: colors.text },
  parcelNote: { fontSize: 13, color: colors.textMuted, fontStyle: "italic" },
  searchingCard: { alignItems: "center", gap: spacing.md, paddingVertical: spacing.xl },
  pulseWrap: { width: 72, height: 72, alignItems: "center", justifyContent: "center" },
  pulseRing: { position: "absolute", width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary },
  pulseCore: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  searchingText: { fontSize: 16, fontWeight: "700", color: colors.text },
  simBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.full, backgroundColor: colors.primarySoft },
  simText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  driverCard: { gap: spacing.md },
  driverHead: { flexDirection: "row", alignItems: "center", gap: spacing.md },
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
  contactRow: { flexDirection: "row", gap: spacing.md },
});