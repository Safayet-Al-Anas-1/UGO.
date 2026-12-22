// Edge Function: email-verification
//
// Generates and emails a 6-digit code for an @ulab.edu.bd address. The code is
// generated and hashed by Postgres (see 0006_email_verification.sql); this
// function only forwards the plaintext to Resend for that one request, so the
// database never stores it.
//
// Deploy:
//   supabase functions deploy email-verification --no-verify-jwt
// Secrets:
//   supabase secrets set RESEND_API_KEY=... VERIFICATION_EMAIL_FROM=no-reply@yourdomain.com
//   supabase secrets set APP_NAME="ULAB GO!"
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected by Supabase.

// deno-lint-ignore-file no-explicit-any

declare const Deno: any;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const EMAIL_FROM = Deno.env.get("VERIFICATION_EMAIL_FROM") ?? "no-reply@ugo.app";
const APP_NAME = Deno.env.get("APP_NAME") ?? "ULAB GO!";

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

function clientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (!forwarded) return null;
  const first = forwarded.split(",")[0]?.trim();
  return first ? first : null;
}

async function sendCodeEmail(email: string, code: string): Promise<boolean> {
  if (!RESEND_API_KEY) {
    console.error("RESEND_API_KEY is not set");
    return false;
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
      subject: `Your ${APP_NAME} verification code`,
      text: `Your verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
    }),
  });

  if (!response.ok) {
    console.error("resend send failed", response.status, await response.text());
    return false;
  }
  return true;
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

  const action = payload?.action;
  const email = typeof payload?.email === "string" ? payload.email.trim().toLowerCase() : "";
  const deviceId = typeof payload?.device_id === "string" ? payload.device_id : null;
  const ip = clientIp(request);

  if (!email) return reply({ status: "invalid_email" }, 400);

  if (action === "request") {
    let result: any;
    try {
      result = await rpc("request_email_verification", {
        p_email: email,
        p_device: deviceId,
        p_ip: ip,
      });
    } catch {
      return reply({ status: "server_error" }, 500);
    }

    if (result?.status !== "sent") {
      return reply({ status: result?.status ?? "server_error", retry_after: result?.retry_after });
    }

    const sent = await sendCodeEmail(email, String(result.code));
    if (!sent) {
      // Do not leave a pending code (or its cooldown) for an email that never
      // arrived.
      try {
        await rpc("rollback_email_verification", { p_email: email });
      } catch {
        // The user can still ask again after the cooldown.
      }
      return reply({ status: "send_failed" }, 502);
    }

    return reply({ status: "sent", retry_after: result.retry_after ?? 60 });
  }

  if (action === "confirm") {
    const code = typeof payload?.code === "string" ? payload.code.trim() : "";
    try {
      const result = await rpc("confirm_email_verification", {
        p_email: email,
        p_code: code,
        p_device: deviceId,
        p_ip: ip,
      });
      return reply({ status: result?.status ?? "server_error" });
    } catch {
      return reply({ status: "server_error" }, 500);
    }
  }

  return reply({ status: "invalid_request" }, 400);
});
