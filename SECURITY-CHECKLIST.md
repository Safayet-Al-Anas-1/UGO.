# Security & safety checklist

A tick-box list for Ugo!. Run the short version before every commit, the full
version before any release, and the "going live" section before real students
join.

Icons: **✅ done and verified** · **⚠️ decide or fix** · **❌ must not ship**

---

## A. Every time you commit (2 minutes)

- [ ] `git status` — I recognise every file that will be saved.
- [ ] No `.env`, no `*.key`, `*.jks`, `*.p12`, `*.p8` in the list.
- [ ] `git ls-files .env` prints nothing.
- [ ] No real student data, screenshots or exports were accidentally added.
- [ ] `git diff` — nothing looks like a key, token or password.

Secret scan (searches only tracked source files; empty output and exit code 1 =
good; `*.md` files are skipped because they mention these words on purpose):

```bash
git grep -nE "service_role|SUPABASE_SERVICE|sk-[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{30,}|eyJhbGciOi[A-Za-z0-9_-]{20,}" -- . ':(exclude)*.md'
```

- [ ] The command above printed nothing.

---

## B. Every time you release a build (10 minutes)

### Code gates

- [ ] `npm run typecheck` passes.
- [ ] `npm run lint` passes.
- [ ] `npm test` passes (107 checks across 9 suites: pricing, platform charges &
  admin, ratings & location history, tiles, search, acceptance, blocking,
  recommendations, email).
- [ ] `npm run export:web` succeeds.
- [ ] I clicked through the golden paths in a browser: ULAB-only login (non-ULAB
  address rejected) → request → accept → chat → end the ride and rate → see the
  charge line and the admin's live/history/ratings sections → search (one-letter
  prefix and a typo) → post → open comments sheet → open
  photo viewer → create a 1h moment with a custom text colour → view the moment
  full screen at true size, pinch/drag and reset the photo → block and unblock a
  contact → switch For you / Latest.

### App identity & assets

- [ ] `app.json` version was increased for a store release.
- [ ] Real icons/splash are in place (not the 1×1 placeholders).
- [ ] Permission text still matches what the app actually does (camera, photos,
  location, microphone, saving photos to the gallery).
- [ ] Signing keystores are backed up privately (losing them blocks store updates).

### Keys

- [ ] The Supabase key in the build is the **anon** key, never the service-role
  key.
- [ ] The Google Places key is restricted to Places API (New).
- [ ] The Google key has app restrictions: Android package `bd.edu.ulab.ugo`,
  iOS bundle `bd.edu.ulab.ugo`, and web referrers for the web build.
- [ ] The Google key has a billing quota / daily cap.
- [ ] No key was pasted into a chat, issue, screenshot or commit message.

---

## C. Going live with real students (do once, then re-check each release)

### C1. Database rules are actually on

Run in the Supabase SQL editor:

```sql
-- Every public table must have rowsecurity = true
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
```

- [ ] Every row shows `rowsecurity = true`.

```sql
-- Review every policy; there should be no policy you cannot explain
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;
```

- [ ] I can explain what each policy allows.
- [ ] No policy uses `with check (true)` for insert/update on user data.
- [ ] Notifications, messages and private settings are limited to their owner or
  members.
- [ ] Client cannot directly update a request's status (only via `accept_request`).

```sql
-- Anonymous visitors should not be able to read user tables
select has_table_privilege('anon', 'public.profiles', 'select');
```

- [ ] Result is `false` (or the profiles read policy is narrowed to
  `to authenticated`).

### C2. Privacy decision: what people search can reveal

Current state: `profiles` is readable with `using (true)` and `search_people`
returns full rows including **phone** and **address**.

- [ ] ⚠️ Decision made (circle one):
  - **(a)** People search returns name, roll, photo and rating only; phone/address
    revealed only to a confirmed trip partner, **or**
  - **(b)** Address is removed from search, phone hidden behind a "Show contact"
    button that records who viewed it, **or**
  - **(c)** Full details intentionally public to all students — documented and
    approved.
