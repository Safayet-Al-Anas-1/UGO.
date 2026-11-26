// App-facing email verification client.
//
// Demo mode runs the whole rule engine on the device (no mail server exists), so
// the code is shown on screen and the hash-only rules still apply. Live mode
// calls the `email-verification` Supabase Edge Function, which generates and
// emails the code itself and keeps the plaintext out of the database.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { isDemoMode, supabase } from "./supabase";
import { normalizeEmail } from "./email";
import {
  createVerificationService,
  emptyVerificationState,
  formatResendCountdown,
  secureRandomHex,
  validateVerificationEmail,
  type ConfirmCodeResult,
  type RequestCodeResult,
  type VerificationError,
  type VerificationState,
  type VerificationStore,
} from "./verificationRules";

export { formatResendCountdown };
export type { VerificationError, RequestCodeResult, ConfirmCodeResult };

const DEMO_STATE_KEY = "ugo.demo.emailVerification";
const DEVICE_KEY = "ugo.device.id";

function createDemoStore(): VerificationStore {
  return {
    async load() {
      const raw = await AsyncStorage.getItem(DEMO_STATE_KEY);
      if (!raw) return emptyVerificationState();
      try {
        const parsed = JSON.parse(raw) as Partial<VerificationState>;
        return {
          codes: parsed.codes ?? [],
          events: parsed.events ?? [],
          verified: parsed.verified ?? [],
        };
      } catch {
        return emptyVerificationState();
      }
    },
    async save(state) {
      await AsyncStorage.setItem(DEMO_STATE_KEY, JSON.stringify(state));
    },
  };
}

// The demo backend lives on one device, so serialize its read-modify-write cycles.
let demoChain: Promise<unknown> = Promise.resolve();
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const run = demoChain.then(task, task);
  demoChain = run.catch(() => undefined);
  return run;
}

const demoService = createVerificationService({ store: createDemoStore() });

/** Stable, non-identifying device id used for per-device rate limiting. */
export async function getDeviceId(): Promise<string> {
  const saved = await AsyncStorage.getItem(DEVICE_KEY);
  if (saved) return saved;
  const id = `dev-${secureRandomHex(16)}`;
  await AsyncStorage.setItem(DEVICE_KEY, id);
  return id;
}

interface ServerReply {
  status?: string;
  retry_after?: number;
}

async function callBackend(body: Record<string, unknown>): Promise<{ ok: true; reply: ServerReply } | { ok: false }> {
  try {
    const { data, error } = await supabase.functions.invoke("email-verification", { body });
    if (error) return { ok: false };
    return { ok: true, reply: (data ?? {}) as ServerReply };
  } catch {
    return { ok: false };
  }
}

function mapStatus(status: string | undefined): VerificationError {
  switch (status) {
    case "invalid_email":
      return "invalid_email";
    case "invalid_domain":
      return "invalid_domain";
    case "rate_limited":
      return "rate_limited";
    case "incorrect":
      return "incorrect";
    case "expired":
      return "expired";
    case "too_many_attempts":
      return "too_many_attempts";
    case "no_code":
      return "no_code";
    default:
      return "network";
  }
}

/**
 * Ask the backend to generate a code, store its hash and email it.
 * The plaintext code is only ever returned in demo mode for on-screen display.
 */
export async function requestVerificationCode(email: string, deviceId: string): Promise<RequestCodeResult> {
  const checked = validateVerificationEmail(email);
  if (!checked.ok) return { ok: false, error: checked.error };

  if (isDemoMode) {
    return serialized(() => demoService.request(checked.email, deviceId));
  }

  const response = await callBackend({ action: "request", email: checked.email, device_id: deviceId });
  if (!response.ok) return { ok: false, error: "network" };
  const status = response.reply.status;
  if (status === "sent") {
    return { ok: true, retryAfterSeconds: response.reply.retry_after ?? 60 };
  }
  return {
    ok: false,
    error: mapStatus(status),
    retryAfterSeconds: response.reply.retry_after,
  };
}

/** Compare the typed code with the stored hash on the backend. */
export async function confirmVerificationCode(email: string, code: string): Promise<ConfirmCodeResult> {
  const checked = validateVerificationEmail(email);
  if (!checked.ok) return { ok: false, error: checked.error };

  if (isDemoMode) {
    return serialized(() => demoService.confirm(checked.email, code));
  }

  const response = await callBackend({ action: "confirm", email: checked.email, code: code.trim() });
  if (!response.ok) return { ok: false, error: "network" };
  const status = response.reply.status;
  if (status === "verified") return { ok: true };
  return { ok: false, error: mapStatus(status) };
}

export async function isEmailVerified(email: string): Promise<boolean> {
  if (!isDemoMode) return false;
  return demoService.isVerified(normalizeEmail(email));
}

export const verification = {
  requestCode: requestVerificationCode,
  confirmCode: confirmVerificationCode,
};
