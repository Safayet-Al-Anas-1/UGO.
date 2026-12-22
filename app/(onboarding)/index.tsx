import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Screen } from "@/components/Screen";
import { AppWordmark } from "@/components/AppWordmark";
import { Button } from "@/components/Button";
import { ProgressBar } from "@/components/ProgressBar";
import {
  AVATAR_URL_KEY,
  FULL_NAME_KEY,
  ID_BACK_KEY,
  ID_FRONT_KEY,
  ONBOARDING_STEPS,
  PHONE_KEY,
  loadOnboardingSession,
  metadataString,
} from "@/lib/onboarding";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useT } from "@/i18n";
import { colors, spacing, typography, useThemedStyles } from "@/constants/theme";
import { EmailStep } from "@/features/onboarding/EmailStep";
import { CodeStep } from "@/features/onboarding/CodeStep";
import { DetailsStep } from "@/features/onboarding/DetailsStep";
import { StudentIdStep } from "@/features/onboarding/StudentIdStep";
import { ConfirmedStep } from "@/features/onboarding/ConfirmedStep";
import { ProfilePhotoStep } from "@/features/onboarding/ProfilePhotoStep";

/**
 * The six-screen onboarding conductor.
 *
 *   0 email -> 1 code -> 2 details -> 3 student ID -> 4 confirmed -> 5 picture
 *
 * No screen owns navigation: each one writes its result to the draft store (and
 * the account metadata) and the conductor re-renders the next screen. A refresh
 * rebuilds the draft from AsyncStorage and the user row, so the flow resumes on
 * the screen it stopped at. Finished accounts never reach this route.
 */
export default function OnboardingScreen() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const step = useOnboardingStore((s) => s.step);

  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const booted = useRef(false);

  const boot = useCallback(async () => {
    setStatus("loading");
    setMessage("");
    try {
      await useOnboardingStore.getState().hydrate();
      const draft = useOnboardingStore.getState();
      const session = await loadOnboardingSession();

      if (session) {
        if (session.completed) {
          // A finished student opening an onboarding URL goes straight home.
          await useOnboardingStore.getState().reset();
          router.replace("/(tabs)");
          return;
        }

        const { user, profile } = session;
        const profileName = [profile?.first_name, profile?.middle_name, profile?.last_name]
          .filter(Boolean)
          .join(" ")
          .trim();
        // Steps 0 and 1 are done once a session exists, so resume from details.
        const target = Math.min(5, Math.max(2, session.step, draft.step));

        useOnboardingStore.getState().set({
          step: target,
          email: user.email ?? draft.email,
          fullName: metadataString(user, FULL_NAME_KEY) || draft.fullName || profileName,
          phone: metadataString(user, PHONE_KEY) || draft.phone || profile?.phone || "",
          idFrontPath: metadataString(user, ID_FRONT_KEY) || draft.idFrontPath,
          idBackPath: metadataString(user, ID_BACK_KEY) || draft.idBackPath,
          savedAvatarUrl: metadataString(user, AVATAR_URL_KEY) || null,
          otpSentAt: 0,
          idFrontUri: null,
          idBackUri: null,
        });
      } else {
        // Without a session only the email and code screens are reachable.
        // A draft from a later step is stale (its account is signed out).
        if (draft.step > 1) {
          await useOnboardingStore.getState().reset();
        } else {
          const resume = draft.step === 1 && draft.email.trim() ? 1 : 0;
          useOnboardingStore.getState().set({ step: resume, idFrontUri: null, idBackUri: null });
        }
      }

      setStatus("ready");
    } catch (e) {
      setMessage(e instanceof Error && e.message ? e.message : t("common.error"));
      setStatus("error");
    }
  }, [router, t]);

  useEffect(() => {
    // Guards against the double effect React runs in development.
    if (booted.current) return;
    booted.current = true;
    void boot();
  }, [boot]);

  if (status === "loading") {
    return (
      <Screen>
        <View style={styles.center}>
          <AppWordmark size={44} />
          <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.lg }} />
          <Text style={typography.caption}>{t("common.loading")}</Text>
        </View>
      </Screen>
    );
  }

  if (status === "error") {
    return (
      <Screen>
        <View style={styles.center}>
          <AppWordmark size={44} />
          <Text style={[typography.h2, styles.centerText]}>{t("common.error")}</Text>
          {message ? <Text style={[typography.caption, styles.centerText]}>{message}</Text> : null}
          <Button title={t("common.retry")} onPress={() => void boot()} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <AppWordmark size={20} />
          <Text style={styles.progressText}>
            {t("join.stepOf", { current: step + 1, total: ONBOARDING_STEPS })}
          </Text>
        </View>
        <ProgressBar step={step} total={ONBOARDING_STEPS} />
      </View>

      <View style={styles.body}>
        {step === 0 ? <EmailStep /> : null}
        {step === 1 ? <CodeStep /> : null}
        {step === 2 ? <DetailsStep /> : null}
        {step === 3 ? <StudentIdStep /> : null}
        {step === 4 ? <ConfirmedStep /> : null}
        {step >= 5 ? <ProfilePhotoStep /> : null}
      </View>
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm },
    centerText: { textAlign: "center" },
    header: { gap: spacing.sm, paddingBottom: spacing.lg },
    headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    progressText: { fontSize: 13, fontWeight: "800", color: colors.textMuted },
    body: { flex: 1 },
  });
