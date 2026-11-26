# Ugo! — Supabase email OTP setup (production)

The app signs in with Supabase's built-in email OTP. It never sends email itself
and never holds an SMTP, Brevo/Resend or `service_role` key. The only values in
the app are:

```
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon public key>
```

Flow in the app: `supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })`
→ six code boxes → `supabase.auth.verifyOtp({ email, token, type: "email" })`.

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
| Token verification attempts | default (the app also burns the code after 5 wrong tries) |

Keep the minimum interval at 60 seconds: the app's Resend button is disabled for
60 seconds and Supabase rejects earlier requests with "only request this after
N seconds", which the code screen shows verbatim.

---

## 2. Email templates — both need `{{ .Token }}`

The 6-digit code only exists in the email if the template renders `{{ .Token }}`.
A template with only `{{ .ConfirmationURL }}` produces a link and the app's boxes
can never be filled.

**Authentication → Email Templates → Confirm signup**

```html
<h2>Your Ugo! code</h2>
<p>Enter this code in the app:</p>
<p style="font-size:30px;letter-spacing:8px;font-weight:700">{{ .Token }}</p>
<p>This code expires in 10 minutes. If you didn't request it, ignore this email.</p>
```

**Authentication → Email Templates → Magic Link** (this is the template used by
`signInWithOtp` for existing users)

```html
<h2>Your Ugo! sign-in code</h2>
<p style="font-size:30px;letter-spacing:8px;font-weight:700">{{ .Token }}</p>
<p>Expires in 10 minutes. Didn't request it? Ignore this email.</p>
```

Set both template subjects to something like `Ugo! code: {{ .Token }}` so the code
is visible in the notification preview.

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
| Sender name | `Ugo!` |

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
