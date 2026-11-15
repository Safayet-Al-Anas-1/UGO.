import type { VerificationStatus } from "@/lib/types";

export interface LivenessPrompt {
  id: "blink" | "turnLeft" | "turnRight";
  labelKey: string;
}

export const LIVENESS_SEQUENCE: LivenessPrompt[] = [
  { id: "blink", labelKey: "onboarding.blink" },
  { id: "turnLeft", labelKey: "onboarding.turnLeft" },
  { id: "turnRight", labelKey: "onboarding.turnRight" },
];

export interface VerifyInput {
  idCardPath: string;
  selfiePaths: string[];
}

export interface VerifyResult {
  status: VerificationStatus;
  provider: string;
  confidence?: number;
  reason?: string;
}

/** Adapter so a real eKYC (AWS Rekognition, Onfido, etc.) can be swapped in. */
export interface FaceVerificationProvider {
  readonly name: string;
  verify(input: VerifyInput): Promise<VerifyResult>;
}
