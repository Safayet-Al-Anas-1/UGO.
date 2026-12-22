// Edge Function: reset-password
//
// Step 4 of "Forgot password?": the student has typed the @ulab.edu.bd email,
// the 6-digit code that Supabase emailed, and their phone number, and now picks
// a new password. The app cannot write a password; only this function can, with
// the admin API.
//
// Checks, in order:
//   1. the caller has a session (JWT) from the email code
//   2. that session was issued in the last 10 minutes
//   3. the phone matches the profile on the account
//   4. the password is at least 8 characters
//   5. rate limit: 3 tries per hour per email, per phone and per IP
//
// Then it sets the password with auth.admin.updateUserById, ends every other
// session of the account (public.revoke_user_sessions, migration 0016) and
// emails the owner a notice.
//
// Deploy:
//   supabase functions deploy reset-password
//
// Secrets (optional, for the notice email):
//   supabase secrets set RESEND_API_KEY=... VERIFICATION_EMAIL_FROM=no-reply@yourdomain.com
//
// Responses:
//   { status: "ok" }
//   { status: "invalid" }                       wrong or stale details (generic)
//   { status: "weak_password" }
//   { status: "rate_limited", retry_after: N }
//   { status: "invalid_request" }
//   { status: "unauthorized" }

// deno-lint-ignore-file no-explicit-any

declare const Deno: any;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const EMAIL_FROM = Deno.env.get("VERIFICATION_EMAIL_FROM") ?? "";
const APP_NAME = Deno.env.get("APP_NAME") ?? "ULAB GO!";

/** The code session must be this fresh. */
const SESSION_MAX_AGE_SECONDS = 600;
/** Reset tries per hour, for each of email, phone and IP. */
const MAX_RESET_ATTEMPTS = 3;
const RESET_WINDOW_SECONDS = 3600;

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

/** Digits only, last 10: +8801711002201 and 01711002201 are the same number. */
function last10(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "").slice(-10);
}

/** Reads `iat` from a JWT without checking the signature again (GoTrue did). */
function issuedAt(token: string): number | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const padded = part.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(padded));
    return typeof json?.iat === "number" ? json.iat : null;
  } catch {
    return null;
  }
}

async function limit(bucket: string, count: boolean): Promise<{ allowed: boolean; retry: number }> {
  const data = await rpc("consume_auth_limit", {
    p_bucket: bucket,
    p_limit: MAX_RESET_ATTEMPTS,
    p_window_seconds: RESET_WINDOW_SECONDS,
    p_increment: count,
  });
  const row = Array.isArray(data) ? data[0] : data;
  return { allowed: row?.allowed !== false, retry: Number(row?.retry_after ?? 0) };
}

async function sendNotice(email: string): Promise<void> {
  if (!RESEND_API_KEY || !EMAIL_FROM) {
    console.warn("reset notice skipped: RESEND_API_KEY or VERIFICATION_EMAIL_FROM is not set");
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [email],
      subject: `Your ${APP_NAME} password was changed`,
      text:
        `The password for your ${APP_NAME} account was changed just now.\n\n` +
        "If you did this, you can log in with your Student ID and the new password.\n" +
        "If you did not, reply to this email at once and change your password again.",
    }),
  });
  if (!response.ok) {
    console.error("reset notice failed", response.status, await response.text());
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (request.method !== "POST") {
    return reply({ status: "method_not_allowed" }, 405);
  }

  const authHeader = request.headers.get("Authorization") ?? "";
  const token = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  if (!token) return reply({ status: "unauthorized" }, 401);

  let payload: any;
  try {
    payload = await request.json();
  } catch {
    return reply({ status: "invalid_request" }, 400);
  }

  const phone = typeof payload?.phone === "string" ? payload.phone.trim() : "";
  const password = typeof payload?.password === "string" ? payload.password : "";
  if (!last10(phone) || last10(phone).length !== 10 || !password) {
    return reply({ status: "invalid_request" }, 400);
  }

  const ipBucket = `reset:ip:${await digest(clientIp(request))}`;
  const phoneBucket = `reset:phone:${await digest(last10(phone))}`;

  try {
    // Who is asking? The email code session from step 2.
    const userResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` },
    });
    if (!userResponse.ok) return reply({ status: "unauthorized" }, 401);
    const user = await userResponse.json();
    const userId = typeof user?.id === "string" ? user.id : "";
    const email = String(user?.email ?? "").trim().toLowerCase();
    if (!userId || !email) return reply({ status: "unauthorized" }, 401);

    const emailBucket = `reset:email:${await digest(email)}`;

    const [byEmail, byPhone, byIp] = await Promise.all([
      limit(emailBucket, false),
      limit(phoneBucket, false),
      limit(ipBucket, false),
    ]);
    if (!byEmail.allowed || !byPhone.allowed || !byIp.allowed) {
      return reply(
        {
          status: "rate_limited",
          retry_after: Math.max(byEmail.retry, byPhone.retry, byIp.retry, 1),
        },
        429,
      );
    }

    // The code must be recent. A 10-minute-old session proves the code was just
    // typed; an older one means the screen sat open and must be redone.
    const iat = issuedAt(token);
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (iat === null || nowSeconds - iat > SESSION_MAX_AGE_SECONDS) {
      await Promise.all([limit(emailBucket, true), limit(phoneBucket, true), limit(ipBucket, true)]);
      return reply({ status: "invalid" }, 403);
    }

    const rows = await rpc("auth_contact_for_user", { p_user: userId });
    const contact = Array.isArray(rows) ? rows[0] : rows;
    if (!contact || last10(contact.phone).length !== 10 || last10(contact.phone) !== last10(phone)) {
      await Promise.all([limit(emailBucket, true), limit(phoneBucket, true), limit(ipBucket, true)]);
      return reply({ status: "invalid" }, 403);
    }

    if (password.length < 8) return reply({ status: "weak_password" }, 400);

    const updateResponse = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        apikey: SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      },
      body: JSON.stringify({ password }),
    });
    if (!updateResponse.ok) {
      console.error("password update failed", updateResponse.status, await updateResponse.text());
      return reply({ status: "server_error" }, 500);
    }

    await rpc("revoke_user_sessions", { p_user: userId });
    await sendNotice(email);

    return reply({ status: "ok" });
  } catch (e) {
    console.error("reset error", e instanceof Error ? e.message : String(e));
    return reply({ status: "server_error" }, 500);
  }
});
