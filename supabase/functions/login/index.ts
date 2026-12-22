// Edge Function: login
//
// Signs a student in with their Student ID and password. The app never sees an
// email and never signs in with auth.signInWithPassword() by itself: this
// function looks the Student ID up in Postgres, exchanges email + password for
// a session at GoTrue, and returns only the two session tokens.
//
// The SERVICE_ROLE_KEY exists only in the function's secrets (Supabase injects
// it). It is never in the app, the web build or Vercel.
//
// Deploy (signed-out callers, so JWT verification must be off):
//   supabase functions deploy login --no-verify-jwt
//
// Secrets: none to set. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected.
//
// Responses:
//   { status: "ok", access_token, refresh_token }
//   { status: "invalid" }                       wrong Student ID or password
//   { status: "inactive" }                      password correct, email not confirmed
//   { status: "rate_limited", retry_after: N }
//   { status: "invalid_request" }

// deno-lint-ignore-file no-explicit-any

declare const Deno: any;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

/** Failed tries per Student ID and per IP before a short wait. */
const MAX_ATTEMPTS = 5;
const ATTEMPT_WINDOW_SECONDS = 300;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const JSON_HEADERS = { ...CORS_HEADERS, "Content-Type": "application/json" };

function reply(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

async function rpc(name: string, args: Record<string, unknown>): Promise<any> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    },
    body: JSON.stringify(args),
  });
  if (!response.ok) {
    console.error(`rpc ${name} failed`, response.status, await response.text());
    throw new Error(`rpc ${name} failed`);
  }
  return await response.json();
}

/** One-way hash, so the rate-limit table holds no Student ID or IP address. */
async function digest(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("cf-connecting-ip") ?? "unknown";
}

/** Peek (count = false) or record (count = true) one try for one bucket. */
async function limit(bucket: string, count: boolean): Promise<{ allowed: boolean; retry: number }> {
  const data = await rpc("consume_auth_limit", {
    p_bucket: bucket,
    p_limit: MAX_ATTEMPTS,
    p_window_seconds: ATTEMPT_WINDOW_SECONDS,
    p_increment: count,
  });
  const row = Array.isArray(data) ? data[0] : data;
  return { allowed: row?.allowed !== false, retry: Number(row?.retry_after ?? 0) };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (request.method !== "POST") {
    return reply({ status: "method_not_allowed" }, 405);
  }

  let payload: any;
  try {
    payload = await request.json();
  } catch {
    return reply({ status: "invalid_request" }, 400);
  }

  const studentId = typeof payload?.student_id === "string" ? payload.student_id.trim() : "";
  const password = typeof payload?.password === "string" ? payload.password : "";

  if (!studentId || !password || studentId.length > 64 || password.length > 200) {
    return reply({ status: "invalid_request" }, 400);
  }

  const idBucket = `login:id:${await digest(studentId.toLowerCase())}`;
  const ipBucket = `login:ip:${await digest(clientIp(request))}`;

  try {
    const [byId, byIp] = await Promise.all([limit(idBucket, false), limit(ipBucket, false)]);
    if (!byId.allowed || !byIp.allowed) {
      return reply(
        { status: "rate_limited", retry_after: Math.max(byId.retry, byIp.retry, 1) },
        429,
      );
    }

    // One generic failure for an unknown Student ID and a wrong password, so the
    // form cannot be used to learn which Student IDs have accounts.
    const rows = await rpc("auth_account_for_student_id", { p_student_id: studentId });
    const account = Array.isArray(rows) ? rows[0] : rows;

    if (!account?.email) {
      await limit(idBucket, true);
      await limit(ipBucket, true);
      return reply({ status: "invalid" }, 401);
    }

    const tokenResponse = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SERVICE_ROLE_KEY,
      },
      body: JSON.stringify({ email: account.email, password }),
    });
    const token = await tokenResponse.json().catch(() => null);

    if (!tokenResponse.ok) {
      const code = String(token?.error_code ?? token?.code ?? "");
      const message = String(token?.error_description ?? token?.msg ?? token?.message ?? "");
      // "Account not active yet" is only safe once the password was correct.
      if (code === "email_not_confirmed" || /not confirmed/i.test(message)) {
        return reply({ status: "inactive" }, 403);
      }
      console.warn("login failed", tokenResponse.status, code);
      await limit(idBucket, true);
      await limit(ipBucket, true);
      return reply({ status: "invalid" }, 401);
    }

    await rpc("clear_auth_limit", { p_bucket: idBucket });
    return reply({
      status: "ok",
      access_token: token?.access_token,
      refresh_token: token?.refresh_token,
    });
  } catch (e) {
    console.error("login error", e instanceof Error ? e.message : String(e));
    return reply({ status: "server_error" }, 500);
  }
});
