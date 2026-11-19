import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { DhakaMap, type MemberMarker } from "@/features/ride/DhakaMap";
import { RequestCard } from "@/features/ride/RequestCard";
import { BookingSheet } from "@/features/ride/BookingSheet";
import { useLocation } from "@/features/ride/useLocation";
import { Avatar, hueFromId } from "@/components/Avatar";
import { colors, radius, spacing, shadow } from "@/constants/theme";
import { useT } from "@/i18n";
import { DHAKA_CENTER } from "@/lib/dhaka";
import { DEMO_MEMBERS } from "@/lib/demoBackend";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, openRequests, profileById } from "@/stores/dataStore";
import { toast } from "@/stores/toastStore";

const ACTIVE = ["open", "taken", "on_the_way", "picked_up"];

export default function RideShare() {
  const t = useT();
  const router = useRouter();
  const { height } = useWindowDimensions();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const profiles = useDataStore((s) => s.profiles);
  const requests = useDataStore((s) => s.requests);
  const { location, accuracy, locate } = useLocation();
  const [centerOverride, setCenterOverride] = useState<typeof location | null>(null);
  const [booking, setBooking] = useState(false);
  const [bookService, setBookService] = useState<"bike" | "car" | "parcel">("car");
  const [panelOpen, setPanelOpen] = useState(false);

  const open = openRequests(requests);
  const active = requests.find((r) => ACTIVE.includes(r.status) && (r.requester_id === actorId || r.acceptor_id === actorId));
  const me = profileById(profiles, actorId);

  const members = useMemo<MemberMarker[]>(() => {
    return profiles
      .filter((p) => p.id !== actorId && p.is_provider)
      .map((p) => {
        const m = DEMO_MEMBERS.find((x) => x.id === p.id);
        return { id: p.id, location: m?.home ?? { lat: DHAKA_CENTER.lat + 0.01, lng: DHAKA_CENTER.lng + 0.01 }, hue: hueFromId(p.id), name: p.first_name };
      });
  }, [profiles, actorId]);

  const mapHeight = height - 64 - 56;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.appbar}>
        <Text style={styles.title}>{t("ride.title")}</Text>
        <View style={styles.nearby}>
          <View style={styles.nearbyDot} />
          <Text style={styles.nearbyText}>{members.length} {t("ride.available")}</Text>
        </View>
      </View>

      <View style={{ flex: 1 }}>
        {me?.suspended ? (
          <View style={styles.blockedBanner}>
            <Ionicons name="ban" size={16} color={colors.danger} />
            <Text style={styles.blockedText}>{t("ride.accountSuspended")}</Text>
          </View>
        ) : null}
        <DhakaMap
          height={mapHeight}
          rounded={false}
          userLocation={location}
          userAccuracy={accuracy}
          members={members}
          pickup={active?.pickup}
          destination={active?.destination}
          acceptorLocation={active?.acceptor_location}
          route={active ? [active.pickup, active.destination] : undefined}
          centerOverride={centerOverride}
          attributionOffset={64}
          onLocate={() => { void locate().then((p) => { if (p) setCenterOverride(p); }); }}
        />

        {active ? (
          <Pressable style={styles.activeBanner} onPress={() => router.push(`/request/${active.id}`)} accessibilityRole="button">
            <Avatar profile={profileById(profiles, active.requester_id === actorId ? active.acceptor_id : active.requester_id)} size={36} />
            <View style={{ flex: 1 }}>
              <Text style={styles.activeTitle}>{t(`status.${active.status}`)}</Text>
              <Text style={styles.activeSub} numberOfLines={1}>{active.pickup_label} → {active.destination_label}</Text>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.primary} />
          </Pressable>
        ) : null}

        <Pressable
          style={[styles.fab, { bottom: panelOpen ? 280 : 72 }, me?.suspended && { backgroundColor: colors.borderStrong }]}
          onPress={() => {
            if (me?.suspended) { toast(t("ride.accountSuspended"), "danger"); return; }
            setBookService("car"); setBooking(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={t("ride.requestRide")}
        >
          <Ionicons name="add" size={24} color={me?.suspended ? colors.textMuted : colors.navy} />
          <Text style={[styles.fabText, me?.suspended && { color: colors.textMuted }]}>{t("ride.requestRide")}</Text>
        </Pressable>

        <View style={[styles.panel, !panelOpen && styles.panelCollapsed]}>
          <Pressable style={styles.panelHandle} onPress={() => setPanelOpen((v) => !v)} accessibilityRole="button">
            <View style={styles.handleBar} />
            <View style={styles.panelHead}>
              <Text style={styles.panelTitle}>{t("home.openRequests")} · {open.length}</Text>
              <Ionicons name={panelOpen ? "chevron-down" : "chevron-up"} size={20} color={colors.textMuted} />
            </View>
          </Pressable>
          {panelOpen ? (
            <ScrollView style={styles.panelScroll} contentContainerStyle={{ gap: spacing.md, padding: spacing.lg }} nestedScrollEnabled>
              {open.length === 0 ? (
                <Text style={styles.emptyText}>{t("home.noRequests")}</Text>
              ) : (
                open.map((r) => <RequestCard key={r.id} request={r} />)
              )}
            </ScrollView>
          ) : null}
        </View>
      </View>

      <BookingSheet visible={booking} onClose={() => setBooking(false)} userLocation={location} initialService={bookService} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  appbar: { height: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { fontSize: 20, fontWeight: "800", color: colors.text },
  nearby: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.successSoft, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full },
  nearbyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success },
  nearbyText: { fontSize: 12, fontWeight: "700", color: colors.success },
  blockedBanner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.dangerSoft, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  blockedText: { flex: 1, fontSize: 12, fontWeight: "600", color: colors.danger, lineHeight: 17 },
  activeBanner: { position: "absolute", top: 12, left: 12, right: 12, flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing.md, ...shadow.float },
  activeTitle: { fontSize: 14, fontWeight: "800", color: colors.text },
  activeSub: { fontSize: 12, color: colors.textMuted },
  fab: { position: "absolute", right: 16, bottom: 280, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.accent, paddingHorizontal: spacing.lg, height: 52, borderRadius: radius.full, ...shadow.float },
  fabText: { fontSize: 15, fontWeight: "800", color: colors.navy },
  panel: { position: "absolute", left: 0, right: 0, bottom: 0, height: 264, backgroundColor: colors.background, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, ...shadow.float },
  panelCollapsed: { height: 56 },
  panelHandle: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  handleBar: { alignSelf: "center", width: 44, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong, marginBottom: spacing.sm },
  panelHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  panelTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  panelScroll: { flex: 1 },
  emptyText: { textAlign: "center", color: colors.textMuted, padding: spacing.lg },
});