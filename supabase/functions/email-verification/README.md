# email-verification

Generates and emails the 6-digit code used in onboarding. The code is created,
hashed (salted HMAC-SHA256) and checked inside Postgres
(`supabase/migrations/0006_email_verification.sql`), so no plaintext code ever
touches a table or the client. This function only passes the plaintext for one
request to the mail provider.

Rules enforced server-side:

- address must end exactly with `@ulab.edu.bd` (case-insensitive)
- code expires after 10 minutes and works once
- 5 wrong attempts invalidate the code
- 3 codes per email per hour, 6 per device per hour, 12 per IP per hour
- 60 second resend cooldown
- requesting a new code invalidates any earlier code

## 1. Apply the migration

```bash
supabase db push
```

## 2. Mail provider (Resend)

1. Create a Resend account and add your sending domain.
2. Add the DNS records Resend shows for that domain: `MX`/`TXT` SPF,
   `DKIM` (usually `resend._domainkey`), and optionally `DMARC`.
   Wait for Resend to show the domain as **Verified** — without SPF and DKIM,
   campus mail filters will reject or spam-folder the code.
3. Create an API key with send permission.

## 3. Secrets

```bash
supabase secrets set RESEND_API_KEY=re_xxxxxxxx
supabase secrets set VERIFICATION_EMAIL_FROM="ULAB GO! <no-reply@yourdomain.com>"
supabase secrets set APP_NAME="ULAB GO!"
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided automatically to the
function. Never put these values in `.env` or any `EXPO_PUBLIC_*` variable — the
app must not see the service-role key or the Resend key.

## 4. Deploy

```bash
supabase functions deploy email-verification --no-verify-jwt
```

`--no-verify-jwt` is required because the address is verified **before** the
user has a Supabase session. Abuse is limited by the server-side rate limits and
the campus-domain check, not by a JWT.

## Behavior

`POST { action: "request", email, device_id }` → `{ status: "sent", retry_after: 60 }`
or `{ status: "invalid_domain" | "rate_limited", retry_after? }`. If the provider
rejects the send, the pending code and its cooldown are rolled back and the reply
is `{ status: "send_failed" }`.

`POST { action: "confirm", email, code }` → `{ status: "verified" }` or
`{ status: "incorrect" | "expired" | "no_code" | "too_many_attempts" }`.

Email content:

> Subject: Your ULAB GO! verification code
>
> Your verification code is 123456. It expires in 10 minutes. If you did not
> request this, ignore this email.

## Testing locally

```bash
supabase functions serve email-verification --no-verify-jwt --env-file supabase/.env.local
```

Then call it with the app in live mode, or:

```bash
curl -i -X POST http://localhost:54321/functions/v1/email-verification \
  -H 'Content-Type: application/json' \
  -d '{"action":"request","email":"you@ulab.edu.bd","device_id":"test-device"}'
```
