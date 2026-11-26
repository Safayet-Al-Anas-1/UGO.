import React from "react";
import { View, StyleSheet } from "react-native";
import { Screen } from "@/components/Screen";
import { ProgressBar } from "@/components/ProgressBar";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { StepPhoto } from "@/features/onboarding/StepPhoto";
import { StepName } from "@/features/onboarding/StepName";
import { StepContact } from "@/features/onboarding/StepContact";
import { StepUniversityId } from "@/features/onboarding/StepUniversityId";
import { StepEmail } from "@/features/onboarding/StepEmail";
import { StepPassword } from "@/features/onboarding/StepPassword";
import { StepIdCard } from "@/features/onboarding/StepIdCard";
import { StepDone } from "@/features/onboarding/StepDone";
import { spacing } from "@/constants/theme";

// Email → code → ID card (front + back) → name, password, profile.
const STEPS = [StepEmail, StepName, StepPassword, StepPhoto, StepContact, StepUniversityId, StepIdCard, StepDone];

export default function Onboarding() {
  const step = useOnboardingStore((s) => s.step);
  const Step = STEPS[step] ?? StepPhoto;
  return (
    <Screen>
      <View style={styles.progress}><ProgressBar step={step} total={STEPS.length} /></View>
      <Step />
    </Screen>
  );
}

const styles = StyleSheet.create({ progress: { marginBottom: spacing.xl } });
