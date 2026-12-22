# Ugo!

**by the students, for the students**

A campus community app for ULAB, Dhaka — ride sharing, parcel delivery, real-time
chat, community posts, and disappearing Moments, all in one place. Built with
Expo / React Native and runs on web, iOS, and Android from a single codebase.

The wordmark is `u` (yellow) · `go` (sky blue) · `!` (yellow).

---

## Features

- **Four tabs** — Home, Ride Share, Chat, Community. The active tab is highlighted;
  Chat and Community carry live unread badges.
- **Moments** — a horizontal story strip shared by Home and Community (same component,
  same data). Unseen-first ordering, gradient/grey rings, and a full-screen viewer with
  segmented progress, tap/hold/swipe gestures, auto-advance (5s photo / up to 15s video),
  replies & reactions, per-viewer seen state, and a viewer list for the owner.
  The viewer is edge-to-edge: photos open at their **true size** over a blurred copy
  of themselves, never auto-zoomed or cropped. Viewers can pinch to enlarge (up to
  4×) and drag to reposition, and a reset control (scan icon) restores true size.
  Posts are view-only by design (no download/save). The owner can edit the text,
  caption, and text colour, or delete a story after posting. Create from
  camera/gallery (photo, short video, or text + background) with a caption and a
  custom text colour; choose a lifetime from **1 to 24 hours** (1h, 6h, 12h, 24h
  chips or a stepper).
- **Ride Share** — a full-screen Dhaka map (pan/zoom, locate-me, live member markers,
  route polyline). Book a **Bike**, **Car**, or **Parcel** with pickup (current location,
  editable by search or drag-pin) and a Dhaka-only destination autocomplete. Car riders
  choose 1–4 seats (**Full car** = 4 seats). Live distance / ETA / fare quote in BDT
  (৳) with a platform-charge notice. Parcels add receiver name & phone, optional
  office/room (for professor or office deliveries), size, weight, note, and an
  optional photo.
- **Fares that never round up** — bike ৳19/km, car ৳20/km per seat (full car =
  4 × ৳20/km), parcels ৳14/km, all rounded **down** to the nearest ৳5 (76.5 → 75,
  90.5 → 90, 81.5 → 80).
