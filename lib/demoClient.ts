import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import { hashPassword, makeSalt } from "./password";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
type AuthListener = (event: string, session: Session | null) => void;

const TABLES_KEY = "ugo.demo.tables";
const SESSION_KEY = "ugo.demo.session";
const PENDING_EMAIL_KEY = "ugo.demo.pendingEmail";
// Fixed demo code. __DEV__ is folded to false by Metro in a release bundle, so a
// production build has no usable demo code even if Supabase keys are missing.
const DEV_ONLY_OTP = "123456";
export const DEMO_OTP = __DEV__ ? DEV_ONLY_OTP : "";

const listeners = new Set<AuthListener>();

async function readTables(): Promise<Tables> {
  const raw = await AsyncStorage.getItem(TABLES_KEY);
  return raw ? (JSON.parse(raw) as Tables) : {};
}

async function writeTables(tables: Tables) {
  await AsyncStorage.setItem(TABLES_KEY, JSON.stringify(tables));
}

function makeSession(email: string): Session {
  const id = `demo-${email.trim().toLowerCase()}`;
  return {
    access_token: `demo-access-${id}`,
    refresh_token: `demo-refresh-${id}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: {
      id,
      aud: "authenticated",
      role: "authenticated",
      email,
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  } as unknown as Session;
}

async function currentSession(): Promise<Session | null> {
  const raw = await AsyncStorage.getItem(SESSION_KEY);
  return raw ? (JSON.parse(raw) as Session) : null;
}

async function setSession(session: Session | null, event: string) {
  if (session) await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else await AsyncStorage.removeItem(SESSION_KEY);
  listeners.forEach((listener) => listener(event, session));
}

class DemoQuery {
  private filters: { column: string; value: unknown }[] = [];

  constructor(private table: string) {}

  select(_columns = "*") {
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ column, value });
    return this;
  }

  private async rows(): Promise<Row[]> {
    const tables = await readTables();
    const all = tables[this.table] ?? [];
    return all.filter((row) => this.filters.every((f) => row[f.column] === f.value));
  }

  async maybeSingle() {
    const rows = await this.rows();
    return { data: rows[0] ?? null, error: null };
  }

  async single() {
    const rows = await this.rows();
    return { data: rows[0] ?? null, error: rows[0] ? null : { message: "No row found" } };
  }

  async upsert(row: Row) {
    const tables = await readTables();
    const all = tables[this.table] ?? [];
    const id = row.id as string | undefined;
    const index = id ? all.findIndex((r) => r.id === id) : -1;
    if (index >= 0) all[index] = { ...all[index], ...row };
    else all.push({ ...row, id: id ?? `demo-${Date.now()}` });
    tables[this.table] = all;
    await writeTables(tables);
    return { data: row, error: null };
  }

  async insert(row: Row) {
    const tables = await readTables();
    const all = tables[this.table] ?? [];
    const inserted = { ...row, id: (row.id as string | undefined) ?? `demo-${Date.now()}-${all.length}` };
    all.push(inserted);
    tables[this.table] = all;
    await writeTables(tables);
    return { data: inserted, error: null };
  }

  /** `update(values).eq(column, value)` — the only update shape the app uses. */
  update(values: Row) {
    const table = this.table;
    return {
      async eq(column: string, value: unknown) {
        const tables = await readTables();
        const rows = tables[table] ?? [];
        for (const row of rows) {
          if (row[column] === value) Object.assign(row, values);
        }
        tables[table] = rows;
        await writeTables(tables);
        return { data: null, error: null };
      },
    };
  }
}

export function createDemoClient() {
  return {
    auth: {
      async getSession() {
        return { data: { session: await currentSession() }, error: null };
      },
      async getUser() {
        const session = await currentSession();
        if (!session) {
          return { data: { user: null }, error: { message: "Not signed in", status: 401 } };
        }
        return { data: { user: session.user }, error: null };
      },
      onAuthStateChange(callback: AuthListener) {
        listeners.add(callback);
        void currentSession().then((session) => callback("INITIAL_SESSION", session));
        return {
          data: {
            subscription: {
              unsubscribe: () => listeners.delete(callback),
            },
          },
        };
      },
      async signInWithOtp({ email }: { email: string }) {
        await AsyncStorage.setItem(PENDING_EMAIL_KEY, email.trim());
        return { data: {}, error: null };
      },
      async resend({ email }: { type?: string; email: string }) {
        await AsyncStorage.setItem(PENDING_EMAIL_KEY, email.trim());
        return { data: {}, error: null };
      },
      async verifyOtp({ email, token }: { email: string; token: string; type: string }) {
        if (!__DEV__) {
          return { data: { session: null }, error: { message: "Demo sign-in is disabled in production builds." } };
        }
        if (token !== DEV_ONLY_OTP) {
          return { data: { session: null }, error: { message: "Incorrect code" } };
        }
        const session = makeSession(email);
        const tables = await readTables();
        const profiles = tables.profiles ?? [];
        if (!profiles.some((p) => p.id === session.user.id)) {
          profiles.push({
            id: session.user.id,
            first_name: "",
            middle_name: null,
            last_name: "",
            university_id: "",
            email,
            phone: "",
            avatar_path: null,
            rating: 0,
            is_provider: false,
            created_at: new Date().toISOString(),
          });
          tables.profiles = profiles;
          await writeTables(tables);
        }
        await setSession(session, "SIGNED_IN");
        return { data: { session }, error: null };
      },
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        if (!__DEV__) {
          return {
            data: { session: null },
            error: { message: "Demo sign-in is disabled in production builds.", status: 400 },
          };
        }
        const tables = await readTables();
        const profile = (tables.profiles ?? []).find(
          (p) => String(p.email ?? "").trim().toLowerCase() === email.trim().toLowerCase(),
        );
        const credential = profile
          ? (tables.credentials ?? []).find((c) => c.user_id === profile.id)
          : undefined;
        const matches =
          !!credential && credential.hash === hashPassword(password, String(credential.salt));
        if (!profile || !matches) {
          return {
            data: { session: null },
            error: { message: "Invalid login credentials", status: 400 },
          };
        }
        const session = makeSession(String(profile.email));
        await setSession(session, "SIGNED_IN");
        return { data: { session }, error: null };
      },
      async updateUser({ password, data }: { password?: string; data?: Record<string, unknown> }) {
        if (password) {
          const session = await currentSession();
          if (session) {
            const tables = await readTables();
            const rows = (tables.credentials ??= []);
            const salt = makeSalt();
            const entry = {
              user_id: session.user.id,
              salt,
              hash: hashPassword(password, salt),
              updated_at: new Date().toISOString(),
            };
            const index = rows.findIndex((r) => r.user_id === session.user.id);
            if (index >= 0) rows[index] = entry;
            else rows.push(entry);
            await writeTables(tables);
          }
        }

        const session = await currentSession();
        if (!session) return { data: { user: null }, error: null };

        // Account metadata (onboarding_step, full_name, ...) lives on the user,
        // not on the profile row, exactly like Supabase.
        const next: Session = data
          ? {
              ...session,
              user: {
                ...session.user,
                user_metadata: { ...session.user.user_metadata, ...data },
              },
            }
          : session;

        // Keep the profile row in step for any code that still reads it.
        if (data) {
          const tables = await readTables();
          const profile = (tables.profiles ?? []).find((p) => p.id === next.user.id);
          if (profile) {
            Object.assign(profile, data);
            await writeTables(tables);
          }
        }

        await setSession(next, "USER_UPDATED");
        return { data: { user: next.user }, error: null };
      },
      async signInWithOAuth() {
        return {
          data: { provider: "google", url: null },
          error: { message: "Google sign-in needs the app server. Use your Student ID and password." },
        };
      },
      async signOut() {
        await setSession(null, "SIGNED_OUT");
        return { error: null };
      },
    },
    /**
     * The password-reset functions used before the email-code reset flow.
     * Kept in local storage so any remaining demo path still works offline.
     */
    async rpc(name: string, params?: Record<string, unknown>) {
      const tables = await readTables();
      const profiles = tables.profiles ?? [];
      const last10 = (value: unknown) => String(value ?? "").replace(/\D/g, "").slice(-10);
      const phone = last10(params?.p_phone);
      const profile = phone.length === 10 ? profiles.find((p) => last10(p.phone) === phone) : undefined;

      if (name === "reset_account_exists") return { data: !!profile, error: null };
      if (name === "reset_password") {
        if (!profile) return { data: "no_account", error: null };
        const password = String(params?.p_password ?? "");
        if (password.length < 8) return { data: "weak_password", error: null };
        const rows = (tables.credentials ??= []);
        const salt = makeSalt();
        const entry = {
          user_id: profile.id,
          salt,
          hash: hashPassword(password, salt),
          updated_at: new Date().toISOString(),
        };
        const index = rows.findIndex((r) => r.user_id === profile.id);
        if (index >= 0) rows[index] = entry;
        else rows.push(entry);
        profile.password_set_at = new Date().toISOString();
        await writeTables(tables);
        return { data: "ok", error: null };
      }
      return { data: null, error: { message: `Unknown function ${name}` } };
    },
    from(table: string) {
      return new DemoQuery(table);
    },
    storage: {
      from(_bucket: string) {
        return {
          async upload(path: string, _file: unknown, _options?: unknown) {
            return { data: { path }, error: null };
          },
          getPublicUrl(path: string) {
            return { data: { publicUrl: path } };
          },
        };
      },
    },
  };
}