# ULAB GO! — Supabase email sign-in setup (production)

Sign-in has exactly **one** method: a 6-digit code the user types in the app.
No confirmation link and no magic link is sent, used or supported, and the app
never opens a URL to sign in. The app never sends email itself and never holds
an SMTP, Brevo/Resend or `service_role` key. The only values in the app are:

```
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon public key>
```

One code path (`lib/emailCode.ts`):

| Where | What the user does | Code path |
| --- | --- | --- |
| Email screen | types the campus address, taps "Send code" | `sendEmailCode()` → `supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })` — **no** `emailRedirectTo` |
| Code screen | types, pastes or autofills the 6 digits | `verifyEmailCode()` → `verifyOtp({ email, token, type: "email" })`, then `type: "signup"` |
| Code screen | taps "Resend code" after the 60s countdown | `sendEmailCode()` again |

`verifyEmailCode` tries `type: "email"` (an account that already exists) and then
`type: "signup"` (an address that `signInWithOtp` has just created), in that
order, so one screen works for both and the app never reveals whether an address
is registered. Both types are needed: Supabase labels the token by how the email
was produced, and the client cannot know which without leaking registration.

On success the app stores the session (`persistSession: true`,
`autoRefreshToken: true`) and `router.replace("/")`s to the front door, which
decides from the **session and the database** — not from in-memory step state —
whether to send the user to profile creation (`/(onboarding)`) or to the app
(`/(tabs)`). A reload, or a new tab, resolves the same way from the stored
session; a signed-in user never sees the email screen again.

---

## 1. Auth settings (Supabase dashboard)

**Authentication → Providers → Email**

- Enable Email provider.
- **Confirm email: ON** (otherwise no code is generated).
- Do not enable "Secure email change" for launch unless you need it.

**Authentication → Settings (Auth settings)**

| Setting | Value |
| --- | --- |
| Email OTP length | **6** |
| Email OTP expiry | **600** seconds (10 minutes) |
| Minimum interval between emails | **60** seconds |

**Authentication → Rate Limits**

| Limit | Suggested |
| --- | --- |
| Rate limit for sending emails (project) | 30 per hour (raise only after SMTP is warm) |
| Email OTP / sign-in requests per user | 5 per hour |
| Token verification attempts | default (the app also locks after 5 wrong codes) |

Keep the minimum interval at 60 seconds: the app's Resend button is disabled for
60 seconds and Supabase rejects earlier requests with "only request this after
N seconds", which the screens show verbatim.

### URL Configuration

**Authentication → URL Configuration → Site URL** — the production web origin:

```
https://ugo.yourdomain.com
```

No **Redirect URLs** entry is needed for sign-in: the emails contain only a code,
so Supabase never redirects anywhere. Leave any old `/auth/confirm` entries
removed — that route no longer exists in the app.

Expo's web dev server uses port 8081 (`npm run web`); that is the local Site URL.

---

## 2. Email templates — code only

Both templates use **only `{{ .Token }}`**. They must not contain
`{{ .ConfirmationURL }}` or any link: a link would land on a page the app no
longer has.

**Subject for both templates** — paste exactly:

```
{{ .Token }} is your ULAB GO! verification code
```

**Authentication → Email Templates → Confirm sign up** — paste this exact HTML
(used when `signInWithOtp` creates a new account):

```html
<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#101828">
  <h2 style="margin:0 0 8px;font-size:22px">Confirm your ULAB GO! account</h2>
  <p style="margin:0 0 20px;font-size:15px;line-height:22px;color:#475467">
    Type this 6-digit code in the ULAB GO! app to confirm
    <strong>{{ .Email }}</strong>.
  </p>
  <p style="margin:0 0 20px;font-size:32px;letter-spacing:10px;font-weight:700">{{ .Token }}</p>
  <p style="margin:0 0 12px;font-size:13px;line-height:20px;color:#667085">
    The code expires in 10 minutes and can be used once. If it doesn't arrive,
    open the app and tap "Resend code" after 60 seconds.
  </p>
  <p style="margin:0;font-size:13px;line-height:20px;color:#667085">
    If you didn't ask for this, ignore this email.
  </p>
</div>
```

**Authentication → Email Templates → Magic Link or OTP** — the same block, with
the heading changed to `Your ULAB GO! sign-in code` and the first paragraph to:

```html
    Type this 6-digit code in the ULAB GO! app to sign in as
    <strong>{{ .Email }}</strong>.
```

This is the template `signInWithOtp` uses for an address that already exists, so
without it returning students get no code.

A used or expired code is rejected in the app with "Code expired, request a new
one"; after 5 wrong codes the boxes lock until the email is resent.

---

## 3. Custom SMTP with Brevo

Supabase's shared SMTP is for testing only and is heavily rate-limited, so
production must send through your own SMTP.

**In Brevo**

1. **Senders, Domains & Dedicated IPs → Domains** → add your sending domain and
   publish the DKIM/SPF records Brevo shows. Wait for "verified".
2. **Senders** → add `no-reply@yourdomain.com` and verify it.
3. **SMTP & API → SMTP** → create an **SMTP key**. Note the SMTP login (your
   Brevo account email) and the key.

**In Supabase → Project Settings → Auth → SMTP Settings**

| Field | Value |
| --- | --- |
| Enable custom SMTP | ON |
| Host | `smtp-relay.brevo.com` |
| Port | `587` |
| Username | your Brevo account email |
| Password | the Brevo SMTP key |
| Sender email | `no-reply@yourdomain.com` |
| Sender name | `ULAB GO!` |

Save, then use **Send test email** on the same screen and confirm it arrives.
If it lands in spam, re-check DKIM/SPF (and DMARC) on the sending domain.

