import React from "react";
import { ActivityIndicator, Text, View, StyleSheet } from "react-native";
import { Redirect } from "expo-router";
import { Screen } from "@/components/Screen";
import { Button } from "@/components/Button";
import { AppWordmark } from "@/components/AppWordmark";
import { useAuthStore } from "@/stores/authStore";
import { loadProfile } from "@/lib/profile";
import { useT } from "@/i18n";
import { colors, spacing, typography, useThemedStyles } from "@/constants/theme";

export default function Index() {
  const styles = useThemedStyles(makeStyles);
  const { session, profileError, loading, onboardingCompleted } = useAuthStore();
  const t = useT();

  if (loading || (session && onboardingCompleted === null)) {
    return (
      <Screen>
        <View style={styles.center}>
          <AppWordmark size={48} />
          <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.lg }} />
          <Text style={typography.caption}>{t("common.loading")}</Text>
        </View>
      </Screen>
    );
  }

  if (session && profileError) {
    return (
      <Screen>
        <View style={styles.center}>
          <AppWordmark size={48} />
          <Text style={[typography.h2, styles.message]}>{t("common.error")}</Text>
          <Text style={[typography.caption, styles.message]}>{profileError}</Text>
          <Button title={t("common.retry")} onPress={() => void loadProfile(session.user.id)} />
        </View>
      </Screen>
    );
  }

  if (!session) return <Redirect href="/(auth)/login" />;
  if (!onboardingCompleted) return <Redirect href="/(onboarding)" />;
  return <Redirect href="/(tabs)" />;
}

const makeStyles = () => StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm },
  message: { textAlign: "center" },
});
