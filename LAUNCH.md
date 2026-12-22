# Launching Ugo! — browser first, then Google Play

This file is the launch runbook. It assumes you have **never** built an app
before. Follow it top to bottom. Every command is typed in a terminal opened in
this folder.

> **Read this first — the honest status.**
>
> | What | Status |
> | --- | --- |
> | Runs in a browser (development) | ✅ works now |
> | Static web build for hosting | ✅ `npm run export:web` succeeds |
> | Android build configuration (package, icon, version code) | ✅ ready |
> | Expo health check (`npx expo-doctor`) | ✅ 20/20 checks pass |
> | Type safe (`npx tsc --noEmit`) | ✅ no errors |
> | Store-ready **backend** | ⚠️ **not yet** — see Part 5 |
>
> The screen design, features and offline demo all work. The one thing that is
> not a text/config change is the server: today every ride, chat message and
> post is kept **on the phone that created it**. Part 5 explains this in plain
> words and gives the two honest options.

---

## Part 1 — Run it in the browser (2 minutes)

```bash
npm install          # only needed the first time
npm run web          # opens the web version
```

If the browser does not open by itself, visit **http://localhost:8081**.

`npm run web` keeps running: press `Ctrl + C` in the terminal to stop it.

**Signing in with no database:** with an empty `.env` the app runs its
**offline demo backend**, so the login screen shows one-tap demo accounts
(Mahim, Nabila, … and the admin). Those buttons are deliberately hidden in a
release build. Any change you make is stored in the browser/phone storage.

### Make a static website (what you would upload to a host)

```bash
npm run export:web
```

That writes a folder called `dist/`. It contains `index.html` and the
JavaScript, images and fonts — plain files any web server can serve.

Host it on Netlify, Vercel, Cloudflare Pages or GitHub Pages by dragging the
`dist` folder in (or pointing the host at `npm run export:web`). Two things to
know:

1. This is a **single-page app**: the host must send `index.html` for unknown
   paths (Netlify: add `/* /index.html 200` to `_redirects`).
2. Env values such as `EXPO_PUBLIC_SUPABASE_URL` are **baked in at build time**.
   If you change `.env`, run `npm run export:web` again.

---

## Part 2 — One-time accounts you must create

None of these can be created for you; they need your identity, payment method
and approval.

| Account | Why | Cost |
| --- | --- | --- |
| **Google Play Console** | the only way to publish on Play | one-time **$25** |
| **Expo account** (expo.dev) | builds the Android file (`.aab`) in the cloud | free tier is enough to start |
| **Supabase project** | real database, login, file storage | free tier is enough to start |
| **Sending domain + SMTP** (Brevo) | the 6-digit sign-in emails | free tier is enough |

Install the two command-line tools once:

```bash
npm install -g eas-cli
eas login            # your expo.dev account
```

---

## Part 3 — Point the app at the real environment

1. Copy the template and fill it in:

   ```bash
   cp .env.example .env
   ```

2. In `.env`:

   ```
   EXPO_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=<the anon public key>
   ```

   Map, place-search and routing keys do **not** go here. They are Edge Function
   secrets, set in step 4b.

   Both Supabase values are on **Project Settings → API**. The *anon* key is
   public by design (it is protected by the database rules in `supabase/`).
   **Never** put the `service_role` key in the app.

3. **Database schema — read Part 5 before running anything.** The SQL files in
   `supabase/` are an early draft of the server and do **not** yet match the
   tables the screens use (`lib/types.ts`). Running them is a starting point for
   a developer, not a finished backend:

   - `supabase/storage.sql` — safe to run now (file buckets + permissions).
   - `supabase/migrations/*.sql` — schema drafts, numbered order.
   - `supabase/seed.sql` — optional sample data.

   Only the sign-in screens read the real database today
   (`profiles`, used by `lib/profile.ts` and onboarding).

4b. **Map services (optional but recommended).** The app calls two Edge Functions
   instead of shipping provider keys:

   ```bash
   npx supabase secrets set GOOGLE_MAPS_API_KEY="$(grep -E '^GOOGLE_MAPS_API_KEY=' .env | cut -d= -f2-)"
   npx supabase secrets set ORS_API_KEY="$(grep -E '^ORS_API_KEY=' .env | cut -d= -f2-)"
   npx supabase functions deploy geocode
   npx supabase functions deploy route
   ```

   `GOOGLE_MAPS_API_KEY` improves destination search (Places API New);
   `ORS_API_KEY` gives real road distance and time (OpenRouteService). Both are
   optional — without them search uses OpenStreetMap and distance uses the local
   estimate. The functions need `0010_rate_limits.sql`, which `supabase db push`
   applies in step 3.

