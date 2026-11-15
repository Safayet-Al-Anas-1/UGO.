import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, Alert } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { Button } from "@/components/Button";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { getFaceVerificationProvider } from "@/features/verification/MockFaceVerificationProvider";
import { LIVENESS_SEQUENCE } from "@/features/verification/FaceVerificationProvider";
import { useT } from "@/i18n";
import { colors, spacing, typography, radius } from "@/constants/theme";

export function StepFace() {
  const { idCardUri, selfieUris, set, next, back } = useOnboardingStore();
  const t = useT();
  const [perm, requestPerm] = useCameraPermissions();
  const [promptIdx, setPromptIdx] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const cameraRef = React.useRef<CameraView>(null);

  const prompt = LIVENESS_SEQUENCE[promptIdx];

  useEffect(() => {
    if (perm && !perm.granted && perm.canAskAgain) void requestPerm();
  }, [perm, requestPerm]);

  async function submit(paths: string[]) {
    set({ verificationStatus: "submitting" });
    const provider = getFaceVerificationProvider();
    const result = await provider.verify({ idCardPath: idCardUri ?? "", selfiePaths: paths });
    set({ verificationStatus: result.status });
    if (result.status === "rejected") {
      Alert.alert(t("common.error"), t("onboarding.rejected"));
      return;
    }
    next();
  }

  async function advance(paths: string[]) {
    set({ selfieUris: paths });
    if (promptIdx < LIVENESS_SEQUENCE.length - 1) setPromptIdx(promptIdx + 1);
    else await submit(paths);
  }

  async function captureFrame() {
    setCapturing(true);
    try {
      const photo = await cameraRef.current?.takePictureAsync({ quality: 0.5 });
      if (!photo) return;
      await advance([...selfieUris, photo.uri]);
    } finally {
      setCapturing(false);
    }
  }

  async function simulateCapture() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"] });
    if (res.canceled || !res.assets[0]) return;
    await advance([...selfieUris, res.assets[0].uri]);
  }

  return (
    <View style={styles.wrap}>
      <Text style={typography.h2}>{t("onboarding.faceTitle")}</Text>
      <Text style={typography.caption}>{t("onboarding.faceSubtitle")}</Text>

      <View style={styles.camera}>
        {perm?.granted ? (
          <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="front" />
        ) : (
          <Text style={styles.hint}>{t("onboarding.cameraUnavailable")}</Text>
        )}
        <View style={styles.oval} />
        <Text style={styles.prompt}>{prompt ? t(prompt.labelKey) : t("onboarding.capturing")}</Text>
      </View>

      <Button title={t("onboarding.takePhoto")} onPress={perm?.granted ? captureFrame : simulateCapture} loading={capturing} />
      <Button title={t("onboarding.simulateCapture")} onPress={simulateCapture} variant="ghost" />
      <View style={{ flex: 1 }} />
      <Button title={t("onboarding.back")} onPress={back} variant="ghost" />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: spacing.md },
  camera: { height: 320, borderRadius: radius.lg, overflow: "hidden", backgroundColor: "#000", alignItems: "center", justifyContent: "center" },
  oval: { width: 200, height: 280, borderRadius: 140, borderWidth: 3, borderColor: colors.primary, position: "absolute" },
  prompt: { ...typography.h3, color: colors.white, position: "absolute", bottom: spacing.lg },
  hint: { ...typography.caption, color: colors.white, padding: spacing.lg, textAlign: "center" },
});