/**
 * Safety screen — opened by "Danger" on a route alert, or from the ride screen.
 *
 * Three actions only:
 *   1. Call the national emergency number (999, from config/safety.ts)
 *   2. Share the live position with the emergency contact saved in the profile
 *   3. Notify ULAB GO! support (flags the ride and keeps its live position
 *      visible to admin reviewers only)
 *
 * It never claims to contact the police or to guarantee help.
 */
import React, { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/ui";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { RIDE_SAFETY } from "@/config/safety";
import { backend } from "@/lib/backend";
import { mapsLink } from "@/lib/rideSafety";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, profileById } from "@/stores/dataStore";
import { useLocationStore } from "@/stores/locationStore";
import { toast } from "@/stores/toastStore";

export default function SafetyScreen() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const rideId = String(id ?? "");
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const profiles = useDataStore((s) => s.profiles);
  const me = profileById(profiles, actorId);
  const coords = useLocationStore((s) => s.coords);
  const [notified, setNotified] = useState(false);

  useEffect(() => {
    void useLocationStore.getState().watch();
  }, []);

  async function notifySupport() {
    if (!actorId || !rideId) return;
    const ok = await backend.reportRideSafety(actorId, rideId, "Safety screen opened");
    if (ok) {
      setNotified(true);
      toast(t("safety.supportNotified"), "success");
    } else {
      toast(t("common.error"), "danger");
    }
  }

  function callEmergency() {
    Linking.openURL(`tel:${RIDE_SAFETY.emergencyNumber}`).catch(() =>
      toast(RIDE_SAFETY.emergencyNumber, "info"),
    );
  }

  function shareWithContact() {
    if (!me?.emergency_contact_phone) return;
    const point = coords
      ? `${t("safety.livePosition")}: ${mapsLink(coords)}`
      : t("safety.noFixYet");
    const body = `${t("safety.contactMessage")} ${point}`;
    Linking.openURL(`sms:${me.emergency_contact_phone}?body=${encodeURIComponent(body)}`).catch(() =>
      toast(me.emergency_contact_phone ?? "", "info"),
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
        <Text style={styles.headerTitle}>{t("safety.screenTitle")}</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.banner}>
          <Icon name="alert-circle" size={22} color={colors.danger} />
          <Text style={styles.bannerText}>{t("safety.screenIntro")}</Text>
        </View>

        <Pressable
          style={styles.callCard}
          onPress={callEmergency}
          accessibilityRole="button"
          accessibilityLabel={`${t("safety.callNumber")} ${RIDE_SAFETY.emergencyNumber}`}
        >
          <View style={styles.callIcon}>
            <Icon name="call" size={26} color={colors.white} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.callTitle}>{t("safety.callNumber")} {RIDE_SAFETY.emergencyNumber}</Text>
            <Text style={styles.callHint}>{t("safety.callHint")}</Text>
          </View>
          <Icon name="chevron-forward" size={22} color={colors.white} />
        </Pressable>

        {me?.emergency_contact_phone ? (
          <Button
            title={t("safety.shareWithContact", { name: me.emergency_contact_name || t("safety.emergencyContact") })}
            variant="primary"
            onPress={shareWithContact}
          />
        ) : (
          <Pressable style={styles.missingRow} onPress={() => router.push("/emergency-contact")} accessibilityRole="button">
            <Icon name="person-add-outline" size={18} color={colors.primary} />
            <Text style={styles.missingText}>{t("safety.noContact")}</Text>
            <Text style={styles.missingAction}>{t("safety.addContact")}</Text>
          </Pressable>
        )}

        <Button
          title={notified ? t("safety.supportNotified") : t("safety.notifySupport")}
          variant="secondary"
          onPress={() => void notifySupport()}
          disabled={notified}
        />

        {coords ? (
          <View style={styles.positionRow}>
            <Icon name="location" size={14} color={colors.success} />
            <Text style={styles.positionText}>
              {t("safety.livePosition")} · {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
            </Text>
          </View>
        ) : null}

        <Text style={styles.disclaimer}>{t("safety.disclaimer")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: "row", alignItems: "center", justifyContent: "space-between",
      paddingHorizontal: spacing.sm, paddingVertical: spacing.sm,
      backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border,
    },
    headerTitle: { fontSize: 18, fontWeight: "800", color: colors.text },
    body: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
    banner: {
      flexDirection: "row", alignItems: "flex-start", gap: spacing.sm,
      backgroundColor: colors.dangerSoft, borderRadius: radius.md, padding: spacing.md,
    },
    bannerText: { flex: 1, fontSize: 13, fontWeight: "600", color: colors.text, lineHeight: 19 },
    callCard: {
      flexDirection: "row", alignItems: "center", gap: spacing.md,
      backgroundColor: colors.danger, borderRadius: radius.lg, padding: spacing.lg,
    },
    callIcon: {
      width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(255,255,255,0.18)",
      alignItems: "center", justifyContent: "center",
    },
    callTitle: { fontSize: 20, fontWeight: "900", color: colors.white },
    callHint: { fontSize: 12, color: colors.white, opacity: 0.9, marginTop: 2 },
    missingRow: {
      flexDirection: "row", alignItems: "center", gap: spacing.sm,
      backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1,
      borderColor: colors.border, padding: spacing.md,
    },
    missingText: { flex: 1, fontSize: 13, color: colors.textMuted },
    missingAction: { fontSize: 13, fontWeight: "800", color: colors.primary },
    positionRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    positionText: { fontSize: 12, color: colors.textMuted },
    disclaimer: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  });
