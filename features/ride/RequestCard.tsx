import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { Card, Badge } from "@/components/ui";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { displayName, type RideRequest } from "@/lib/types";
import { formatBdt } from "@/lib/dhaka";
import { timeAgo } from "@/lib/time";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById } from "@/stores/dataStore";
import { toast } from "@/stores/toastStore";

const SERVICE_ICON = { bike: "bicycle", car: "car-sport", parcel: "cube" } as const;

export function RequestCard({ request }: { request: RideRequest }) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const profiles = useDataStore((s) => s.profiles);
  const requester = profileById(profiles, request.requester_id);
  const updateRequest = useDataStore((s) => s.updateRequest);
  const [busy, setBusy] = useState(false);
  const isOwn = request.requester_id === actorId;
  const isOpen = request.status === "open";
  const taken = !isOpen;

  async function accept() {
    if (!actorId || busy) return;
    if (isOwn) { toast(t("ride.cantAcceptOwn"), "info"); return; }
    setBusy(true);
    // Optimistic: the card flips to "Taken" immediately, then the call is made.
    updateRequest({ ...request, status: "taken", acceptor_id: actorId, taken_at: new Date().toISOString() });
    try {
      const res = await backend.acceptRequest(actorId, request.id);
      if (res.ok) {
        toast(t("ride.accepted"), "success");
        router.push(`/request/${request.id}`);
      } else {
        updateRequest(request);
        if (res.reason === "taken") {
        toast(t("ride.alreadyTaken"), "danger");
        } else if (res.reason === "expired") {
          toast(t("ride.expired"), "info");
        } else if (res.reason === "suspended") {
          toast(t("ride.accountSuspended"), "danger");
        } else if (res.reason === "own") {
          toast(t("ride.cantAcceptOwn"), "info");
        }
      }
    } catch {
      updateRequest(request);
      toast(t("common.error"), "danger");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={[styles.card, taken && styles.cardTaken]}>
      <View style={styles.head}>
        <Pressable
          style={styles.headUser}
          onPress={() => router.push({ pathname: "/user/[id]", params: { id: request.requester_id } })}
          accessibilityRole="button"
          accessibilityLabel={displayName(requester)}
        >
          <Avatar profile={requester} size={44} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{displayName(requester)}</Text>
            <View style={styles.subRow}>
              <Icon name="star" size={13} color={colors.accent} />
              <Text style={styles.rating}>{(requester?.rating ?? 0).toFixed(1)}</Text>
              <Text style={styles.dot}>·</Text>
              <Text style={styles.time}>{timeAgo(request.created_at, t)}</Text>
            </View>
          </View>
        </Pressable>
        <View style={[styles.service, { backgroundColor: request.service === "parcel" ? colors.accentSoft : colors.primarySoft }]}>
          <Icon name={SERVICE_ICON[request.service]} size={16} color={request.service === "parcel" ? colors.accentDark : colors.primary} />
          <Text style={[styles.serviceText, { color: request.service === "parcel" ? colors.accentDark : colors.primary }]}>{t(`ride.${request.service}`)}</Text>
        </View>
      </View>

      <View style={styles.route}>
        <View style={styles.routeDots}>
          <View style={[styles.dotA, { backgroundColor: colors.accent }]} />
          <View style={styles.routeLine} />
          <View style={[styles.dotB, { backgroundColor: colors.primarySolid }]} />
        </View>
        <View style={{ flex: 1, gap: 8 }}>
          <Text style={styles.place} numberOfLines={1}>{request.pickup_label}</Text>
          <Text style={styles.place} numberOfLines={1}>{request.destination_label}</Text>
        </View>
        <View style={styles.fareBox}>
          <Text style={styles.fare}>{formatBdt(request.fare)}</Text>
          <Text style={styles.fareLabel}>{t("ride.fare")}</Text>
        </View>
      </View>

      <View style={styles.stats}>
        <View style={styles.stat}><Icon name="navigate-outline" size={14} color={colors.textMuted} /><Text style={styles.statText}>{request.distance_km} km</Text></View>
        <View style={styles.stat}><Icon name="time-outline" size={14} color={colors.textMuted} /><Text style={styles.statText}>{request.duration_min} min</Text></View>
        {request.parcel ? <View style={styles.stat}><Icon name="person-outline" size={14} color={colors.textMuted} /><Text style={styles.statText} numberOfLines={1}>{request.parcel.receiver_name}</Text></View> : null}
        {request.service === "car" ? <View style={styles.stat}><Icon name="people-outline" size={14} color={colors.textMuted} /><Text style={styles.statText}>{t("ride.seatCount", { count: request.seats ?? 1 })}</Text></View> : null}
      </View>

      <View style={styles.footer}>
        {taken ? (
          <View style={styles.takenRow}>
            <Badge label={t(`status.${request.status}`)} tone={request.status === "taken" ? "muted" : request.status === "completed" ? "success" : "warning"} />
            {isOwn ? <Pressable onPress={() => router.push(`/request/${request.id}`)} style={styles.viewBtn}><Text style={styles.viewText}>{t("ride.yourRequest")}</Text><Icon name="chevron-forward" size={16} color={colors.primary} /></Pressable> : null}
          </View>
        ) : isOwn ? (
          <Pressable onPress={() => router.push(`/request/${request.id}`)} style={styles.ownBtn} accessibilityRole="button">
            <Text style={styles.ownText}>{t("ride.yourRequest")}</Text>
            <Icon name="chevron-forward" size={18} color={colors.primary} />
          </Pressable>
        ) : (
          <Pressable onPress={() => void accept()} disabled={busy} style={[styles.acceptBtn, busy && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={t("ride.accept")}>
            <Icon name="checkmark-circle" size={20} color={colors.white} />
            <Text style={styles.acceptText}>{busy ? t("common.loading") : t("ride.accept")}</Text>
          </Pressable>
        )}
      </View>
    </Card>
  );
}

const makeStyles = () => StyleSheet.create({
  card: { gap: spacing.md, padding: spacing.lg },
  cardTaken: { opacity: 0.62 },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  headUser: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md },
  name: { fontSize: 16, fontWeight: "800", color: colors.text },
  subRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  rating: { fontSize: 12, fontWeight: "700", color: colors.text },
  dot: { color: colors.textMuted, marginHorizontal: 2 },
  time: { fontSize: 12, color: colors.textMuted },
  service: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full },
  serviceText: { fontSize: 12, fontWeight: "800" },
  route: { flexDirection: "row", gap: spacing.md, alignItems: "center" },
  routeDots: { alignItems: "center", gap: 3 },
  dotA: { width: 10, height: 10, borderRadius: 5 },
  routeLine: { width: 2, height: 18, backgroundColor: colors.border },
  dotB: { width: 10, height: 10, borderRadius: 2 },
  place: { fontSize: 14, fontWeight: "600", color: colors.text },
  fareBox: { alignItems: "flex-end" },
  fare: { fontSize: 20, fontWeight: "800", color: colors.primary },
  fareLabel: { fontSize: 11, color: colors.textMuted },
  stats: { flexDirection: "row", gap: spacing.lg, flexWrap: "wrap" },
  stat: { flexDirection: "row", alignItems: "center", gap: 5 },
  statText: { fontSize: 13, color: colors.textMuted, fontWeight: "600", maxWidth: 140 },
  footer: { marginTop: spacing.xs },
  acceptBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 48, borderRadius: radius.md, backgroundColor: colors.primarySolid },
  acceptText: { color: colors.white, fontSize: 16, fontWeight: "800" },
  ownBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, height: 48, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  ownText: { color: colors.primary, fontSize: 15, fontWeight: "800" },
  takenRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  viewBtn: { flexDirection: "row", alignItems: "center", gap: 2 },
  viewText: { color: colors.primary, fontWeight: "700", fontSize: 14 },
});