- **Location on demand** — the app never asks for location at launch. The permission
  prompt appears only when the rider opens the booking sheet (or taps "Turn on
  location" during a live trip). While a trip is active the app follows the device
  and streams both parties' positions to the admin as ride history.
- **End ride & ratings** — from acceptance through arrival both parties see an **End**
  button. Tapping it opens a "What's wrong?" note (optional) and confirms with a
  "report sent" tick; ending at the destination (driver, after pickup) is a normal
  completion, while ending mid-ride is flagged early with the reason. Either way both
  phones get a "How was the ride? Tap to rate" prompt and each side can leave 1–5
  stars plus optional feedback, once per ride. The recipient's profile rating becomes
  the running average.
- **Ugo platform charge** — ৳2 on rides under ৳50, ৳4 on ৳50–99, ৳5 from ৳100,
  billed to the passenger when the ride completes (parcels exempt). Unpaid charges
  accrue; after 10 unpaid rides the booking sheet warns the passenger, and the admin
  can mark charges paid or block the account until they are settled.
- **Admin console** — the demo admin account (Settings → Admin console) sees every
  member's completed rides (taken/given), earnings and unpaid Ugo charges, can message
  any member in-app, mark charges paid, and temporarily block or unblock an account.
  It also shows **live rides** with both parties' current positions on the map and an
  expandable saved location history, plus a **ratings & feedback feed** (who rated whom,
  stars and comments) so the admin can verify and act. Feedback is private to the
  person who wrote it and the admin — the other party only sees the star score.
  Blocked accounts cannot book or
  accept rides until unblocked.
- **Request lifecycle** — `open → taken → on the way → picked up → completed`
  (plus `cancelled` / `expired`). Open requests auto-expire after 10 minutes.
  The requester sees a "Searching…" pulse; once accepted they get the acceptor's card
  (photo, name, rating, vehicle), live location, ETA, and Call / Chat.
- **First accept wins** — acceptance is an atomic `UPDATE … WHERE status = 'open'`.
  The first acceptor wins; everyone else sees the card grey out to "Taken" (or an
  "Already taken" toast if they race), and the request leaves the open feed and map.
  You cannot accept your own request. An acceptor cancelling rebroadcasts the request.
- **Notifications** — creating a ride/parcel/moment/post fans out to **every other**
  member from the backend (never the client, never the actor). The Home bell shows an
  unread badge and opens a notification center; tapping a notification deep-links to the
  exact item. Each category can be muted in Settings.
- **Chat** — conversation list with last message / time / unread; a 1:1 thread is
  auto-created between requester and acceptor on acceptance. Text, photo, video, file,
  and voice messages; edit & delete; photos are cropped before sending with pinch zoom
  and free / 1:1 / 4:5 / 16:9 frames; typing indicators; read receipts; audio/video call
  UI; and Messenger-style **blocking** (confirm sheet, blocked banner + composer,
  unblock from the banner or Settings → Blocked accounts). Blocked pairs can't message
  or start chats either way, and blocked people are hidden from the feed, comments,
  Moments, notifications, and search.
- **Community** — the Moments strip plus a post feed (text + images) with reactions,
  a full-screen comments sheet (threaded replies + per-comment reactions), a
  full-screen photo viewer (pinch/double-tap zoom, swipe between images, save to
  device), share, and edit/delete on your own posts after publishing.
- **For you feed** — a second feed tab ranks posts by freshness, learned topics and
  authors, and community engagement. Liking, commenting, sharing, watching a post for
  a full minute, or finishing a Moment teaches the on-device profile more of what you
  like; "Latest" is always one tap away.
- **Global search** — student search starts from the first letter and ranks by fit:
  names and emails that start with the typed text come first, a full name or email
  match narrows to that one account, and typos like `nesrat` / `nasrut` still find
  `Nusrat`. Search also matches roll number, phone and address. Places search uses
  Google Places when a key is set and OpenStreetMap otherwise; a selected place
  becomes your ride destination.
- **Home** — app bar (logo + bell), Moments strip, quick actions (Request Ride /
  Send Parcel), a floating "+" to compose a post, the live open-request feed, and
  latest community posts.
- **English + বাংলা** — full i18n, switchable in Settings.
- **Accessible** — labelled controls, readable contrast, and ≥44px touch targets.

---

## Quick start (demo mode)

No backend setup required. With no Supabase keys the app runs against a built-in
local demo backend; all data stays on the device.

```bash
npm install
npm run web        # open in the browser
# or
npm start          # Expo Go / simulator / device
```

Sign in with any **`@ulab.edu.bd`** address and OTP **`123456`** (the demo backend does
not send email), or use a one-tap demo account on the login screen:

| Account | Email | Vehicle |
| --- | --- | --- |
| Ayesha Rahman | `ayesha@ulab.demo` | Honda Civic · Silver |
| Rafi Hasan | `rafi@ulab.demo` | Yamaha FZ · Blue |
| Nusrat Jahan | `nusrat@ulab.demo` | Toyota Aqua · White |
| Tanvir Ahmed | `tanvir@ulab.demo` | Suzuki Gixxer · Black |
| Ugo Admin | `admin@ulab.demo` | Platform admin (no vehicle) |

The admin button sits below the student grid. The admin is left out of ride,
post and Moment fan-out and has its own console instead of the normal tabs.

**Email sign-in (code only):** there is no password and no link to click — a 6-digit
code, typed in the app, is the one way in. Only `@ulab.edu.bd` addresses are accepted; anything else shows
"Please use your university email — it must end with @ulab.edu.bd." and no code is
sent. The code is sent **automatically** by Supabase Auth (`signInWithOtp`) — nobody
types or forwards it by hand. In demo mode nothing leaves the device and the code is
always `123456`; in live mode Supabase emails the 6-digit code, so configure SMTP in
your Supabase project for reliable delivery instead of the rate-limited default. No app
can open Gmail and read an inbox — the code arriving in that inbox is the proof that
the address belongs to you.

**Onboarding email verification:** after sign-in, onboarding asks for the same
`@ulab.edu.bd` address and emails its own 6-digit code, again fully automatically.
The code is generated in Postgres (`gen_random_bytes`), stored only as a salted
hash, expires after 10 minutes, works once, and burns after 5 wrong attempts; sending
is limited to 3 codes per email, 6 per device and 12 per IP per hour with a 60 second
resend cooldown. The account can only be created after the address is verified. In
demo mode the code is shown on screen instead of emailed (nothing is sent). Live mode
uses the `email-verification` Edge Function with Resend — deploy and secret setup are
documented in [`supabase/functions/email-verification/README.md`](supabase/functions/email-verification/README.md).

**Try the full loop:** sign in as Rafi and request a ride → switch to Nusrat and accept
it from the open feed → Rafi gets a notification and sees Nusrat's card + live location,
and a chat thread opens between them. Sign in as a third account to see the request
grey out to "Taken". End the ride at the destination and both phones prompt for stars
and feedback; leaving a "What's wrong?" note instead flags the ride as ended early.
Then sign in as the admin (`admin@ulab.demo`) to see rides taken/given, earnings and
dues, live and historical locations for both parties, every rating and comment,
message a member, mark charges paid, or block/unblock an account.

Demo mode seeds Dhaka rides/parcels, Moments, posts, likes, comments, and a conversation.
The map is a self-contained schematic of Greater Dhaka (no API key needed) with real
pan/zoom, route polylines, and simulated live markers. Routing, geocoding, and fares are
Dhaka-only and computed locally.

---

## Live backend (Supabase)

1. Create a Supabase project.
2. Run the SQL files in order in the SQL editor:
   `supabase/migrations/0001_init.sql` → `supabase/migrations/0002_fixes.sql` →
   `supabase/migrations/0003_community.sql` → `supabase/migrations/0004_search.sql` →
   `supabase/migrations/0005_blocking.sql` → `supabase/storage.sql`.
3. (Optional) Run `supabase/seed.sql` for demo rows, then create the demo users in the
   Auth dashboard (see `ASSUMPTIONS.md`).
4. Copy `.env.example` to `.env` and fill:
   ```
   EXPO_PUBLIC_SUPABASE_URL=...
   EXPO_PUBLIC_SUPABASE_ANON_KEY=...
   ```
   Map, place-search and routing keys are **not** app variables — they are
   Supabase Edge Function secrets (see below).
5. Restart Expo.

`0004_search.sql` adds `phone` (unique when set) and `address` to every profile, trigram
indexes, and the `search_people(q, max_rows)` RPC the search screen calls.

Row-level security enforces authenticated reads, owner-only edits, and server-side
acceptance. Notification fan-out runs in the database (trigger/function), so it works
even when the actor's app is closed. Live location is published only during an active
trip.

---

### Map, place search and routing

| What | Where | Service |
| --- | --- | --- |
| Map tiles | `lib/tiles.ts` | Esri ArcGIS World Street Map, falling back to OSM DE / OSM (keyless) |
| Destination search | `app/search.tsx` → `lib/places.ts` | `geocode` Edge Function → Google Places API (New), else Nominatim |
| Address for a pin | `lib/geocode.ts` | `geocode` Edge Function → Nominatim, else the device geocoder |
| Distance + time | `lib/route.ts` | `route` Edge Function → OpenRouteService, else the local estimate |
| Fares | `config/pricing.ts` | Local maths on `distanceKm` (no API) |

No map, geocoding or routing key is bundled into the app. Both functions are in
`supabase/functions/`, hold the keys as secrets and rate-limit per user
(300 lookups/hour for `geocode`, 120 routes/hour for `route`).

```bash
npx supabase secrets set GOOGLE_MAPS_API_KEY=...   # optional
npx supabase secrets set ORS_API_KEY=...          # optional
npx supabase functions deploy geocode
npx supabase functions deploy route
```

Without the functions (or without a signed-in session) the app still works: it
uses the curated Dhaka list plus OpenStreetMap Nominatim, and the straight-line
estimate (×1.35 at 18 km/h) for distance and time. Google Places stays restricted
to Bangladesh and biased to Dhaka, and the same filter is applied server-side.

See `SETUP.md` section 6 for key restrictions and the rate-limit table.

---

## Configuration

- `config/app.config.ts` — request expiry (10 min), Moment maximum lifetime (24h;
  each one is set to 1–24h) and viewer timing, notification categories,
  location/marker intervals, media compression targets.
- `config/pricing.config.ts` — the fare model: bike ৳19/km, car ৳20/km per seat
  (4 seats = full car), parcels ৳14/km, floor rounding to ৳5, the
  platform-charge tiers (৳2 / ৳4 / ৳5) and the 10-unpaid-ride reminder threshold.
  `config/pricing.ts` holds the maths (`bikeFare`, `carFare`, `parcelFare`,
  `platformChargeFor`, `quote`). All quotes render in BDT.

---

## Checks

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm test            # jest — 107 tests across 9 suites (backend, pricing, platform
                    #        charges/admin, ratings & locations, search, tiles,
                    #        blocking, recommendations, email validation, moments)
npm run export:web  # static web build → dist/
```

The test suite covers backend fan-out (excludes actor, respects mutes), atomic
first-accept-wins, taken-only-requester notifications, auto-conversation creation,
parcel lifecycle (including the receiver's office), request expiry, fares, Moment
seen/expiry (custom 1–24h lifetimes, clamping), Moment edits and caption colour,
posts, chat read receipts (including idempotence),
people/place search (prefix, exact-name narrowing, typo tolerance), map tile math,
two-way blocking, ULAB email validation, the recommendation model (topic extraction,
learning loop, dwell, ranking), floor rounding and per-seat car fares, platform
charges (single billing on completion, parcel exemption, the 10-unpaid-ride reminder,
suspension blocking book/accept, admin-only console actions), and ride completion &
ratings (early ends with reasons, one rating per participant, running-average profile
rating, admin-only ratings feed, and location pings saved for both parties).

---

## Deploy

- **Web:** `npm run export:web`, then host the `dist/` folder on any static host.
  The web build is an installable PWA (iPhone: Safari → Share → Add to Home Screen).
- **Student install page:** `/download` detects Android / iPhone / iPad / desktop and
  offers the APK, the Home Screen install steps, or the web app. Full runbook:
  [`DISTRIBUTION.md`](DISTRIBUTION.md).
- **Native:** `eas build --profile production` (run `eas init` once to attach an EAS
  project; see `eas.json`).
- **Before any store build:** `npm run release:check` — validates the version codes,
  icons, bundle ids and environment, and warns if the app is still on the demo
  backend. Full runbook: [`LAUNCH.md`](LAUNCH.md).

---

## Project layout

```
app/            expo-router screens — (auth), (onboarding), (tabs), and stack routes
features/       ride (map, booking, request card), moments (strip, viewer, create),
                community (post card, comments sheet, reactions)
components/     shared UI (Button, Card, Avatar, Toast, ImageLightbox, chat bubbles, …)
scripts/        release preflight (npm run release:check)
stores/         zustand stores (auth, data, interest, toast, onboarding, video, chat uploads)
lib/            backend adapter, demo backend, recommendation model, Dhaka geo/routing,
                types, time
config/         app config + pricing
i18n/           en.json / bn.json + locale store
supabase/       migrations, storage policies, seed
__tests__/      jest acceptance + pricing suites
```