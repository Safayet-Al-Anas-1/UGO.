// Email verification rules shared by the app and the tests.
//
// The backend owns the whole flow: it validates the campus domain, generates a
// cryptographically secure 6-digit code, stores only a salted hash, enforces
// expiry/attempt/rate limits and invalidates the code after one successful use.
// This module is the pure rule engine; lib/emailVerification.ts wires it to
// AsyncStorage in demo mode and to the Supabase Edge Function in live mode.
// supabase/migrations/0006_email_verification.sql mirrors these rules in SQL.

import { EMAIL_RE, isUlabEmail, normalizeEmail } from "./email";
import { sha256Hex } from "./password";

export const CODE_LENGTH = 6;
export const CODE_TTL_MINUTES = 10;
export const CODE_TTL_MS = CODE_TTL_MINUTES * 60 * 1000;
export const MAX_ATTEMPTS = 5;
export const MAX_REQUESTS_PER_EMAIL_PER_HOUR = 3;
export const MAX_REQUESTS_PER_DEVICE_PER_HOUR = 6;
export const RESEND_COOLDOWN_SECONDS = 60;
export const HOUR_MS = 60 * 60 * 1000;

// Development/test mode: a fixed campus address and code so the flow can be
// exercised without a real mailbox or hitting the email rate limit.
// __DEV__ is a compile-time constant in React Native: Metro folds it to false
// in a release bundle, so this branch cannot exist in a production build.
export const TEST_EMAIL = "test@ulab.edu.bd";
export const TEST_CODE = "123456";

export function isTestModeEnabled(): boolean {
  return typeof __DEV__ !== "undefined" && __DEV__;
}

export type VerificationError =
  | "invalid_email"
  | "invalid_domain"
  | "rate_limited"
  | "incorrect"
  | "expired"
  | "too_many_attempts"
  | "no_code"
  | "network";

export type RequestCodeResult =
  | { ok: true; retryAfterSeconds: number; demoCode?: string }
  | { ok: false; error: VerificationError; retryAfterSeconds?: number };

export type ConfirmCodeResult = { ok: true } | { ok: false; error: VerificationError };

export interface StoredVerificationCode {
  email: string;
  /** Only the hash is ever persisted — never the plain code. */
  codeHash: string;
  salt: string;
  attempts: number;
  createdAt: number;
  expiresAt: number;
}

export interface VerificationEvent {
  email: string;
  deviceId: string;
  type: "request" | "failed" | "verified";
  at: number;
}

export interface VerifiedEmail {
  email: string;
  at: number;
}

export interface VerificationState {
  codes: StoredVerificationCode[];
  events: VerificationEvent[];
  verified: VerifiedEmail[];
}

export interface VerificationStore {
  load(): Promise<VerificationState>;
  save(state: VerificationState): Promise<void>;
}

export interface VerificationService {
  request(email: string, deviceId: string): Promise<RequestCodeResult>;
  confirm(email: string, code: string): Promise<ConfirmCodeResult>;
  isVerified(email: string): Promise<boolean>;
}

export function emptyVerificationState(): VerificationState {
  return { codes: [], events: [], verified: [] };
}

/** Exact-suffix campus check on a trimmed, lower-cased address. */
export function validateVerificationEmail(
  raw: string,
): { ok: true; email: string } | { ok: false; error: VerificationError } {
  const email = normalizeEmail(raw);
  if (!EMAIL_RE.test(email)) return { ok: false, error: "invalid_email" };
  if (!isUlabEmail(email)) return { ok: false, error: "invalid_domain" };
  return { ok: true, email };
}

export function hashCode(code: string, salt: string): string {
  return sha256Hex(`${salt}:${code}`);
}

function platformCrypto(): { getRandomValues?: (array: Uint8Array | Uint32Array) => Uint8Array | Uint32Array } | undefined {
  if (typeof globalThis === "undefined") return undefined;
  return (globalThis as { crypto?: { getRandomValues?: (array: Uint8Array | Uint32Array) => Uint8Array | Uint32Array } }).crypto;
}

// React Native has no guaranteed platform CSPRNG. Live codes are generated in
// Postgres with gen_random_bytes (a CSPRNG); this fallback only backs demo mode
// and mixes several entropy sources through SHA-256.
function fallbackBytes(length: number): number[] {
  const perf = typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : 0;
  let block = sha256Hex(`${Date.now()}:${perf}:${Math.random()}:${Math.random()}`);
  const bytes: number[] = [];
  while (bytes.length < length) {
    for (let i = 0; i < block.length && bytes.length < length; i += 2) {
      bytes.push(parseInt(block.slice(i, i + 2), 16));
    }
    block = sha256Hex(`${block}:${Math.random()}`);
  }
  return bytes;
}

function randomBytes(length: number): number[] {
  const crypto = platformCrypto();
  if (crypto?.getRandomValues) {
    const buffer = new Uint8Array(length);
    crypto.getRandomValues(buffer);
    return Array.from(buffer);
  }
  return fallbackBytes(length);
}

