import React from "react";
import { View, Text, StyleSheet, ScrollView, Switch, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Button } from "@/components/Button";
import { Avatar } from "@/components/Avatar";
import { Card, IconButton } from "@/components/ui";
import { colors, radius, spacing } from "@/constants/theme";
import { useT } from "@/i18n";
import { useLocaleStore } from "@/i18n";
import { backend } from "@/lib/backend";
import { displayName } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import { APP_CONFIG } from "@/config/app.config";
import { useAuthStore } from "@/stores/authStore";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useDataStore, profileById } from "@/stores/dataStore";
import { useLocationStore } from "@/stores/locationStore";
import { toast } from "@/stores/toastStore";

export default function Settings() {
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const settings = useDataStore((s) => s.settings);
  const profiles = useDataStore((s) => s.profiles);
  const blocks = useDataStore((s) => s.blocks);
  const me = profileById(profiles, actorId);
  const blockedProfiles = blocks
    .filter((b) => b.blocker_id === actorId)
    .map((b) => profileById(profiles, b.blocked_id))
    .filter((p): p is NonNullable<typeof p> => !!p);
  const reset = useOnboardingStore((s) => s.reset);
  const { lang, setLang } = useLocaleStore();
  const tracking = useLocationStore((s) => s.tracking);
  const permission = useLocationStore((s) => s.permission);
  const coords = useLocationStore((s) => s.coords);
  const label = useLocationStore((s) => s.label);
  const locating = useLocationStore((s) => s.locating);

  async function toggleTracking(on: boolean) {
    const ok = await useLocationStore.getState().setTracking(on);
    if (on && !ok) toast(t("settings.locationDenied"), "info");
  }

  async function logout() {
    reset();
    await supabase.auth.signOut();
    router.replace("/(auth)/login");
  }

  async function unblock(userId: string) {
    if (!actorId) return;
    await backend.unblockUser(actorId, userId);
    toast(t("chat.unblockDone"), "success");
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
        <Text style={styles.title}>{t("settings.title")}</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {me?.is_admin ? (
          <Pressable style={styles.adminRow} onPress={() => router.push("/admin")} accessibilityRole="button" accessibilityLabel={t("admin.title")}>
            <View style={styles.adminIcon}><Ionicons name="shield-checkmark" size={20} color={colors.white} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>{t("admin.title")}</Text>
              <Text style={styles.settingHint}>{t("admin.subtitle")}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.primary} />
          </Pressable>
        ) : null}

        <Card style={{ gap: spacing.md }}>
          <Text style={styles.cardTitle}>{t("settings.account")}</Text>
          <View style={styles.accountHead}>
            <Avatar profile={me} size={52} />
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel} numberOfLines={1}>{displayName(me)}</Text>
              <Text style={styles.settingHint} numberOfLines={1}>{me?.email || t("profile.bioFallback")}</Text>
            </View>
          </View>
          <Pressable style={styles.settingRow} onPress={() => router.push("/edit-profile")} accessibilityRole="button">
            <Ionicons name="person-outline" size={20} color={colors.primary} />
            <Text style={[styles.settingLabel, { flex: 1 }]}>{t("profile.editProfile")}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
          <Pressable style={styles.settingRow} onPress={() => router.push({ pathname: "/profile", params: { tab: "money" } })} accessibilityRole="button">
            <Ionicons name="wallet-outline" size={20} color={colors.primary} />
            <Text style={[styles.settingLabel, { flex: 1 }]}>{t("profile.paymentHistory")}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
          <Pressable style={styles.settingRow} onPress={() => router.push("/delete-account")} accessibilityRole="button">
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
            <Text style={[styles.settingLabel, { flex: 1, color: colors.danger }]}>{t("settings.deleteAccount")}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
          <Text style={styles.settingHint}>{t("settings.accountHint")}</Text>
        </Card>

        <Card style={{ gap: spacing.md }}>
          <Text style={styles.cardTitle}>{t("settings.muteCategories")}</Text>
          {APP_CONFIG.notifyCategories.map((cat) => {
            const muted = !!settings?.muted?.[cat];
            return (
              <View key={cat} style={styles.settingRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingLabel}>{t(`settings.cat_${cat}`)}</Text>
                  <Text style={styles.settingHint}>{muted ? t("settings.muted") : t("settings.on")}</Text>
                </View>
                <Switch
                  value={!muted}
                  onValueChange={(on) => { if (actorId) void backend.setMuted(actorId, cat, !on); }}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                  thumbColor={colors.white}
                  accessibilityLabel={t(`settings.cat_${cat}`)}
                />
              </View>
            );
          })}
        </Card>

        <Card style={{ gap: spacing.md }}>
          <Text style={styles.cardTitle}>{t("settings.blockedAccounts")}</Text>
          {blockedProfiles.length === 0 ? (
            <Text style={styles.settingHint}>{t("settings.noBlockedAccounts")}</Text>
          ) : (
            blockedProfiles.map((p) => (
              <View key={p.id} style={styles.settingRow}>
                <Avatar profile={p} size={38} />
                <Text style={[styles.settingLabel, { flex: 1 }]} numberOfLines={1}>{displayName(p)}</Text>
                <Pressable style={styles.unblockBtn} onPress={() => void unblock(p.id)} accessibilityRole="button">
                  <Text style={styles.unblockText}>{t("chat.unblock")}</Text>
                </Pressable>
              </View>
            ))
          )}
          <Text style={styles.settingHint}>{t("settings.blockedHint")}</Text>
        </Card>

        <Card style={{ gap: spacing.md }}>
          <Text style={styles.cardTitle}>{t("settings.location")}</Text>
          <View style={styles.settingRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.settingLabel}>{t("settings.liveLocation")}</Text>
              <Text style={styles.settingHint} numberOfLines={2}>
                {tracking
                  ? coords
                    ? `${label ?? t("ride.myLocation")} · ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
                    : t("settings.locating")
                  : t("settings.locationOff")}
              </Text>
            </View>
            <Switch
              value={tracking}
              onValueChange={(on) => void toggleTracking(on)}
              disabled={locating}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
              thumbColor={colors.white}
              accessibilityLabel={t("settings.liveLocation")}
            />
          </View>
          {permission === "denied" ? (
            <View style={styles.locationWarn}>
              <Ionicons name="warning-outline" size={16} color={colors.danger} />
              <Text style={styles.locationWarnText}>{t("settings.locationDenied")}</Text>
            </View>
          ) : null}
        </Card>

        <Card style={{ gap: spacing.md }}>
          <Text style={styles.cardTitle}>{t("settings.language")}</Text>
          <View style={styles.langRow}>
            <Button title="English" onPress={() => void setLang("en")} variant={lang === "en" ? "primary" : "ghost"} style={{ flex: 1 }} />
            <Button title="বাংলা" onPress={() => void setLang("bn")} variant={lang === "bn" ? "primary" : "ghost"} style={{ flex: 1 }} />
          </View>
        </Card>

        <View style={styles.privacy}>
          <Ionicons name="lock-closed-outline" size={20} color={colors.primary} />
          <Text style={styles.privacyText}>{t("settings.privacy")}</Text>
        </View>

        <Text style={styles.about}>{t("settings.about")}</Text>
        <Button title={t("settings.logout")} variant="ghost" onPress={() => void logout()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  body: { padding: spacing.lg, gap: spacing.md },
  adminRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.primary },
  adminIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  settingRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.xs },
  accountHead: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingBottom: spacing.xs },
  settingLabel: { fontSize: 15, fontWeight: "600", color: colors.text },
  settingHint: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  unblockBtn: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.full, backgroundColor: colors.primarySoft },
  unblockText: { fontSize: 13, fontWeight: "800", color: colors.primary },
  langRow: { flexDirection: "row", gap: spacing.md },
  locationWarn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.dangerSoft, borderRadius: radius.md, padding: spacing.sm },
  locationWarnText: { flex: 1, fontSize: 12, color: colors.danger, lineHeight: 17 },
  privacy: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: spacing.md },
  privacyText: { flex: 1, fontSize: 13, color: colors.primaryDark, lineHeight: 19 },
  about: { textAlign: "center", fontSize: 13, color: colors.textMuted, marginVertical: spacing.sm },
});