4. Sign-in emails: follow `SETUP.md` (6-digit code, email templates, Brevo SMTP).

5. Restart with a cleared cache so the new values are used:

   ```bash
   npm start -- --clear
   ```

6. Check everything before a build:

   ```bash
   npm run release:check
   ```

   It prints `ok` / `warn` / `FAIL` lines. A `FAIL` stops a store build for a
   good reason (missing icon, missing version code, placeholder key…).

**Which region is the project in?** The app's `.env` in this folder is empty, so
there is no Supabase project yet and no region to report. Once you create one,
the region is the one you pick on the "Create project" screen (for Bangladesh,
**Singapore / `ap-southeast-1`** is the closest — roughly 40–60 ms away; Mumbai
and Tokyo are next). Note the URL (`xxxx.supabase.co`) does **not** contain the
region, so read it from the dashboard header or **Project Settings → General**.

---

## Part 4 — Google Play, step by step

### 4.1 Build the file Google needs

```bash
npx expo-doctor          # must say 20/20 checks passed
npm run release:check    # must show 0 problems
eas init                 # once: links this folder to an EAS project
eas build --profile production --platform android
```

`eas build` runs in Expo's cloud, so you do not need Android Studio. When it
finishes it gives you a download link ending in **`.aab`** (Android App Bundle)
— that is the file the Play Store wants. Keep it.

The signing key is created and stored by Expo the first time. **Back it up**
(`eas credentials` → Android → download keystore) — losing it means you can
never update the app under the same listing.

Every new release needs a higher `versionCode`. It lives in `app.json` and the
production profile bumps it automatically on each build.

### 4.2 Create the app in Play Console

1. **Play Console → Create app**: name `Ugo!`, language, "App", "Free".
2. Complete **Dashboard → Set up your app**:
   - **App access**: the whole app needs a ULAB email sign-in, so mark
     "All functionality is restricted" and supply a test account + the 6-digit
     code flow (or the demo credentials if you publish the demo build).
   - **Ads**: No.
   - **Content rating**: complete the questionnaire (a campus social app is
     usually rated 12+/Teen because of user-generated content).
   - **Target audience**: 18+ (university students).
   - **Data safety**: declare what you collect — email, name, phone, address,
     approximate location (rides), photos/videos (chat, posts), and that data is
     transmitted encrypted. `SECURITY-CHECKLIST.md` lists every field.
   - **Government apps**: No. **Financial features**: if you ever add real
     payments, declare it (today fares are cash-only).
3. **Store listing** assets you must upload:
   - **App icon 512×512 PNG** — export `assets/ugo-icon.png` at 512.
   - **Feature graphic 1024×500** — a simple banner with the logo and tagline.
   - **At least 2 phone screenshots** (Play accepts 2–8).
   - Short description (80 chars) and full description (4000 chars).
   - **Privacy policy URL** — required because you collect personal data. It
     must be a public web page (see 4.4).

### 4.3 Upload and test

```bash
eas submit --profile production --platform android
```

That uploads the `.aab` to the **internal testing** track (configured in
`eas.json`). Add your own Gmail as a tester, install from the Play link, and run
through: sign up → onboarding → book a ride → chat → post → moment.

When it works, promote: **Internal testing → Closed testing → Production**.
Google requires a closed test with a minimum number of testers (currently 12
testers for 14 days for new personal developer accounts) before production —
plan for it.

### 4.4 Privacy policy and store text

You need a real web page. The cheapest route: publish a one-page site (GitHub
Pages, Netlify, Notion public page) that states:

- who runs the app (ULAB student project + contact email),
- what is collected (name, ULAB email, phone, address, student ID photo, ride
  and chat content, approximate location during a ride),
- why (to run rides, chat, moderation), how long it is kept, who can see it,
- how to delete an account (the app has **Settings → Delete account**),
- that no data is sold and no third-party ads are used.

---

## Part 5 — The one thing you cannot skip: the real backend