- [ ] The code and `search_people` match the decision.
- [ ] `ASSUMPTIONS.md` updated to match reality (it currently says phones should
  be masked while no trip is active — not implemented).
- [ ] Students are told at signup what others can see.

### C3. Storage privacy

```sql
select id, public from storage.buckets order by id;
```

- [ ] `avatars` = `true` (public).
- [ ] `id-cards` = `false`.
- [ ] `selfies` = `false`.
- [ ] Upload/read policies require the path to start with the owner's user ID.
- [ ] Only admins can read another person's ID/selfie.

### C4. Two-user reality test

Use two real accounts (not demo) on two devices:

- [ ] User A cannot open User B's notification list, chat or ID image, even by
  guessing URLs.
- [ ] Two people tapping **Accept** at the same time: exactly one wins; the other
  sees "Taken".
- [ ] A request disappears or is refused after the 10-minute expiry.
- [ ] Sign out clears the session; pressing Back does not return to protected
  screens.
- [ ] Changing the phone/address on one account never changes another account.

### C5. Identity verification: be honest

- [ ] ⚠️ It is understood that `MockFaceVerificationProvider` always returns
  `pending` and verifies nobody.
- [ ] There is a human process (or a real provider) to review ID cards before any
  "verified student" claim is shown.
- [ ] Real provider, if connected, stores secrets only on the server (never in
  `EXPO_PUBLIC_*`).
- [ ] Liveness frames are deleted after review, as stated in `ASSUMPTIONS.md`.

### C6. Calling

- [ ] ⚠️ It is understood that `app/call/[id].tsx` is a visual prototype; no audio
  or video is transmitted.
- [ ] The feature is labelled as a preview, or hidden, until a real calling service
  is connected.

### C7. Blocking and feed learning

- [ ] `0005_blocking.sql` was run; `blocks` has RLS on and the three owner-only
  policies (read / insert / delete).
- [ ] On staging, a blocked pair cannot create a chat or send messages in either
  direction (demo mode proves the rules; the live data layer still needs C4).
- [ ] Blocked people are hidden from the feed, comments, Moments, notifications
  and people search.
- [ ] The "what you like" profile (topics, authors, reading time) is stored on the
  device only and is never uploaded; no third-party analytics receives it.
- [ ] Clearing app data resets the interest profile; the block list persists on the
  server (only the user can remove a block).

### C8. Platform charges, suspension and the admin console

- [ ] ⚠️ Understood: in this build `is_admin`, `suspended` and the
  `platform_charges` ledger are **demo-backend data in local storage**. Anyone who
  can edit local storage can fake admin access or a payment.
- [ ] Before real money: the completion charge is written by the database (one row
  per request), and mark-paid / suspend / unblock / message are security-definer
  functions that check the caller's admin role — never a client-only flag.
- [ ] A non-admin who calls `listAdminSummaries`, `setUserSuspended`,
  `markChargesPaid` or `adminMessage` is refused by the backend, not just hidden in
  the UI (demo tests cover this; re-check on staging).
- [ ] Admin accounts are excluded from ride/post/Moment fan-out.
- [ ] A suspended account cannot create or accept a ride; unblock restores it.
- [ ] The 10-unpaid-ride reminder appears in the booking sheet, and charges clear
  only through an explicit mark-paid.
- [ ] Rider, driver and admin dashboards agree: rides taken/given, earnings and
  dues match the completed requests and the charge ledger.

### C9. Ratings, feedback and location history

- [ ] ⚠️ Understood: `ride_ratings`, `ride_locations` and the early-end reason are
  **demo-backend rows in local storage** in this build. Anyone with device access can
  edit them; real deployments must store them server-side with RLS.
- [ ] Only the ride's two participants can end the ride or submit a rating, and each
  person can rate only once (demo tests cover this; re-check on staging).
