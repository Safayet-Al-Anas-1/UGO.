import type { FaceVerificationProvider, VerifyInput, VerifyResult } from "./FaceVerificationProvider";

/**
 * Mock provider: simulates processing and defers to manual admin review.
 * Always returns `pending`. Swap via `getFaceVerificationProvider()`.
 */
export class MockFaceVerificationProvider implements FaceVerificationProvider {
  readonly name = "mock";

  async verify(input: VerifyInput): Promise<VerifyResult> {
    await new Promise((r) => setTimeout(r, 1200));
    if (!input.idCardPath || input.selfiePaths.length === 0) {
      return { status: "rejected", provider: this.name, reason: "missing_inputs" };
    }
    return { status: "pending", provider: this.name, confidence: 0 };
  }
}

export function getFaceVerificationProvider(): FaceVerificationProvider {
  return new MockFaceVerificationProvider();
}