**In plain words.** Every action in the app (accepting a ride, sending a
message, posting) is currently handled by `lib/demoBackend.ts`, which writes to
the phone's own storage. Two different phones do not share anything. The
database files in `supabase/` describe the intended server, and login/file
upload already know how to talk to Supabase, but the *action layer* still points
at the demo engine (`lib/backend.ts`).

**What that means for each option:**

| Option | What users get | What it needs |
| --- | --- | --- |
| **A. Publish as a demo / preview** | The full design and flows, with sample members and per-device data. Fine for a portfolio or pilot with a "demo" note in the listing. | Nothing more. Use `preview` profile, or `production` with the demo banner explained in the listing. |
| **B. Publish for real students** | Real accounts on one shared server: rides visible to everyone, real chat, real feed. | Wire `lib/backend.ts` to Supabase (see below). This is the only correct option for a real campus launch. |

**What wiring the backend involves** (roughly 2–4 focused sessions, best done by
a developer, guided by this repo):

1. Create every table the app uses in Supabase. `supabase/migrations/0001_init.sql`
   is an early draft and does not yet match the TypeScript types in `lib/types.ts`
   (for example `messages.text` vs `body`, and the missing `attachment_kind`,
   `ride_requests`, `moments`, `post_likes` tables).
2. Replace the body of each method in `lib/demoBackend.ts` with the equivalent
   Supabase query, keeping the same method names so no screen changes.
3. Add Row Level Security policies per table (only members of a conversation can
   read its messages, only the author can delete a post, and so on).
4. Turn on Realtime for `messages`, `ride_requests` and `notifications` so the
   `backend.subscribe(...)` callback in the screens keeps working.
5. Move the "fan-out notifications" and "first accept wins" rules into Postgres
   functions/triggers so two phones cannot both accept the same ride.
6. Then re-run `npm run release:check --production` — the warning about the demo
   backend disappears and the build is a real one.

Until step 1–6 are done, do **not** advertise a real multi-user launch.

---

## Part 5b — Hosting the web app

The web version is a folder of static files, so no server or database is needed
to *serve* it. Two config files are already in the repo:

- **`netlify.toml`** — build command, `dist` publish folder, SPA redirect,
  long-lived cache for the hashed bundles, and basic security headers.
- **`vercel.json`** — the same build and rewrite for Vercel.

### Netlify (easiest)

1. Push the repo to GitHub (see Part 6 of `README.md`).
2. netlify.com → **Add new site → Import an existing project** → pick the repo.
3. Netlify reads `netlify.toml`; leave the build settings as they are.
4. **Site settings → Environment variables** → add `EXPO_PUBLIC_SUPABASE_URL`,
   `EXPO_PUBLIC_SUPABASE_ANON_KEY` (and the Maps key if used), then **Deploy**.
5. **Domain management** → add your domain, follow the DNS instructions, and
   wait for the free HTTPS certificate.

Anything you change in `.env` locally must also be added there — the values are
baked into the JavaScript at build time.

### Vercel

Import the repo, keep the detected settings (`vercel.json` supplies the build
command and `dist`), add the same environment variables, deploy.

### Any other host

Run `npm run export:web` and upload the `dist` folder. The host must return
`index.html` for unknown paths (that is the rewrite rule above), otherwise
refreshing a chat URL shows a 404.

---

## Part 6 — Every update after launch

```bash
npm run typecheck && npm run lint && npm test   # nothing broken
npm run release:check                           # store readiness
```

Then bump `version` in `app.json` (1.0.0 → 1.1.0 for new features, → 1.0.1 for
fixes), build, submit, and promote the track again. Users update automatically
from the Play Store.

Web is simpler: `npm run export:web` and upload `dist/` again.

---

## Part 7 — If something goes wrong

| Symptom | Usually means |
| --- | --- |
| `expo-doctor` complains about versions | run `npx expo install --fix` |
| App opens on the login screen but no email arrives | SMTP/templates not configured — `SETUP.md` |
| "Backend not configured" / demo data on a fresh phone | `.env` is empty or the app was built before you filled it (values are baked at build time — rebuild) |
| Play rejects the upload: version code used | raise `android.versionCode` in `app.json`, rebuild |
| Play rejects "app access" | provide a working test account in the App access form |
| Videos upload slowly | check `[chat-video]` lines in the Metro console: they print compress, upload and first-frame times |