- [ ] The admin ratings feed (`listAllRatings`) and the location trail
  (`listAdminRides`, `listRideLocations`) return **empty** for non-admins — the check
  is in the backend, not only the UI.
- [ ] Location permission is requested on demand (booking sheet / "Turn on location"),
  never automatically at app launch.
- [ ] Location pings are written only while a trip is active, capped per ride, and
  stop once the ride ends.
- [ ] Before production, decide and document the retention period for the location
  history and every piece of rating feedback, and who can delete it.
- [ ] Feedback is visible to the **author and the admin** only. When a participant
  reads the other party's rating, the written feedback is blanked (the star score is
  still shown), and it never appears in the public feed.

---

## D. Demo-mode safety

- [ ] Demo builds are not publicly hosted or linked from the official site.
- [ ] Demo login (any `@ulab.edu.bd` address + `123456`, nothing emailed) is
  understood to be **no security at all**.
- [ ] Demo data is treated as disposable: clearing browser data deletes it.
- [ ] No real student data is ever entered into a demo build.
- [ ] Screenshots and demos use the four seeded students only (Ayesha, Rafi,
  Nusrat, Tanvir), never the demo admin account.
- [ ] The demo admin (`admin@ulab.demo`, one-tap button) is understood to be
  **not a real permission system**; `is_admin` and suspension are local storage in
  this build.

---

## E. Dependency and platform hygiene (monthly)

- [ ] `npm audit` reviewed; critical/high issues fixed or consciously accepted.
- [ ] `npx expo-doctor` reports no blocking issues.
- [ ] Expo SDK patch updates applied (`npx expo install --fix`).
- [ ] Supabase dashboard: no unexpected users, no unusual egress, RLS still on.
- [ ] Google Cloud: Places usage within quota; no unexpected projects or keys.
- [ ] `git log --oneline` reviewed: no secret ever committed.

### If a key leaks

1. **Regenerate the key immediately** in Supabase / Google Cloud.
2. Put the new value in `.env` (never in code).
3. Rebuild and redistribute.
4. If it was committed: treat it as public forever — regenerating is mandatory;
   if the repository was pushed, clean the history (e.g. `git filter-repo`) and
   force-update collaborators.
5. Write a short note in `ASSUMPTIONS.md` or an issue: what leaked, when, what was
   rotated.

---

## F. Known gaps (keep this list current)

| # | Gap | Risk | Owner decision needed |
| --- | --- | --- | --- |
| 1 | Phone/address exposed through people search | PII leak | ✅ choose masking model (C2) |
| 2 | Face verification is a mock | Identity spoofing | Real provider + admin review |
| 3 | Call screen transmits nothing | User confusion | Label as preview or connect WebRTC |
| 4 | Live Supabase data layer not exercised end-to-end | Launch failure | Staging walkthrough (C4) |
| 5 | Demo mode has no real auth | Total compromise if public | Keep private |
| 6 | Request/notification fan-out only proven in demo | Missed alerts in production | Verify triggers on staging |
| 7 | No rate limiting on search | Enumeration/scraping of students | Add DB rate limit or server-side RPC limit |
| 8 | `assets/icon.png`, `assets/ulab-logo.jpg` are 1×1 | Store rejection / broken visuals | Replace or delete |
| 9 | `config/constants.ts` unused duplicate | Confusing future edits | Delete |
| 10 | ULAB campus coordinates are a TODO | Wrong pickup point | Confirm and update |
| 11 | Platform charges, suspension and admin powers are demo/client-side | Faked admin or payment | Server RPCs + RLS before real money |
| 12 | `platform_charges` is not in the Supabase migrations | Live charges would not persist | Add the table + triggers/functions |

---

## Quick copy-paste gates

```bash
npm run typecheck && npm run lint && npm test && npm run export:web
git grep -nE "service_role|SUPABASE_SERVICE|sk-[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{30,}|eyJhbGciOi[A-Za-z0-9_-]{20,}" -- . ':(exclude)*.md'
git ls-files .env
```
