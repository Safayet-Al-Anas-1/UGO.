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
import { StepIdCard } from "@/features/onboarding/StepIdCard";
import { StepFace } from "@/features/onboarding/StepFace";
import { StepDone } from "@/features/onboarding/StepDone";
import { spacing } from "@/constants/theme";

const STEPS = [StepPhoto, StepName, StepContact, StepUniversityId, StepEmail, StepIdCard, StepFace, StepDone];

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
