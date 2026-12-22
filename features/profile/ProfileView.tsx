import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/ui";
import { colors, radius, spacing, useTheme, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { isVideoSource } from "@/lib/mediaUpload";
import { formatBdt } from "@/lib/dhaka";
import { displayName, type PlatformCharge, type RideRating } from "@/lib/types";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, followerCount, isFollowing, profileById } from "@/stores/dataStore";
import { useMomentViewerStore } from "@/stores/momentViewerStore";
import { timeAgo } from "@/lib/time";
import { toast } from "@/stores/toastStore";

type Tab = "posts" | "moments" | "rides" | "ratings" | "money";

const PAGE_SIZE = 12;

function Stars({ value, size = 13 }: { value: number; size?: number }) {
  useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 1 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon key={n} name={n <= Math.round(value) ? "star" : "star-outline"} size={size} color={colors.accent} />
      ))}
    </View>
  );
}

export function ProfileView({ userId, isOwn, initialTab }: { userId: string; isOwn: boolean; initialTab?: Tab }) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const authProfile = useAuthStore((s) => s.profile);
  const profiles = useDataStore((s) => s.profiles);
  const posts = useDataStore((s) => s.posts);
  const moments = useDataStore((s) => s.moments);
  const requests = useDataStore((s) => s.requests);
  const follows = useDataStore((s) => s.follows);

  const [tab, setTab] = useState<Tab>(initialTab ?? "posts");
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [ratings, setRatings] = useState<RideRating[]>([]);
  const [charges, setCharges] = useState<PlatformCharge[]>([]);
  const [busy, setBusy] = useState(false);

  const profile = profileById(profiles, userId) ?? (isOwn ? authProfile : null);
  const myPosts = useMemo(() => posts.filter((p) => p.user_id === userId), [posts, userId]);
  const myMoments = useMemo(() => moments.filter((m) => m.user_id === userId), [moments, userId]);
  const myRides = useMemo(
    () => requests.filter((r) => r.requester_id === userId || r.acceptor_id === userId),
    [requests, userId],
  );

  // The grid renders one page at a time and grows as the user scrolls.
  const shownPosts = useMemo(() => myPosts.slice(0, pageSize), [myPosts, pageSize]);
  const shownMoments = useMemo(() => myMoments.slice(0, pageSize), [myMoments, pageSize]);
  const shownRides = useMemo(() => myRides.slice(0, pageSize), [myRides, pageSize]);
  const shownRatings = useMemo(() => ratings.slice(0, pageSize), [ratings, pageSize]);

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height < contentSize.height - 320) return;
    setPageSize((current) => current + PAGE_SIZE);
  }, []);
  const completedRides = myRides.filter((r) => r.status === "completed").length;
  const following = isFollowing(follows, actorId, userId);
  const followers = followerCount(follows, userId);

  useEffect(() => {
    if (!actorId) return;
    void backend.listUserRatings(actorId, userId).then(setRatings).catch(() => setRatings([]));
    if (isOwn) void backend.listMyCharges(actorId).then(setCharges).catch(() => setCharges([]));
    else void Promise.resolve().then(() => setCharges([]));
  }, [actorId, userId, isOwn]);

  const earnings = useMemo(() => {
    const gross = myRides
      .filter((r) => r.acceptor_id === userId && r.status === "completed" && r.service !== "parcel")
      .reduce((sum, r) => sum + r.fare, 0);
    const service = charges.reduce((sum, c) => sum + c.amount, 0);
    const due = charges.filter((c) => !c.paid).reduce((sum, c) => sum + c.amount, 0);
    const paid = charges.filter((c) => c.paid).reduce((sum, c) => sum + c.amount, 0);
    return { gross, service, net: gross - service, due, paid };
  }, [myRides, charges, userId]);

  async function toggleFollow() {
    if (!actorId || busy) return;
    setBusy(true);
    try {
      if (following) await backend.unfollowUser(actorId, userId);
      else await backend.followUser(actorId, userId);
    } finally {
      setBusy(false);
    }
  }

  async function openChat() {
    if (!actorId || busy) return;
    setBusy(true);
    try {
      const id = await backend.startConversation(actorId, userId);
      router.push({ pathname: "/chat/[id]", params: { id } });
    } catch {
      toast(t("chat.blockedCannotMessage"), "danger");
    } finally {
      setBusy(false);
    }
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <View style={styles.header}>
          <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
          <Text style={styles.headerTitle}>{t("profile.title")}</Text>
          <View style={{ width: 44 }} />
        </View>
        <View style={styles.empty}><Text style={styles.emptyText}>{t("common.empty")}</Text></View>
      </SafeAreaView>
    );
  }

  const email = profile.email ?? "";
  const tabs: { key: Tab; label: string }[] = [
    { key: "posts", label: t("profile.tabPosts") },
    { key: "moments", label: t("profile.tabMoments") },
    { key: "rides", label: t("profile.tabRides") },
    { key: "ratings", label: t("profile.tabRatings") },
  ];
  if (isOwn) tabs.push({ key: "money", label: t("profile.paymentHistory") });

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)")} label={t("common.back")} />
        <Text style={styles.headerTitle}>{isOwn ? t("profile.title") : displayName(profile)}</Text>
        {isOwn ? (
          <IconButton name="settings-outline" onPress={() => router.push("/settings")} label={t("settings.title")} />
        ) : (
          <View style={{ width: 44 }} />
        )}
      </View>

      <ScrollView contentContainerStyle={styles.body} onScroll={onScroll} scrollEventThrottle={120}>
        <View style={styles.head}>
          <Avatar profile={profile} size={92} />
          <View style={styles.headBody}>
            <Text style={styles.name} numberOfLines={1}>{displayName(profile)}</Text>
            {email ? (
              <View style={styles.verified}>
                <Icon name="checkmark-circle" size={14} color={colors.primary} />
                <Text style={styles.verifiedText} numberOfLines={1}>{email}</Text>
              </View>
            ) : null}
            <Text style={styles.bio} numberOfLines={3}>{profile.bio?.trim() || t("profile.bioFallback")}</Text>
          </View>
        </View>

        <View style={styles.stats}>
          <View style={styles.stat}>
            <View style={styles.ratingRow}>
              <Text style={styles.statValue}>{(profile.rating ?? 0).toFixed(1)}</Text>
              <Stars value={profile.rating ?? 0} />
            </View>
            <Text style={styles.statLabel}>{t("profile.rating")}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={styles.statValue}>{completedRides}</Text>
            <Text style={styles.statLabel}>{t("profile.rides")}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={styles.statValue}>{myPosts.length}</Text>
            <Text style={styles.statLabel}>{t("profile.posts")}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={styles.statValue}>{myMoments.length}</Text>
            <Text style={styles.statLabel}>{t("profile.moments")}</Text>
          </View>
        </View>

        <Text style={styles.followers}>{followers} {t("profile.followers")}</Text>

        {isOwn ? (
          <View style={styles.actions}>
            <Button title={t("profile.editProfile")} onPress={() => router.push("/edit-profile")} style={{ flex: 1 }} />
            <Button title={t("settings.title")} variant="ghost" onPress={() => router.push("/settings")} style={{ flex: 1 }} />
          </View>
        ) : (
          <View style={styles.actions}>
            <Button
              title={following ? t("profile.unfollow") : t("profile.follow")}
              variant={following ? "ghost" : "primary"}
              onPress={() => void toggleFollow()}
              loading={busy}
              style={{ flex: 1 }}
            />
            <Button title={t("profile.message")} onPress={() => void openChat()} disabled={busy} style={{ flex: 1 }} />
          </View>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {tabs.map((item) => (
            <Pressable
              key={item.key}
              onPress={() => { setTab(item.key); setPageSize(PAGE_SIZE); }}
              style={[styles.tab, tab === item.key && styles.tabActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: tab === item.key }}
            >
              <Text style={[styles.tabText, tab === item.key && styles.tabTextActive]}>{item.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {tab === "posts" ? (
          myPosts.length === 0 ? (
            <Text style={styles.emptyText}>{t("profile.noPosts")}</Text>
          ) : (
            <View style={styles.grid}>
              {shownPosts.map((p) => {
                const firstIsVideo = (p.media_types?.[0] ?? "image") === "video";
                return (
                  <View key={p.id} style={styles.tile}>
                    {p.image_paths[0] && !firstIsVideo ? (
                      <Image
                        source={{ uri: p.image_paths[0] }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                        transition={120}
                        recyclingKey={p.image_paths[0]}
                      />
                    ) : firstIsVideo ? (
                      <View style={[StyleSheet.absoluteFill, styles.videoTile]}>
                        <Icon name="play-circle" size={30} color={colors.white} />
                      </View>
                    ) : (
                      <View style={[StyleSheet.absoluteFill, styles.textTile]}>
                        <Text style={styles.tileText} numberOfLines={4}>{p.text}</Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )
        ) : null}

        {tab === "moments" ? (
          myMoments.length === 0 ? (
            <Text style={styles.emptyText}>{t("profile.noMoments")}</Text>
          ) : (
            <View style={styles.grid}>
              {shownMoments.map((m) => (
                <Pressable
                  key={m.id}
                  style={[styles.tile, { backgroundColor: m.bg_color ?? colors.primary }]}
                  onPress={() => useMomentViewerStore.getState().openViewer(userId, m.id)}
                  accessibilityRole="button"
                  accessibilityLabel={m.caption ?? m.text ?? t("profile.moments")}
                >
                  {m.media_path && !isVideoSource(m.media_path, m.media) ? (
                    <Image
                      source={{ uri: m.media_path }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      transition={120}
                      recyclingKey={m.media_path}
                    />
                  ) : m.media_path ? (
                    <View style={[StyleSheet.absoluteFill, styles.videoTile]}>
                      <Icon name="play-circle" size={30} color={colors.white} />
                    </View>
                  ) : (
                    <View style={[StyleSheet.absoluteFill, styles.textTile, { backgroundColor: m.bg_color ?? colors.primary }]}>
                      <Text style={[styles.tileText, { color: m.text_color ?? colors.white }]} numberOfLines={3}>{m.text}</Text>
                    </View>
                  )}
                  {m.visibility === "followers" ? (
                    <View style={styles.lock}><Icon name="people" size={12} color={colors.white} /></View>
                  ) : null}
                </Pressable>
              ))}
            </View>
          )
        ) : null}

        {tab === "rides" ? (
          myRides.length === 0 ? (
            <Text style={styles.emptyText}>{t("profile.noRides")}</Text>
          ) : (
            shownRides.map((r) => (
              <Pressable
                key={r.id}
                style={styles.rideRow}
                onPress={() => router.push({ pathname: "/request/[id]", params: { id: r.id } })}
                accessibilityRole="button"
              >
                <View style={styles.rideIcon}>
                  <Icon name={r.service === "parcel" ? "cube-outline" : r.service === "bike" ? "bicycle-outline" : "car-sport-outline"} size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rideTitle} numberOfLines={1}>{r.pickup_label} → {r.destination_label}</Text>
                  <Text style={styles.rideMeta}>{t(`status.${r.status}`)} · {r.service} · {formatBdt(r.fare)}</Text>
                </View>
                <Icon name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>
            ))
          )
        ) : null}

        {tab === "ratings" ? (
          ratings.length === 0 ? (
            <Text style={styles.emptyText}>{t("profile.noRatings")}</Text>
          ) : (
            shownRatings.map((r) => {
              const rater = profileById(profiles, r.rater_id);
              return (
                <View key={r.id} style={styles.reviewRow}>
                  <Avatar profile={rater} size={40} />
                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={styles.reviewHead}>
                      <Text style={styles.reviewName} numberOfLines={1}>{displayName(rater)}</Text>
                      <Stars value={r.stars} size={12} />
                    </View>
                    {r.feedback ? <Text style={styles.reviewText}>{r.feedback}</Text> : null}
                    <Text style={styles.reviewTime}>{timeAgo(r.created_at, t)}</Text>
                  </View>
                </View>
              );
            })
          )
        ) : null}

        {tab === "money" && isOwn ? (
          <View style={{ gap: spacing.md }}>
            <View style={styles.moneyCard}>
              <View style={styles.moneyHead}>
                <Icon name="lock-closed" size={14} color={colors.primary} />
                <Text style={styles.moneyPrivate}>{t("profile.moneyOnlyYou")}</Text>
              </View>
              <View style={styles.moneyRow}><Text style={styles.moneyLabel}>{t("profile.grossFares")}</Text><Text style={styles.moneyValue}>{formatBdt(earnings.gross)}</Text></View>
              <View style={styles.moneyRow}><Text style={styles.moneyLabel}>{t("profile.totalServiceCharges")}</Text><Text style={[styles.moneyValue, { color: colors.danger }]}>−{formatBdt(earnings.service)}</Text></View>
              <View style={[styles.moneyRow, styles.moneyTotal]}>
                <Text style={styles.moneyTotalLabel}>{t("profile.netEarnings")}</Text>
                <Text style={styles.moneyTotalValue}>{formatBdt(Math.max(0, earnings.net))}</Text>
              </View>
              <View style={styles.moneySplit}>
                <View style={styles.moneyPill}><Text style={styles.moneyPillLabel}>{t("profile.due")}</Text><Text style={styles.moneyPillValue}>{formatBdt(earnings.due)}</Text></View>
                <View style={styles.moneyPill}><Text style={styles.moneyPillLabel}>{t("profile.paid")}</Text><Text style={styles.moneyPillValue}>{formatBdt(earnings.paid)}</Text></View>
              </View>
            </View>
            {charges.length === 0 ? (
              <Text style={styles.emptyText}>{t("profile.noCharges")}</Text>
            ) : (
              charges.map((c) => (
                <View key={c.id} style={styles.chargeRow}>
                  <View style={[styles.chargeIcon, { backgroundColor: c.paid ? colors.successSoft : colors.dangerSoft }]}>
                    <Icon name={c.paid ? "checkmark" : "time-outline"} size={16} color={c.paid ? colors.success : colors.danger} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rideTitle}>{formatBdt(c.amount)}</Text>
                    <Text style={styles.rideMeta}>{timeAgo(c.created_at, t)}</Text>
                  </View>
                  <Text style={[styles.chargeStatus, { color: c.paid ? colors.success : colors.danger }]}>{c.paid ? t("profile.paid") : t("profile.due")}</Text>
                </View>
              ))
            )}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const TILE_GAP = 3;

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerTitle: { fontSize: 18, fontWeight: "800", color: colors.text },
  body: { padding: spacing.lg, gap: spacing.md },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  headBody: { flex: 1, gap: 5 },
  name: { fontSize: 22, fontWeight: "800", color: colors.text },
  verified: { flexDirection: "row", alignItems: "center", gap: 4 },
  verifiedText: { flex: 1, fontSize: 12, fontWeight: "700", color: colors.primary },
  bio: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  stats: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingVertical: spacing.md },
  stat: { flex: 1, alignItems: "center", gap: 3 },
  ratingRow: { alignItems: "center", gap: 2 },
  statValue: { fontSize: 18, fontWeight: "800", color: colors.text },
  statLabel: { fontSize: 11, color: colors.textMuted },
  statDivider: { width: 1, height: 36, backgroundColor: colors.border },
  followers: { fontSize: 12, fontWeight: "700", color: colors.textMuted, marginTop: -spacing.xs },
  actions: { flexDirection: "row", gap: spacing.md },
  tabs: { gap: spacing.sm, paddingVertical: spacing.xs },
  tab: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.full, backgroundColor: colors.surfaceAlt },
  tabActive: { backgroundColor: colors.primarySolid },
  tabText: { fontSize: 13, fontWeight: "800", color: colors.textMuted },
  tabTextActive: { color: colors.white },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: TILE_GAP, marginHorizontal: -TILE_GAP },
  tile: { width: "32.4%", aspectRatio: 1, borderRadius: 4, overflow: "hidden", backgroundColor: colors.surfaceAlt },
  textTile: { alignItems: "center", justifyContent: "center", padding: spacing.sm, backgroundColor: colors.primarySoft },
  videoTile: { alignItems: "center", justifyContent: "center", backgroundColor: colors.navy },
  tileText: { fontSize: 11, fontWeight: "700", color: colors.text, textAlign: "center" },
  lock: { position: "absolute", right: 5, bottom: 5, backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 10, padding: 4 },
  emptyText: { textAlign: "center", fontSize: 13, color: colors.textMuted, paddingVertical: spacing.xl },
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  rideRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  rideIcon: { width: 42, height: 42, borderRadius: radius.full, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  rideTitle: { fontSize: 14, fontWeight: "700", color: colors.text },
  rideMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  reviewRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  reviewHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  reviewName: { flex: 1, fontSize: 14, fontWeight: "800", color: colors.text },
  reviewText: { fontSize: 13, color: colors.text, lineHeight: 18 },
  reviewTime: { fontSize: 11, color: colors.textMuted },
  moneyCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, gap: spacing.sm },
  moneyHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: spacing.xs },
  moneyPrivate: { fontSize: 12, fontWeight: "700", color: colors.primary },
  moneyRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  moneyLabel: { fontSize: 14, color: colors.textMuted },
  moneyValue: { fontSize: 15, fontWeight: "700", color: colors.text },
  moneyTotal: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm, marginTop: spacing.xs },
  moneyTotalLabel: { fontSize: 15, fontWeight: "800", color: colors.text },
  moneyTotalValue: { fontSize: 20, fontWeight: "800", color: colors.success },
  moneySplit: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs },
  moneyPill: { flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.md },
  moneyPillLabel: { fontSize: 11, fontWeight: "700", color: colors.textMuted },
  moneyPillValue: { fontSize: 16, fontWeight: "800", color: colors.text, marginTop: 2 },
  chargeRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  chargeIcon: { width: 34, height: 34, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  chargeStatus: { fontSize: 12, fontWeight: "800" },
});
