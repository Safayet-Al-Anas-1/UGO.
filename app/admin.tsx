import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TextInput, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Avatar } from "@/components/Avatar";
import { Card, IconButton, Loading } from "@/components/ui";
import { colors, radius, spacing } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { formatBdt } from "@/lib/dhaka";
import { PRICING } from "@/config/pricing";
import { displayName, type AdminUserSummary } from "@/lib/types";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById } from "@/stores/dataStore";
import { toast } from "@/stores/toastStore";

export default function AdminScreen() {
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const profiles = useDataStore((s) => s.profiles);
  const me = profileById(profiles, actorId);
  const [rows, setRows] = useState<AdminUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [messaging, setMessaging] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const load = useCallback(async () => {
    if (!actorId) return;
    const data = await backend.listAdminSummaries(actorId);
    setRows(data);
    setLoading(false);
  }, [actorId]);

  useEffect(() => {
    if (!actorId) return;
    let cancelled = false;
    const timer = setTimeout(() => { if (!cancelled) void load(); }, 0);
    const unsubscribe = backend.subscribe((e) => {
      if (e.scope.startsWith("typing:")) return;
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [actorId, load]);

  async function act(userId: string, fn: () => Promise<unknown>, message: string) {
    setBusyId(userId);
    try {
      await fn();
      toast(message, "success");
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function send(userId: string) {
    if (!actorId || !draft.trim()) return;
    setBusyId(userId);
    try {
      const conv = await backend.adminMessage(actorId, userId, draft);
      if (conv) {
        toast(t("admin.msgSent"), "success");
        setDraft("");
        setMessaging(null);
      }
    } finally {
      setBusyId(null);
    }
  }

  const header = (
    <View style={styles.header}>
      <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
      <Text style={styles.headerTitle}>{t("admin.title")}</Text>
      <View style={{ width: 44 }} />
    </View>
  );

  if (!me?.is_admin) {
    return (
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        {header}
        <View style={styles.center}>
          <Ionicons name="lock-closed-outline" size={42} color={colors.textMuted} />
          <Text style={styles.emptyText}>{t("admin.notAuthorized")}</Text>
        </View>
      </SafeAreaView>
    );
  }

  const totalDue = rows.reduce((sum, r) => sum + r.chargesDue, 0);
  const totalEarnings = rows.reduce((sum, r) => sum + r.earnings, 0);
  const blockedCount = rows.filter((r) => r.profile.suspended).length;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      {header}
      <ScrollView contentContainerStyle={styles.body}>
        <Card style={{ gap: spacing.md }}>
          <View style={styles.overviewHead}>
            <Ionicons name="shield-checkmark" size={20} color={colors.primary} />
            <Text style={styles.cardTitle}>{displayName(me)}</Text>
          </View>
          <View style={styles.statsRow}>
            <View style={styles.statCell}><Text style={styles.statValue}>{rows.length}</Text><Text style={styles.statLabel}>{t("admin.members")}</Text></View>
            <View style={styles.statCell}><Text style={[styles.statValue, { color: colors.danger }]}>{formatBdt(totalDue)}</Text><Text style={styles.statLabel}>{t("admin.totalDue")}</Text></View>
            <View style={styles.statCell}><Text style={[styles.statValue, { color: colors.success }]}>{formatBdt(totalEarnings)}</Text><Text style={styles.statLabel}>{t("admin.totalEarnings")}</Text></View>
            <View style={styles.statCell}><Text style={styles.statValue}>{blockedCount}</Text><Text style={styles.statLabel}>{t("admin.blockedCount")}</Text></View>
          </View>
          <Text style={styles.policy}>
            {t("admin.payPolicy", {
              low: PRICING.platformFee.under50,
              mid: PRICING.platformFee.under100,
              high: PRICING.platformFee.from100,
              limit: PRICING.reminderAfterUnpaidRides,
            })}
          </Text>
        </Card>

        {loading ? <Loading /> : null}
        {!loading && rows.length === 0 ? <Text style={styles.emptyText}>{t("admin.noMembers")}</Text> : null}

        {rows.map(({ profile, ridesTaken, ridesGiven, earnings, chargesDue, unpaidCount }) => {
          const busy = busyId === profile.id;
          return (
            <Card key={profile.id} style={{ gap: spacing.md }}>
              <View style={styles.userHead}>
                <Avatar profile={profile} size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.userName} numberOfLines={1}>{displayName(profile)}</Text>
                  <Text style={styles.userEmail} numberOfLines={1}>{profile.email}</Text>
                </View>
                {profile.suspended ? (
                  <View style={styles.blockedBadge}>
                    <Ionicons name="ban" size={12} color={colors.danger} />
                    <Text style={styles.blockedBadgeText}>{t("admin.suspendedBadge")}</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.metrics}>
                <View style={styles.metric}><Text style={styles.metricValue}>{ridesTaken}</Text><Text style={styles.metricLabel}>{t("admin.ridesTaken")}</Text></View>
                <View style={styles.metric}><Text style={styles.metricValue}>{ridesGiven}</Text><Text style={styles.metricLabel}>{t("admin.ridesGiven")}</Text></View>
                <View style={styles.metric}><Text style={[styles.metricValue, { color: colors.success }]}>{formatBdt(earnings)}</Text><Text style={styles.metricLabel}>{t("admin.earned")}</Text></View>
                <View style={styles.metric}>
                  <Text style={[styles.metricValue, chargesDue > 0 ? { color: colors.danger } : undefined]}>{formatBdt(chargesDue)}</Text>
                  <Text style={styles.metricLabel}>{unpaidCount > 0 ? t("admin.unpaidCount", { count: unpaidCount }) : t("admin.allPaid")}</Text>
                </View>
              </View>

              {profile.suspended && profile.suspended_reason ? (
                <Text style={styles.reason}>{t("admin.blockedReason", { reason: profile.suspended_reason })}</Text>
              ) : null}

              <View style={styles.actions}>
                {chargesDue > 0 ? (
                  <Pressable
                    disabled={busy}
                    onPress={() => void act(profile.id, () => backend.markChargesPaid(actorId!, profile.id), t("admin.paid"))}
                    style={[styles.actionBtn, { backgroundColor: colors.successSoft }]}
                    accessibilityRole="button"
                  >
                    <Ionicons name="checkmark-done" size={15} color={colors.success} />
                    <Text style={[styles.actionText, { color: colors.success }]}>{t("admin.markPaid")}</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  disabled={busy}
                  onPress={() => void act(
                    profile.id,
                    () => backend.setUserSuspended(actorId!, profile.id, !profile.suspended, profile.suspended ? null : t("admin.unpaidFallback")),
                    profile.suspended ? t("admin.unblocked") : t("admin.blocked"),
                  )}
                  style={[styles.actionBtn, { backgroundColor: profile.suspended ? colors.primarySoft : colors.dangerSoft }]}
                  accessibilityRole="button"
                >
                  <Ionicons name={profile.suspended ? "lock-open" : "ban"} size={15} color={profile.suspended ? colors.primary : colors.danger} />
                  <Text style={[styles.actionText, { color: profile.suspended ? colors.primary : colors.danger }]}>
                    {profile.suspended ? t("admin.unblock") : t("admin.block")}
                  </Text>
                </Pressable>
                <Pressable
                  disabled={busy}
                  onPress={() => { setMessaging(messaging === profile.id ? null : profile.id); setDraft(""); }}
                  style={[styles.actionBtn, { backgroundColor: colors.primarySoft }]}
                  accessibilityRole="button"
                >
                  <Ionicons name="chatbubble-ellipses" size={15} color={colors.primary} />
                  <Text style={[styles.actionText, { color: colors.primary }]}>{t("admin.message")}</Text>
                </Pressable>
              </View>

              {messaging === profile.id ? (
                <View style={styles.composer}>
                  <TextInput
                    value={draft}
                    onChangeText={setDraft}
                    placeholder={t("admin.messageHint", { name: profile.first_name })}
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                    multiline
                  />
                  <Pressable
                    onPress={() => void send(profile.id)}
                    disabled={busy || !draft.trim()}
                    style={[styles.sendBtn, (busy || !draft.trim()) && { opacity: 0.5 }]}
                    accessibilityRole="button"
                    accessibilityLabel={t("admin.send")}
                  >
                    <Ionicons name="send" size={18} color={colors.white} />
                  </Pressable>
                </View>
              ) : null}
            </Card>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerTitle: { fontSize: 18, fontWeight: "800", color: colors.text },
  body: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, padding: spacing.lg },
  overviewHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  cardTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  statsRow: { flexDirection: "row" },
  statCell: { flex: 1, alignItems: "center", gap: 2 },
  statValue: { fontSize: 16, fontWeight: "800", color: colors.text },
  statLabel: { fontSize: 11, color: colors.textMuted, textAlign: "center" },
  policy: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  userHead: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  userName: { fontSize: 15, fontWeight: "800", color: colors.text },
  userEmail: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  blockedBadge: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.dangerSoft, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.full },
  blockedBadgeText: { fontSize: 11, fontWeight: "800", color: colors.danger },
  metrics: { flexDirection: "row", borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  metric: { flex: 1, alignItems: "center", gap: 2 },
  metricValue: { fontSize: 15, fontWeight: "800", color: colors.text },
  metricLabel: { fontSize: 11, color: colors.textMuted, textAlign: "center" },
  reason: { fontSize: 12, color: colors.danger, lineHeight: 17 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  actionBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.full },
  actionText: { fontSize: 12, fontWeight: "800" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm },
  input: { flex: 1, minHeight: 44, maxHeight: 110, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 10, fontSize: 14, color: colors.text, backgroundColor: colors.background },
  sendBtn: { width: 44, height: 44, borderRadius: radius.full, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  emptyText: { textAlign: "center", color: colors.textMuted, padding: spacing.lg },
});