---

## 4. Where secrets must not go

- No SMTP password, Brevo/Resend API key or `SUPABASE_SERVICE_ROLE_KEY` in `.env`,
  `.env.example`, app code, `app.json`/`eas.json`, or any `EXPO_PUBLIC_*` variable.
  Everything prefixed `EXPO_PUBLIC_` is bundled into the client.
- The service role key belongs only to the `email-verification` Edge Function and
  is set with `supabase secrets set SUPABASE_SERVICE_ROLE_KEY=...` — never in the
  app project.

---

## 5. Development test mode

`lib/verificationRules.ts` accepts `test@ulab.edu.bd` / `123456` and
`lib/demoClient.ts` accepts the fixed demo code. Both are guarded by `__DEV__`,
which Metro folds to `false` in a release bundle, so they cannot be used in a
production build. The one-tap demo accounts on the login screen are rendered only
when `__DEV__ && isDemoMode`.

---

## 6. Place search, geocoding and routing (Edge Functions)

The app holds **no map, geocoding or routing key**. Two Edge Functions own them:

| Function | Secret | Provider | App caller |
| --- | --- | --- | --- |
| `geocode` | `GOOGLE_MAPS_API_KEY` | Google Places API (New); Nominatim fallback | `lib/places.ts`, `lib/geocode.ts` |
| `route` | `ORS_API_KEY` | OpenRouteService driving-car; local estimate fallback | `lib/route.ts` |

Fares are computed locally in `config/pricing.ts` from `distanceKm`, so a routing
outage never breaks pricing — the trip is simply priced from the local estimate.

### 6.1 Apply the rate-limit migration

`supabase/migrations/0010_rate_limits.sql` creates `public.rate_limits` and the
`consume_rate_limit(user, bucket, limit, window)` function. Only the service role
may call it; the tables are not readable by users.

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

Limits (change the constants at the top of each function to tune them):

| Bucket | Limit | Window |
| --- | --- | --- |
| `geocode` | 300 lookups per user | 1 hour |
| `route` | 120 routes per user | 1 hour |

A user over the limit gets HTTP 429 with `{ "status": "rate_limited", "retry_after": N }`,
which the app shows as "Too many searches. Please wait Ns and try again."

### 6.2 Keys (never in `.env`)

```bash
# Google Places API (New) — optional; without it search uses Nominatim
npx supabase secrets set GOOGLE_MAPS_API_KEY=AIza...

# OpenRouteService — optional; without it distance/time use the local estimate
npx supabase secrets set ORS_API_KEY=...

# Contact address sent in the Nominatim User-Agent (required by their policy)
npx supabase secrets set GEOCODE_CONTACT=ops@yourdomain.com
```

Create the Google key in <https://console.cloud.google.com> → enable **Places API
(New)** → Credentials → API key, then restrict it:

- *API restrictions* → only **Places API (New)**.
- *Application restrictions* → **None** (the key is used by a server, not a browser
  or an app), or **IP addresses** if your functions have stable egress.
- Set a billing quota alert; Places charges per request above the free allowance.

OpenRouteService keys come from <https://openrouteservice.org/dev/#/signup>. Keep
the default public quota in mind for launch traffic.

If a key was ever shipped in a release (`EXPO_PUBLIC_*`), rotate it in the
provider's console — removing it from the code does not invalidate the old value.

### 6.3 Deploy

```bash
npx supabase functions deploy geocode
npx supabase functions deploy route
```

Both are deployed with JWT verification **on** (no `--no-verify-jwt`): the caller
must be a signed-in user, and the function reads the user id from the token to
count the rate limit. Signed-out users get local data only.

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected by Supabase; never set
them yourself and never put them in `.env`.

### 6.4 Without a server

`npm run release:check:dev` without Supabase configured is expected to warn:
place search uses the curated Dhaka list + public Nominatim, reverse geocoding uses
the device geocoder, and distance uses the straight-line estimate. That path is for
demo/offline use; production should deploy both functions.

### 6.5 Map tiles

`lib/tiles.ts` loads keyless raster tiles: Esri ArcGIS World Street Map first, then
OSM DE, then the OSM main server — with the required attribution drawn on the map.
For production traffic beyond a small pilot, use a tile budget: Esri's public
services, MapTiler, Stadia Maps or Thunderforest all offer free tiers with an API
key (that key also belongs in a secret, framed by a proxy, not in the bundle).
The public `tile.openstreetmap.org` host is for light, non-commercial use and must
not be the primary source for a commercial app.

---

## 7. Campus domain: app **and** server

The app rejects anything that is not exactly `@ulab.edu.bd` (`lib/email.ts`), but
the server must enforce it too: anyone can call the Auth API directly.

`supabase/migrations/0011_ulab_email_only.sql` adds a `BEFORE INSERT OR UPDATE OF
email` trigger on `auth.users` that raises an error for every other domain, and
the `public.email_confirmed()` helper for RLS policies.

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

Or paste the file into **SQL Editor** in the dashboard — that runs as `postgres`,
the only role allowed to put a trigger on `auth.users`.

Use the helper in every policy that stores user data so an unconfirmed session
reads and writes nothing:

```sql
create policy "own rows" on public.rides
  for select using (public.email_confirmed() and auth.uid() = user_id);
```

Registration is never revealed: the app only calls `signInWithOtp` with
`shouldCreateUser: true`, which answers the same way for new and existing
addresses. Do not add "is this email taken" checks, and keep the SMTP sender
name generic in the inbox list.

If phone sign-in is ever enabled, drop the trigger first — it also rejects rows
with no email column.