export function secureRandomHex(byteCount = 16): string {
  return randomBytes(byteCount)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Cryptographically secure 6-digit code, with rejection sampling to avoid modulo bias. */
export function generateVerificationCode(): string {
  const crypto = platformCrypto();
  if (crypto?.getRandomValues) {
    const buffer = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / 1_000_000) * 1_000_000;
    let value = limit;
    while (value >= limit) {
      crypto.getRandomValues(buffer);
      value = buffer[0];
    }
    return String(value % 1_000_000).padStart(CODE_LENGTH, "0");
  }
  const bytes = randomBytes(4);
  const value = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  return String(value % 1_000_000).padStart(CODE_LENGTH, "0");
}

/** "0:45" style countdown for the resend button. */
export function formatResendCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

export function createVerificationService(options: {
  store: VerificationStore;
  now?: () => number;
  /** Test seam; defaults to generateVerificationCode(). */
  generateCode?: () => string;
  /** Test seam; defaults to isTestModeEnabled(). */
  testMode?: boolean;
}): VerificationService {
  const now = options.now ?? (() => Date.now());
  const generate = options.generateCode ?? generateVerificationCode;
  const testMode = options.testMode ?? isTestModeEnabled();

  return {
    async request(rawEmail, deviceId) {
      const checked = validateVerificationEmail(rawEmail);
      if (!checked.ok) return { ok: false, error: checked.error };
      const email = checked.email;

      // Fixed test account: never touches storage, never waits for an email.
      if (testMode && email === TEST_EMAIL) {
        return { ok: true, retryAfterSeconds: RESEND_COOLDOWN_SECONDS, demoCode: TEST_CODE };
      }

      const state = await options.store.load();
      const at = now();
      state.events = state.events.filter((event) => at - event.at < HOUR_MS);

      const requestsForEmail = state.events
        .filter((event) => event.email === email && event.type === "request")
        .sort((a, b) => a.at - b.at);
      if (requestsForEmail.length >= MAX_REQUESTS_PER_EMAIL_PER_HOUR) {
        return { ok: false, error: "rate_limited", retryAfterSeconds: secondsUntil(requestsForEmail[0].at + HOUR_MS, at) };
      }

      const requestsForDevice = state.events
        .filter((event) => event.deviceId === deviceId && event.type === "request")
        .sort((a, b) => a.at - b.at);
      if (requestsForDevice.length >= MAX_REQUESTS_PER_DEVICE_PER_HOUR) {
        return { ok: false, error: "rate_limited", retryAfterSeconds: secondsUntil(requestsForDevice[0].at + HOUR_MS, at) };
      }

      const existing = state.codes.find((row) => row.email === email);
      if (existing && at - existing.createdAt < RESEND_COOLDOWN_SECONDS * 1000) {
        return { ok: false, error: "rate_limited", retryAfterSeconds: secondsUntil(existing.createdAt + RESEND_COOLDOWN_SECONDS * 1000, at) };
      }

      const code = generate();
      const salt = secureRandomHex(16);
      // A new code replaces every earlier code for this address.
      state.codes = state.codes.filter((row) => row.email !== email);
      state.codes.push({
        email,
        codeHash: hashCode(code, salt),
        salt,
        attempts: 0,
        createdAt: at,
        expiresAt: at + CODE_TTL_MS,
      });
      state.events.push({ email, deviceId, type: "request", at });
      await options.store.save(state);

      return { ok: true, retryAfterSeconds: RESEND_COOLDOWN_SECONDS, demoCode: code };
    },

    async confirm(rawEmail, rawCode) {
      const checked = validateVerificationEmail(rawEmail);
      if (!checked.ok) return { ok: false, error: checked.error };
      const email = checked.email;
      const code = rawCode.trim();

      if (testMode && email === TEST_EMAIL) {
        return code === TEST_CODE ? { ok: true } : { ok: false, error: "incorrect" };
      }

      const state = await options.store.load();
      const at = now();
      const record = state.codes.find((row) => row.email === email);
      if (!record) return { ok: false, error: "no_code" };
      if (record.attempts >= MAX_ATTEMPTS) {
        state.codes = state.codes.filter((row) => row.email !== email);
        await options.store.save(state);
        return { ok: false, error: "too_many_attempts" };
      }
      if (record.expiresAt <= at) {
        state.codes = state.codes.filter((row) => row.email !== email);
        await options.store.save(state);
        return { ok: false, error: "expired" };
      }

      if (!/^\d{6}$/.test(code) || hashCode(code, record.salt) !== record.codeHash) {
        record.attempts += 1;
        state.events.push({ email, deviceId: "", type: "failed", at });
        if (record.attempts >= MAX_ATTEMPTS) {
          // Five wrong tries burn the code; a new one has to be requested.
          state.codes = state.codes.filter((row) => row.email !== email);
          await options.store.save(state);
          return { ok: false, error: "too_many_attempts" };
        }
        await options.store.save(state);
        return { ok: false, error: "incorrect" };
      }

      // One successful use consumes the code for good.
      state.codes = state.codes.filter((row) => row.email !== email);
      state.events.push({ email, deviceId: "", type: "verified", at });
      if (!state.verified.some((entry) => entry.email === email)) {
        state.verified.push({ email, at });
      }
      await options.store.save(state);
      return { ok: true };
    },

    async isVerified(rawEmail) {
      const checked = validateVerificationEmail(rawEmail);
      if (!checked.ok) return false;
      const state = await options.store.load();
      return state.verified.some((entry) => entry.email === checked.email);
    },
  };
}

function secondsUntil(deadline: number, at: number): number {
  return Math.max(1, Math.ceil((deadline - at) / 1000));
}
