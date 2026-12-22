/**
 * Student ID + password sign-in.
 *
 * The Student ID is the name the student types; the password is the Supabase
 * Auth password chosen at sign-up (bcrypt hash kept by Supabase). In live mode
 * the app calls the `login` Edge Function, which looks the Student ID up on the
 * server and returns only the session tokens — no email reaches the app.
 *
 * Demo mode (no Supabase keys, __DEV__ only) still checks the local demo store.
 *
 * A short device-side lock backs up the server limit: 5 wrong tries, then wait.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { edgeLogin } from "./authEdge";
import { isDemoMode, supabase } from "./supabase";

export const MAX_LOGIN_ATTEMPTS = 5;
export const LOGIN_LOCK_SECONDS = 60;

const ATTEMPTS_KEY = "ugo.auth.loginAttempts";

type Attempts = { key: string; count: number; until: number };

export type StudentLoginResult =
  | { ok: true }
  | {
      ok: false;
      reason: "invalid" | "inactive" | "rate_limited" | "network" | "unknown";
      detail?: string;
      /** Seconds left before another try is allowed, when rate limited. */
      retryAfter?: number;
    };

async function readAttempts(): Promise<Attempts | null> {
  try {
    const raw = await AsyncStorage.getItem(ATTEMPTS_KEY);
    return raw ? (JSON.parse(raw) as Attempts) : null;
  } catch {
    return null;
  }
}

async function writeAttempts(value: Attempts | null): Promise<void> {
  try {
    if (value) await AsyncStorage.setItem(ATTEMPTS_KEY, JSON.stringify(value));
    else await AsyncStorage.removeItem(ATTEMPTS_KEY);
  } catch {
    // Best effort: a storage failure must never block a login.
  }
}

/** Seconds left on the lock for this Student ID, 0 when it is free. */
export async function loginLockSeconds(studentId: string): Promise<number> {
  const saved = await readAttempts();
  if (!saved || saved.key !== normalizeStudentId(studentId)) return 0;
  const left = Math.ceil((saved.until - Date.now()) / 1000);
  return left > 0 ? left : 0;
}

async function recordFailure(studentId: string): Promise<number> {
  const key = normalizeStudentId(studentId);
  const saved = await readAttempts();
  const count = (saved && saved.key === key ? saved.count : 0) + 1;
  if (count >= MAX_LOGIN_ATTEMPTS) {
    await writeAttempts({ key, count: 0, until: Date.now() + LOGIN_LOCK_SECONDS * 1000 });
    return LOGIN_LOCK_SECONDS;
  }
  await writeAttempts({ key, count, until: 0 });
  return 0;
}

export function normalizeStudentId(raw: string): string {
  return raw.trim().toLowerCase();
}

/** The local demo store only; live accounts are looked up on the server. */
async function demoSignIn(studentId: string, password: string): Promise<StudentLoginResult> {
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("university_id", studentId)
    .maybeSingle();
  const row = data as { id?: string; email?: string } | null;
  if (!row?.email) return { ok: false, reason: "invalid" };

  const { error } = await supabase.auth.signInWithPassword({
    email: row.email,
    password,
  });
  if (!error) return { ok: true };
  if (error.message === "Invalid login credentials") return { ok: false, reason: "invalid" };
  return { ok: false, reason: "unknown", detail: error.message };
}

/** Tries a Student ID + password login. Never throws for a normal failure. */
export async function signInWithStudentId(
  studentId: string,
  password: string,
): Promise<StudentLoginResult> {
  const id = studentId.trim();
  if (!id || !password) return { ok: false, reason: "invalid" };

  const locked = await loginLockSeconds(id);
  if (locked > 0) return { ok: false, reason: "rate_limited", retryAfter: locked };

  if (isDemoMode) {
    const result = await demoSignIn(id, password);
    if (result.ok) {
      await writeAttempts(null);
      return result;
    }
    if (result.reason === "invalid") {
      const wait = await recordFailure(id);
      if (wait > 0) return { ok: false, reason: "rate_limited", retryAfter: wait };
    }
    return result;
  }

  const result = await edgeLogin(id, password);

  if (result.status === "ok") {
    const { error } = await supabase.auth.setSession({
      access_token: result.access_token,
      refresh_token: result.refresh_token,
    });
    if (error) return { ok: false, reason: "unknown", detail: error.message };
    await writeAttempts(null);
    return { ok: true };
  }

  if (result.status === "inactive") return { ok: false, reason: "inactive" };
  if (result.status === "rate_limited") {
    // Mirror the server wait locally so the form blocks without a round trip.
    await writeAttempts({
      key: normalizeStudentId(id),
      count: 0,
      until: Date.now() + result.retry_after * 1000,
    });
    return { ok: false, reason: "rate_limited", retryAfter: result.retry_after };
  }
  if (result.status === "invalid") {
    const wait = await recordFailure(id);
    if (wait > 0) return { ok: false, reason: "rate_limited", retryAfter: wait };
    return { ok: false, reason: "invalid" };
  }
  return { ok: false, reason: "network" };
}
