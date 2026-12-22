import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { LinearGradient } from "expo-linear-gradient";
import { AppWordmark } from "@/components/AppWordmark";
import { Avatar } from "@/components/Avatar";
import { IconButton, SectionHeader, EmptyState } from "@/components/ui";
import { MomentsStrip } from "@/features/moments/MomentsStrip";
import { RequestCard } from "@/features/ride/RequestCard";
import { BookingSheet } from "@/features/ride/BookingSheet";
import { useLocation } from "@/features/ride/useLocation";
import { PostCard } from "@/features/community/PostCard";
import { colors, gradients, radius, shadow, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { isDemoMode } from "@/lib/backend";
import { useAuthStore } from "@/stores/authStore";
import { useBookingIntent, type BookingIntent } from "@/stores/bookingIntentStore";
import { useDataStore, openRequests, unreadNotificationCount, profileById } from "@/stores/dataStore";

export default function Home() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const profile = useAuthStore((s) => s.profile);
  const profiles = useDataStore((s) => s.profiles);
  const requests = useDataStore((s) => s.requests);
  const posts = useDataStore((s) => s.posts);
  const notifications = useDataStore((s) => s.notifications);
  const { location } = useLocation();
  const [booking, setBooking] = useState(false);
  const [service, setService] = useState<"car" | "parcel">("car");
  const intentDestination = useBookingIntent((s) => s.destination);
  const [initialDestination, setInitialDestination] = useState<BookingIntent | null>(null);
  const [appliedIntent, setAppliedIntent] = useState<number | null>(null);

  if (intentDestination && intentDestination.at !== appliedIntent) {
    setAppliedIntent(intentDestination.at);
    setInitialDestination(intentDestination);
    setService("car");
    setBooking(true);
  }

  useEffect(() => {
    if (intentDestination) useBookingIntent.getState().clear();
  }, [intentDestination]);

  const open = openRequests(requests);
  const unread = unreadNotificationCount(notifications);
  const me = profileById(profiles, actorId) ?? profile;

  function startBooking(s: "car" | "parcel") {
    setService(s);
    setBooking(true);
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.appbar}>
        <View>
          <AppWordmark size={30} />
          <Text style={styles.tagline}>{t("app.tagline")}</Text>
        </View>
        <View style={styles.appbarRight}>
          <IconButton name="search" onPress={() => router.push("/search")} bg={colors.surfaceAlt} label={t("search.title")} />
          <IconButton name="notifications-outline" onPress={() => router.push("/notifications")} badge={unread} bg={colors.surfaceAlt} label={t("notifications.title")} />
          <Avatar profile={me} size={40} onPress={() => router.push("/profile")} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body} stickyHeaderIndices={[1]}>
        <LinearGradient colors={[...gradients.hero]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroTop}>
            <Text style={[styles.heroTitle, { flex: 1 }]}>{t("home.welcome")}{me?.first_name ? `, ${me.first_name}` : ""}</Text>
          </View>
          <Text style={styles.heroSub}>{t("home.subtitle")}</Text>
          <Text style={styles.heroMotto}>{t("app.motto")}</Text>
        </LinearGradient>

        <View style={styles.stickyStrip}><MomentsStrip /></View>

        <View style={styles.content}>
          <View style={styles.quickActions}>
            <Pressable style={[styles.quick, { backgroundColor: colors.primarySolid }]} onPress={() => startBooking("car")} accessibilityRole="button" accessibilityLabel={t("home.requestRide")}>
              <View style={styles.quickIcon}><Icon name="car-sport" size={26} color={colors.primary} /></View>
              <Text style={[styles.quickText, { color: colors.white }]}>{t("home.requestRide")}</Text>
            </Pressable>
            <Pressable style={[styles.quick, { backgroundColor: colors.accent }]} onPress={() => startBooking("parcel")} accessibilityRole="button" accessibilityLabel={t("home.sendParcel")}>
              <View style={styles.quickIcon}><Icon name="cube" size={26} color={colors.accentDark} /></View>
              <Text style={[styles.quickText, { color: colors.navy }]}>{t("home.sendParcel")}</Text>
            </Pressable>
          </View>

          {isDemoMode ? (
            <View style={styles.demoBanner}><Icon name="flask-outline" size={16} color={colors.primaryDark} /><Text style={styles.demoText}>{t("home.demoBanner")}</Text></View>
          ) : null}

          <SectionHeader title={`${t("home.openRequests")} · ${open.length}`} action={t("home.seeAll")} onAction={() => router.push("/(tabs)/rideshare")} />
          {open.length === 0 ? (
            <EmptyState icon="car-outline" title={t("home.noRequests")} />
          ) : (
            <View style={{ gap: spacing.md }}>{open.slice(0, 4).map((r) => <RequestCard key={r.id} request={r} />)}</View>
          )}

          <SectionHeader title={t("home.latestPosts")} action={t("home.seeAll")} onAction={() => router.push("/(tabs)/community")} />
          <View style={{ gap: spacing.md }}>
            {posts.slice(0, 3).map((p) => <PostCard key={p.id} post={p} />)}
          </View>
        </View>
      </ScrollView>

      <Pressable style={styles.fab} onPress={() => router.push("/create-post")} accessibilityRole="button" accessibilityLabel={t("community.createPost")}>
        <Icon name="add" size={30} color={colors.navy} />
      </Pressable>

      <BookingSheet visible={booking} onClose={() => setBooking(false)} userLocation={location} initialService={service} initialDestination={initialDestination} />
    </SafeAreaView>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  appbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  tagline: { fontSize: 11, color: colors.textMuted, fontWeight: "600", marginTop: 1 },
  appbarRight: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  body: { paddingBottom: spacing.xxl },
  hero: { margin: spacing.lg, borderRadius: radius.xl, padding: spacing.xl, gap: 6, ...shadow.card },
  heroTop: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  heroTitle: { fontSize: 24, fontWeight: "800", color: colors.white },
  heroSub: { fontSize: 15, color: "rgba(255,255,255,0.9)" },
  heroMotto: { fontSize: 13, fontWeight: "800", color: colors.accent, marginTop: spacing.sm, letterSpacing: 1 },
  stickyStrip: { backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: spacing.md },
  quickActions: { flexDirection: "row", gap: spacing.md },
  quick: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md, borderRadius: radius.lg, padding: spacing.lg, ...shadow.card },
  quickIcon: { width: 46, height: 46, borderRadius: radius.md, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  quickText: { flex: 1, fontSize: 16, fontWeight: "800" },
  demoBanner: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.md },
  demoText: { flex: 1, fontSize: 12, color: colors.primaryDark, fontWeight: "600", lineHeight: 17 },
  fab: { position: "absolute", right: 20, bottom: 24, width: 60, height: 60, borderRadius: 30, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center", ...shadow.float },
});