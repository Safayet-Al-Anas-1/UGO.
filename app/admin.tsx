import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TextInput, Pressable } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Card, IconButton, Loading } from "@/components/ui";
import { DhakaMap, type MemberMarker } from "@/features/ride/DhakaMap";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { formatBdt } from "@/lib/dhaka";
import { clockTime, timeAgo } from "@/lib/time";
import { PRICING } from "@/config/pricing";
import { displayName, type AdminFlaggedRide, type AdminRideSummary, type AdminUserSummary, type RideLocationPing, type RideRating, type Verification } from "@/lib/types";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById } from "@/stores/dataStore";
import { toast } from "@/stores/toastStore";

export default function AdminScreen() {
  const styles = useThemedStyles(makeStyles);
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
  const [liveRides, setLiveRides] = useState<AdminRideSummary[]>([]);
  const [ratingFeed, setRatingFeed] = useState<RideRating[]>([]);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [history, setHistory] = useState<RideLocationPing[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [verifications, setVerifications] = useState<Verification[]>([]);
  const [flagged, setFlagged] = useState<AdminFlaggedRide[]>([]);
  const [rejectFor, setRejectFor] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const load = useCallback(async () => {
    if (!actorId) return;
    const [data, rides, ratings, ids, safety] = await Promise.all([
      backend.listAdminSummaries(actorId),
      backend.listAdminRides(actorId),
      backend.listAllRatings(actorId),
      backend.listVerifications(actorId),
      backend.listFlaggedRides(actorId),
    ]);
    setRows(data);
    setLiveRides(rides);
    setRatingFeed(ratings);
    setVerifications(ids);
    setFlagged(safety);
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

  async function toggleHistory(requestId: string) {
    if (!actorId) return;
    if (historyFor === requestId) {
      setHistoryFor(null);
      setHistory([]);
      return;
    }
    setHistoryFor(requestId);
    setHistoryLoading(true);
    try {
      setHistory(await backend.listRideLocations(actorId, requestId));
    } finally {
      setHistoryLoading(false);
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
          <Icon name="lock-closed-outline" size={42} color={colors.textMuted} />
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
            <Icon name="shield-checkmark" size={20} color={colors.primary} />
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

        {/* Safety: rides flagged by a Danger alert. Live position stays visible here only. */}
        <Card style={{ gap: spacing.md }}>
          <View style={styles.sectionHead}>
            <Icon name="warning" size={18} color={colors.danger} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{t("admin.safetyTitle")}</Text>
              <Text style={styles.sectionHint}>{t("admin.safetyHint")}</Text>
            </View>
          </View>
          {flagged.length === 0 ? (
            <Text style={styles.emptyText}>{t("admin.safetyEmpty")}</Text>
          ) : (
            flagged.map((row) => (
              <View key={row.request.id} style={styles.verifBlock}>
                <Text style={styles.userName} numberOfLines={1}>
                  {row.request.pickup_label} → {row.request.destination_label}
                </Text>
                <Text style={styles.userEmail}>
                  {displayName(row.requester)} · {displayName(row.acceptor)} · {t(`status.${row.request.status}`)}
                </Text>
                <Text style={styles.userEmail}>
                  {row.events.length} {t("admin.safetyEvents")} · {timeAgo(row.events[0]?.created_at ?? row.request.created_at, t)}
                </Text>
                {row.last_position ? (
                  <Text style={styles.userEmail}>
                    {t("safety.livePosition")}: {row.last_position.lat.toFixed(5)}, {row.last_position.lng.toFixed(5)}
                  </Text>
                ) : null}
                {row.events[0] ? (
                  <Text style={styles.userEmail} numberOfLines={2}>
                    {row.events[0].kind}{row.events[0].note ? ` · ${row.events[0].note}` : ""}
                  </Text>
                ) : null}
                <Button
                  title={t("admin.openRide")}
                  variant="ghost"
                  onPress={() => router.push(`/request/${row.request.id}`)}
                />
              </View>
            ))
          )}
        </Card>

        {/* Student ID review: Pending / Approved / Rejected, with a reason on reject */}
        <Card style={{ gap: spacing.md }}>
          <View style={styles.sectionHead}>
            <Icon name="card" size={18} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{t("admin.verifTitle")}</Text>
              <Text style={styles.sectionHint}>{t("admin.verifHint")}</Text>
            </View>
          </View>

          {verifications.length === 0 ? (
            <Text style={styles.emptyText}>{t("admin.verifEmpty")}</Text>
          ) : (
            verifications.map((row) => {
              const student = profileById(profiles, row.user_id);
              const pending = row.status === "pending";
              const hasImages = !!row.id_card_front_path || !!row.id_card_back_path;
              const rejecting = rejectFor === row.user_id;
              return (
                <View key={row.id} style={styles.verifBlock}>
                  <View style={styles.userHead}>
                    <Avatar profile={student} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.userName} numberOfLines={1}>{displayName(student)}</Text>
                      <Text style={styles.userEmail} numberOfLines={1}>{student?.university_id ?? row.user_id}</Text>
                    </View>
                    <View style={[styles.stateChip, {
                      backgroundColor: row.status === "approved" ? colors.successSoft : row.status === "rejected" ? colors.dangerSoft : colors.warningSoft,
                    }]}>
                      <Text style={[styles.stateChipText, {
                        color: row.status === "approved" ? colors.success : row.status === "rejected" ? colors.danger : colors.accentDark,
                      }]}>
                        {row.status === "approved" ? t("admin.verifApproved") : row.status === "rejected" ? t("admin.verifRejected") : t("admin.verifPending")}
                      </Text>
                    </View>
                  </View>

                  {hasImages ? (
                    <View style={styles.idImages}>
                      {[row.id_card_front_path, row.id_card_back_path].map((path, i) =>
                        path && (path.startsWith("file:") || path.startsWith("http") || path.startsWith("content:")) ? (
                          <View key={i} style={styles.idImageWrap}>
                            <Image source={{ uri: path }} style={styles.idImage} contentFit="cover" cachePolicy="memory-disk" />
                            <Text style={styles.idImageLabel}>{i === 0 ? t("admin.verifFront") : t("admin.verifBack")}</Text>
                          </View>
                        ) : null,
                      )}
                    </View>
                  ) : (
                    <Text style={styles.verifNote}>{t("admin.verifNoImages")}</Text>
                  )}

                  {row.reviewer_notes ? (
                    <Text style={styles.reason}>{t("onboarding.reviewReason")}: {row.reviewer_notes}</Text>
                  ) : null}

                  {pending ? (
                    rejecting ? (
                      <View style={{ gap: spacing.sm }}>
                        <TextInput
                          value={rejectReason}
                          onChangeText={setRejectReason}
                          placeholder={t("admin.verifReasonPlaceholder")}
                          placeholderTextColor={colors.textMuted}
                          style={styles.input}
                          multiline
                        />
                        <View style={styles.actions}>
                          <Pressable
                            disabled={busyId === row.user_id}
                            onPress={() => { setRejectFor(null); setRejectReason(""); }}
                            style={[styles.actionBtn, { backgroundColor: colors.surfaceAlt }]}
                            accessibilityRole="button"
                          >
                            <Text style={styles.actionText}>{t("common.cancel")}</Text>
                          </Pressable>
                          <Pressable
                            disabled={busyId === row.user_id}
                            onPress={() => void act(
                              row.user_id,
                              async () => {
                                const ok = await backend.reviewVerification(actorId!, row.user_id, "rejected", rejectReason);
                                setRejectFor(null);
                                setRejectReason("");
                                return ok;
                              },
                              t("admin.verifUpdated"),
                            )}
                            style={[styles.actionBtn, { backgroundColor: colors.dangerSoft }]}
                            accessibilityRole="button"
                          >
                            <Icon name="close-circle" size={15} color={colors.danger} />
                            <Text style={[styles.actionText, { color: colors.danger }]}>{t("admin.verifReject")}</Text>
                          </Pressable>
                        </View>
                      </View>
                    ) : (
                      <View style={styles.actions}>
                        <Pressable
                          disabled={busyId === row.user_id}
                          onPress={() => void act(row.user_id, () => backend.reviewVerification(actorId!, row.user_id, "approved"), t("admin.verifUpdated"))}
                          style={[styles.actionBtn, { backgroundColor: colors.successSoft }]}
                          accessibilityRole="button"
                        >
                          <Icon name="checkmark-circle" size={15} color={colors.success} />
                          <Text style={[styles.actionText, { color: colors.success }]}>{t("admin.verifApprove")}</Text>
                        </Pressable>
                        <Pressable
                          disabled={busyId === row.user_id}
                          onPress={() => { setRejectFor(row.user_id); setRejectReason(""); }}
                          style={[styles.actionBtn, { backgroundColor: colors.dangerSoft }]}
                          accessibilityRole="button"
                        >
                          <Icon name="close-circle" size={15} color={colors.danger} />
                          <Text style={[styles.actionText, { color: colors.danger }]}>{t("admin.verifReject")}</Text>
                        </Pressable>
                      </View>
                    )
                  ) : null}
                </View>
              );
            })
          )}
        </Card>

        {/* Live rides: both parties' current positions + saved history */}
        <Card style={{ gap: spacing.md }}>
          <View style={styles.sectionHead}>
            <Icon name="navigate" size={18} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{t("admin.liveTitle")}</Text>
              <Text style={styles.sectionHint}>{t("admin.liveHint")}</Text>
            </View>
          </View>

          {liveRides.length === 0 ? (
            <Text style={styles.emptyText}>{t("admin.noLiveRides")}</Text>
          ) : (
            liveRides.map((ride) => {
              const active = ["taken", "on_the_way", "picked_up"].includes(ride.request.status);
              const markers: MemberMarker[] = [];
              if (ride.requester_location) {
                markers.push({ id: ride.request.requester_id, location: ride.requester_location, hue: 205, name: ride.requester?.first_name });
              }
              if (ride.acceptor_location) {
                markers.push({ id: ride.request.acceptor_id ?? "acceptor", location: ride.acceptor_location, hue: 32, name: ride.acceptor?.first_name });
              }
              const center = ride.acceptor_location ?? ride.requester_location ?? ride.request.pickup;
              const open = historyFor === ride.request.id;
              return (
                <View key={ride.request.id} style={styles.rideBlock}>
                  <View style={styles.rideHead}>
                    <Text style={styles.rideTitle} numberOfLines={1}>
                      {ride.request.pickup_label} → {ride.request.destination_label}
                    </Text>
                    <View style={[styles.stateChip, { backgroundColor: active ? colors.successSoft : colors.surfaceAlt }]}>
                      <Text style={[styles.stateChipText, { color: active ? colors.success : colors.textMuted }]}>
                        {active ? t("admin.inProgress") : t(`status.${ride.request.status}`)}
                      </Text>
                    </View>
                  </View>

                  <DhakaMap
                    height={170}
                    pickup={ride.request.pickup}
                    destination={ride.request.destination}
                    members={markers}
                    acceptorLocation={ride.acceptor_location}
                    route={[ride.request.pickup, ride.request.destination]}
                    centerOverride={center}
                    showControls={false}
                  />

                  <View style={styles.partyRow}>
                    <View style={styles.partyCell}>
                      <Icon name="person" size={13} color={colors.primary} />
                      <Text style={styles.partyName} numberOfLines={1}>{ride.requester?.first_name ?? "—"}</Text>
                      <Text style={styles.partyTime}>{ride.requester_location ? clockTime(ride.last_ping_at ?? "") : "—"}</Text>
                    </View>
                    <View style={styles.partyCell}>
                      <Icon name="car" size={13} color={colors.accentDark} />
                      <Text style={styles.partyName} numberOfLines={1}>{ride.acceptor?.first_name ?? "—"}</Text>
                      <Text style={styles.partyTime}>{ride.acceptor_location ? clockTime(ride.last_ping_at ?? "") : "—"}</Text>
                    </View>
                  </View>

                  <Text style={styles.rideMeta}>
                    {t("admin.pings", { count: ride.ping_count })}
                    {ride.last_ping_at ? ` · ${t("admin.lastSeen", { time: clockTime(ride.last_ping_at) })}` : ""}
                  </Text>

                  <Pressable onPress={() => void toggleHistory(ride.request.id)} style={styles.historyBtn} accessibilityRole="button">
                    <Icon name={open ? "time" : "time-outline"} size={15} color={colors.primary} />
                    <Text style={styles.historyBtnText}>{open ? t("admin.hideHistory") : t("admin.viewHistory")}</Text>
                  </Pressable>

                  {open ? (
                    historyLoading ? (
                      <Text style={styles.emptyText}>{t("common.loading")}</Text>
                    ) : history.length === 0 ? (
                      <Text style={styles.emptyText}>{t("admin.noHistory")}</Text>
                    ) : (
                      <View style={styles.historyList}>
                        {history.map((ping) => (
                          <View key={ping.id} style={styles.historyRow}>
                            <Icon name={ping.role === "acceptor" ? "car" : "person"} size={12} color={ping.role === "acceptor" ? colors.accentDark : colors.primary} />
                            <Text style={styles.historyName} numberOfLines={1}>
                              {ping.role === "acceptor" ? ride.acceptor?.first_name ?? "—" : ride.requester?.first_name ?? "—"}
                            </Text>
                            <Text style={styles.historyCoords}>{ping.location.lat.toFixed(4)}, {ping.location.lng.toFixed(4)}</Text>
                            <Text style={styles.historyTime}>{clockTime(ping.recorded_at)}</Text>
                          </View>
                        ))}
                      </View>
                    )
                  ) : null}
                </View>
              );
            })
          )}
        </Card>

        {/* Ratings & feedback review */}
        <Card style={{ gap: spacing.md }}>
          <View style={styles.sectionHead}>
            <Icon name="star" size={18} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{t("admin.ratingsTitle")}</Text>
              <Text style={styles.sectionHint}>{t("admin.ratingsHint")}</Text>
            </View>
          </View>

          {ratingFeed.length === 0 ? (
            <Text style={styles.emptyText}>{t("admin.noRatings")}</Text>
          ) : (
            ratingFeed.slice(0, 25).map((rating) => {
              const from = profileById(profiles, rating.rater_id);
              const about = profileById(profiles, rating.ratee_id);
              return (
                <View key={rating.id} style={styles.ratingItem}>
                  <View style={styles.ratingTop}>
                    <View style={styles.ratingStars}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Icon key={n} name={n <= rating.stars ? "star" : "star-outline"} size={15} color={colors.accent} />
                      ))}
                    </View>
                    <Text style={styles.ratingTime}>{timeAgo(rating.created_at, t)}</Text>
                  </View>
                  <Text style={styles.ratingMeta}>
                    {t("admin.ratingFrom", { name: from ? displayName(from) : rating.rater_id })}
                    {" · "}
                    {t("admin.ratingAbout", { name: about ? displayName(about) : rating.ratee_id })}
                  </Text>
                  {rating.feedback ? <Text style={styles.ratingFeedback}>“{rating.feedback}”</Text> : null}
                </View>
              );
            })
          )}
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
                    <Icon name="ban" size={12} color={colors.danger} />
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
                    <Icon name="checkmark-done" size={15} color={colors.success} />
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
                  <Icon name={profile.suspended ? "lock-open" : "ban"} size={15} color={profile.suspended ? colors.primary : colors.danger} />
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
                  <Icon name="chatbubble-ellipses" size={15} color={colors.primary} />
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
                    <Icon name="send" size={18} color={colors.white} />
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

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerTitle: { fontSize: 18, fontWeight: "800", color: colors.text },
  body: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, padding: spacing.lg },
  overviewHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  verifBlock: { gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  idImages: { flexDirection: "row", gap: spacing.sm },
  idImageWrap: { flex: 1, gap: 4 },
  idImage: { width: "100%", aspectRatio: 1.586, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  idImageLabel: { fontSize: 11, fontWeight: "700", color: colors.textMuted },
  verifNote: { fontSize: 12, color: colors.textMuted },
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
  sendBtn: { width: 44, height: 44, borderRadius: radius.full, backgroundColor: colors.primarySolid, alignItems: "center", justifyContent: "center" },
  emptyText: { textAlign: "center", color: colors.textMuted, padding: spacing.lg },
  sectionHead: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  sectionHint: { fontSize: 12, color: colors.textMuted, lineHeight: 16, marginTop: 2 },
  rideBlock: { gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  rideHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  rideTitle: { flex: 1, fontSize: 14, fontWeight: "800", color: colors.text },
  stateChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full },
  stateChipText: { fontSize: 11, fontWeight: "800" },
  partyRow: { flexDirection: "row", gap: spacing.md },
  partyCell: { flex: 1, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: colors.background, borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: 6 },
  partyName: { flex: 1, fontSize: 13, fontWeight: "700", color: colors.text },
  partyTime: { fontSize: 11, color: colors.textMuted },
  rideMeta: { fontSize: 11, color: colors.textMuted },
  historyBtn: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.full, backgroundColor: colors.primarySoft },
  historyBtnText: { fontSize: 12, fontWeight: "800", color: colors.primary },
  historyList: { gap: 4 },
  historyRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 3 },
  historyName: { width: 74, fontSize: 12, fontWeight: "700", color: colors.text },
  historyCoords: { flex: 1, fontSize: 11, color: colors.textMuted },
  historyTime: { fontSize: 11, color: colors.textMuted },
  ratingItem: { gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  ratingTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  ratingStars: { flexDirection: "row", gap: 2 },
  ratingTime: { fontSize: 11, color: colors.textMuted },
  ratingMeta: { fontSize: 12, color: colors.textMuted },
  ratingFeedback: { fontSize: 13, color: colors.text, fontStyle: "italic" },
});
