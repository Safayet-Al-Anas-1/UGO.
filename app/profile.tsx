import React from "react";
import { View, Text, StyleSheet, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Card, IconButton } from "@/components/ui";
import { colors, radius, spacing } from "@/constants/theme";
import { useT } from "@/i18n";
import { useLocaleStore } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { formatPhone } from "@/lib/phone";
import { displayName } from "@/lib/types";
import { useAuthStore } from "@/stores/authStore";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useDataStore } from "@/stores/dataStore";

export default function Profile() {
  const t = useT();
  const router = useRouter();
  const profile = useAuthStore((s) => s.profile);
  const requests = useDataStore((s) => s.requests);
  const reset = useOnboardingStore((s) => s.reset);
  const { lang, setLang } = useLocaleStore();
  const rides = requests.filter((r) => (r.requester_id === profile?.id || r.acceptor_id === profile?.id) && r.status === "completed").length;

  async function logout() {
    reset();
    await supabase.auth.signOut();
    router.replace("/(auth)/login");
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
        <Text style={styles.title}>{t("profile.title")}</Text>
        <IconButton name="settings-outline" onPress={() => router.push("/settings")} label={t("settings.title")} />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <Card style={styles.profileCard}>
          <Avatar profile={profile} size={88} />
          <Text style={styles.name}>{displayName(profile)}</Text>
          <Text style={styles.email}>{profile?.email}</Text>
          {profile?.phone ? <Text style={styles.contact}><Ionicons name="call-outline" size={13} color={colors.textMuted} /> {formatPhone(profile.phone)}</Text> : null}
          {profile?.address ? <Text style={styles.contact}><Ionicons name="location-outline" size={13} color={colors.textMuted} /> {profile.address}</Text> : null}
          <View style={styles.stats}>
            <View style={styles.stat}><Ionicons name="star" size={18} color={colors.accent} /><Text style={styles.statValue}>{(profile?.rating ?? 0).toFixed(1)}</Text><Text style={styles.statLabel}>{t("profile.rating")}</Text></View>
            <View style={styles.statDivider} />
            <View style={styles.stat}><Ionicons name="car-sport" size={18} color={colors.primary} /><Text style={styles.statValue}>{rides}</Text><Text style={styles.statLabel}>{t("profile.rides")}</Text></View>
            <View style={styles.statDivider} />
            <View style={styles.stat}><Ionicons name="calendar-outline" size={18} color={colors.secondary} /><Text style={styles.statValue}>{profile ? new Date(profile.created_at).getFullYear() : "—"}</Text><Text style={styles.statLabel}>{t("profile.member")}</Text></View>
          </View>
        </Card>

        <Card style={{ gap: spacing.md }}>
          <Text style={styles.cardTitle}>{t("profile.language")}</Text>
          <View style={styles.langRow}>
            <Button title="English" onPress={() => void setLang("en")} variant={lang === "en" ? "primary" : "ghost"} style={{ flex: 1 }} />
            <Button title="বাংলা" onPress={() => void setLang("bn")} variant={lang === "bn" ? "primary" : "ghost"} style={{ flex: 1 }} />
          </View>
        </Card>

        <Pressable style={styles.settingsRow} onPress={() => router.push("/settings")} accessibilityRole="button">
          <Ionicons name="settings-outline" size={22} color={colors.primary} />
          <Text style={styles.settingsText}>{t("settings.title")}</Text>
          <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
        </Pressable>

        <Button title={t("profile.logout")} variant="ghost" onPress={() => void logout()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  body: { padding: spacing.lg, gap: spacing.md },
  profileCard: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xl },
  name: { fontSize: 22, fontWeight: "800", color: colors.text, marginTop: spacing.sm },
  email: { fontSize: 14, color: colors.textMuted },
  contact: { fontSize: 13, color: colors.textMuted },
  stats: { flexDirection: "row", alignItems: "center", marginTop: spacing.lg, width: "100%" },
  stat: { flex: 1, alignItems: "center", gap: 3 },
  statValue: { fontSize: 18, fontWeight: "800", color: colors.text },
  statLabel: { fontSize: 12, color: colors.textMuted },
  statDivider: { width: 1, height: 36, backgroundColor: colors.border },
  cardTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  langRow: { flexDirection: "row", gap: spacing.md },
  settingsRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.border },
  settingsText: { flex: 1, fontSize: 16, fontWeight: "700", color: colors.text },
});