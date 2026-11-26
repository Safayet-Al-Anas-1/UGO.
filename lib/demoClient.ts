import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";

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
}

export function createDemoClient() {
  return {
    auth: {
      async getSession() {
        return { data: { session: await currentSession() }, error: null };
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
            address: "",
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
      async signOut() {
        await setSession(null, "SIGNED_OUT");
        return { error: null };
      },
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
        };
      },
    },
  };
}