# How Ugo! works — every file explained

This guide is written for someone who has **never written code**. It explains what
every file in this project is, why it exists, and what it does — in everyday language.

You do not need to read it in one sitting. Use it like a tour guide:

- **Part 1–3** explain the big picture (5 minutes).
- **Part 4** is the file-by-file tour (look up whatever you need).
- **Part 5** explains the two ways the app can run (offline demo vs. real database).
- **Part 6** walks through real actions ("what happens when I tap Accept?").
- **Part 7** covers security, safety and assurance — the checks you asked about.
- **Part 8** explains how to update the app without breaking it.
- **Part 9** is a small dictionary of technical words you'll hear.

> **One important note first:** a **Git repository** now exists in this folder
> (the hidden `.git` folder), with a first snapshot of the whole app. From now on
> every change can be recorded, compared and undone. See Part 8.

---

## Part 1 — What is Ugo!?

Ugo! is a smartphone app (and website) for students at ULAB in Dhaka. It does five
things:

| Feature | In plain words |
| --- | --- |
| **Ride share** | A student asks for a bike or car ride; another student accepts and picks them up. |
| **Parcel delivery** | A student asks someone to carry a small parcel across Dhaka. |
| **Chat** | The two students can message each other (text, photos, voice notes, files) and even start a video-call screen. |
| **Community** | A feed of posts with likes, comments, replies and shares, plus "Moments" (photos/text/video that disappear after 1–24 hours of your choosing, shown full screen at true size with a blurred backdrop and pinch/drag to adjust, like Instagram Stories). |
| **Search** | One search box that finds **people** (by name, email, roll number, phone or address) and **places** (like "Mirpur" or "Dhanmondi"). |

It runs on iPhone, Android and in a web browser, all from the same set of files.
That is why you will see the word **Expo** a lot — Expo is the tool that takes one
set of files and builds all three versions.

The brand wordmark is `u` (yellow) + `go` (sky blue) + `!` (yellow).

---

## Part 2 — One analogy that explains the whole app

Think of the app as a **restaurant**.

1. **The dining room** = what the customer sees: menus, tables, waiters. In this
   project that is the `app/` folder (screens) and `components/` (reusable pieces
   like buttons and avatars).
2. **The kitchen** = where the work happens: cooking, checking orders, keeping the
   storeroom stocked. That is `lib/` (thinking and rules), `stores/` (the app's
   short-term memory), and `supabase/` (the permanent record book).
3. **The recipe binder** = `config/` and `constants/` — tunable numbers like prices,
   colours and timers. Change a number there, and the whole app follows.
4. **The bilingual menu** = `i18n/` — English and বাংলা word lists.
5. **The building's maintenance rules** = the root files: `package.json`,
   `app.json`, `tsconfig.json`, `.gitignore`, and so on.

### What "language" each file is written in

You do not need to learn these to read the rest of the guide, but knowing the
name helps when you search for help online.

| Extension | Language | Where | What it is for |
| --- | --- | --- | --- |
| `.tsx` | TypeScript + JSX | `app/`, `components/`, `features/` | A screen or a visible piece. The `x` means "this file also draws shapes". |
| `.ts` | TypeScript | `lib/`, `stores/`, `config/`, `constants/` | Logic and data with no drawing. TypeScript is JavaScript with labels that catch mistakes before the app runs. |
| `.json` | JSON | `app.json`, `package.json`, `i18n/en.json`, `eas.json` | Settings and word lists — plain "name: value" pairs, no instructions. |
| `.sql` | SQL | `supabase/` | Instructions for the database (create a table, who may read a row). |
| `.mjs` / `.js` | JavaScript | `scripts/`, `babel.config.js`, `.eslintrc.js` | Small helper scripts and tool settings. |
| `.md` | Markdown | `README.md`, `LAUNCH.md`, this file | Documentation. Plain text with `#` headings and `|` tables. |
| `.png` | image | `assets/` | The icon, splash screen and logo. |

**The one rule that explains most of the code:** files ending in `.tsx` draw
things and files ending in `.ts` decide things. If a screen needs a rule, it
imports it from a `.ts` file rather than writing it again.

Almost every folder in this project belongs to exactly one of those five jobs.
That is the trick to understanding any file: **ask which job it does.**

---

## Part 3 — The map of the project

```
Ugo! project folder (D:\Ugo!\ugo!)
│
├── app/            Screens (one file ≈ one screen you can open)
├── components/     Reusable building blocks (button, avatar, pop-up…)
├── features/       Bigger building blocks (a whole post card, the map, a booking form…)
├── stores/         The app's short-term memory ("who is logged in", "what is open")
├── lib/            The rules and helpers (fares, distance, search, data)
├── config/         Numbers you can tune (prices, timers, campus location)
├── constants/      The visual design (colours, spacing, fonts, shadows)
├── i18n/           English + Bangla translations
├── supabase/       The permanent database instructions (SQL files)
├── assets/         Pictures: app icon, splash screen, logo, emoji
├── __tests__/      Automatic tests that check the rules still work
│
├── package.json        List of every library the app needs + shortcut commands
├── app.json            App identity: name, icon, permissions, version
├── tsconfig.json       Rules for the code checker
├── babel.config.js     Translator for the build tool
├── eas.json            Settings for the official app-store build service
├── .eslintrc.js        Rules for the code style checker
├── .gitignore          List of things Git must never save
├── .env.example        Template for secret keys (the real .env stays private)
├── README.md           Overview + setup instructions for developers
├── ASSUMPTIONS.md      Product decisions and unfinished placeholders
├── HOW-THIS-APP-WORKS.md   ← you are here
└── SECURITY-CHECKLIST.md   Repeatable safety checklist
```

Three folders are **generated automatically** and are not part of the source code:

| Folder | What it is | Can I delete it? |
| --- | --- | --- |
| `node_modules/` | All the downloaded libraries. Hundreds of megabytes. | Yes — `npm install` rebuilds it. |
| `dist/` | A finished web version produced by `npm run export:web`. | Yes — regenerate any time. |
| `.expo/` | Temporary cache used while the app is running. | Yes — it rebuilds itself. |

Git is configured to ignore those three, plus your private `.env` file.

---

## Part 4 — Every file, explained

### 4.1 Root files (the "building maintenance" files)

**`.env`** — Your private key file (not shown above because Git ignores it).
*Why:* Holds the three real values the app needs at runtime.
*How:* Copied from `.env.example` and filled in by you. **Never commit or share
it.** If it leaks, regenerate the keys.

**`.git/`** — Git's brain.
*Why:* Stores every snapshot, branch and setting for the repository.
*How:* Created by `git init`. Never edit it by hand and never delete it (that
would erase the history).

**`.gitignore`** — The do-not-save list for Git.
*Why:* Some files are huge (`node_modules`) or secret (`.env`). Saving them would
bloat or endanger the project.
*How:* Every line is a rule. `node_modules/` means "ignore that folder". The file
now also ignores the web build, caches, macOS/Windows junk files, your private
`.env`, the test folder's leftover duplicate configs, and signing keys (`*.jks`,
`*.p12`, `*.key`). If a file is listed here, Git pretends it does not exist.

**`.env.example`** — A blank template for the two secret settings.
*Why:* New machines (or future-you) need to know which settings exist, without
sharing the real values.
*How:* You copy it to a file named `.env` and paste your keys in. The real `.env`
is private and never uploaded. The two settings are:
`EXPO_PUBLIC_SUPABASE_URL` (your database address) and
`EXPO_PUBLIC_SUPABASE_ANON_KEY` (the public "front door" key for that database).
Leave them empty and the app runs in demo mode.

The Google Maps and OpenRouteService keys are **not** in this file any more. They
live inside the two small server programs in `supabase/functions/` (`geocode` and
`route`), so the keys never travel inside the app that people download.

**`README.md`** — The front page for anyone technical.
*Why:* Tells a new developer what the app does and how to start it.
*How:* Markdown text with headings, feature list, demo login details, database
setup order, and the map/place-search/routing setup.

**`ASSUMPTIONS.md`** — The "we decided this for now" list.
*Why:* Some decisions are temporary (e.g. "the exact ULAB campus coordinates still
need confirming", "face verification is a placeholder that sends people to manual
review", "phone numbers should be masked unless a trip is active").
*How:* Plain notes grouped by topic: geography, identity, money, behaviour, data.
Read this before trusting a business rule. **One note is not yet implemented** —
phone masking — see Part 7.

**`package.json`** — The shopping list and the remote control.
*Why:* The app is built from dozens of free libraries. This file records exactly
which ones and which versions.
*How:* The `dependencies` section lists libraries the app uses at runtime; the
`devDependencies` section lists tools used only while building. The `scripts`
section gives you shortcuts:

| Command | What it does |
| --- | --- |
| `npm start` | Starts the app for phones (Expo Go / simulator). |
| `npm run web` | Starts the app in a browser. |
| `npm run lint` | Checks code style and common mistakes. |
| `npm run typecheck` | Checks that the code's "types" line up. |
| `npm test` | Runs the automatic tests. |
| `npm run export:web` | Produces the `dist/` website build. |

**`package-lock.json`** — The exact receipt.
*Why:* `package.json` says "version 4 or newer"; the lock file pins the exact
version so every machine installs the same thing.
*How:* Generated by npm. Do not hand-edit it.

**`app.json`** — The app's birth certificate.
*Why:* The phone's operating system and the app stores need to know the app's
name, icon, version, bundle ID, and which permissions to ask for.
*How:* It declares the name "Ugo!", the slug `ugo`, the icon and splash images,
the iOS bundle ID and Android package (`bd.edu.ulab.ugo`), and plain-English
permission messages for camera, photos and location. When a user sees
"Ugo! needs the camera for face verification," that sentence lives here.

**`tsconfig.json`** — Rules for the code checker.
*Why:* TypeScript is a stricter version of JavaScript. This file tells it how
strict to be and where to find files.
*How:* `"strict": true` turns on maximum checking. `paths` creates the `@/`
shortcut: `@/lib/phone` means "the file `lib/phone.ts` at the project root". That
shortcut is why imports look clean everywhere.

**`babel.config.js`** — The translator for the build tool.
*Why:* Phones cannot read the newest JavaScript directly. Babel rewrites it into
something they understand.
*How:* One preset, `babel-preset-expo`, does all the work. You will almost never
need to touch this.

**`.eslintrc.js`** — Rules for the style checker.
*Why:* Keeps the code consistent and catches real bugs (unused variables, missing
dependencies in effects, etc.).
*How:* It extends Expo's recommended rules and ignores generated folders. Run it
with `npm run lint`.

**`eas.json`** — Settings for Expo Application Services.
*Why:* When you are ready to publish to the App Store / Play Store, EAS builds the
installable file for you.
*How:* Defines three build flavours: `development` (for testing with a custom
client), `preview` (an installable Android APK), and `production` (store-ready,
with automatic version-number bumps).

**`HOW-THIS-APP-WORKS.md`** — This document.

**`SECURITY-CHECKLIST.md`** — A repeatable list of safety checks to run before
every update or release.

---

### 4.2 `app/` — the screens

Each file in `app/` becomes a screen you can navigate to. The folder names in
brackets — `(auth)`, `(onboarding)`, `(tabs)` — are **groups**: they keep related
screens together without adding a word to the web address.

**`app/_layout.tsx`** — The frame around every screen.
*Why:* Every app needs a front door, a security guard and a power supply.
*How:* It does five jobs when the app opens:
1. Loads the saved language and demo data.
2. Asks the database "is someone already signed in?".
3. Loads that person's profile.
4. Runs the **route guard**: no session → send to login; session but no finished
   profile → send to onboarding; both fine → send to the main tabs. You cannot
   jump past it by typing a URL.
5. Puts global extras on screen: the story viewer and the toast (pop-up message)
   layer. It does **not** ask for location at launch — that happens only when the
   user opens the booking sheet or taps "Turn on location" during a trip.

**`app/index.tsx`** — The receptionist.
*Why:* The app needs a moment to decide where you belong while it checks your
session.
*How:* Shows the logo and a spinner ("Loading…"). If the profile failed to load, it
shows an error with a Retry button. Otherwise it redirects: login, onboarding, or
the main tabs.

#### Sign-in

**`app/(auth)/login.tsx`** — The login screen.
*Why:* Ugo! is a ULAB campus app, so only university accounts may sign in.
*How:* You type an email; the app checks its shape and that it ends with
`@ulab.edu.bd`. Anything else shows "Please use your university email — it must
end with @ulab.edu.bd." and no code is sent. During onboarding the same rule is
applied. It cannot check whether one particular **mailbox** exists: no app can
open Gmail or read someone's inbox, and probing mail servers is unreliable and
abusive. The proof is the 6-digit code that arrives in that inbox — Supabase Auth
sends it automatically when you press "Send code". After sending, the app moves to
the code screen. In **demo mode** there is no real email server, so nothing is
emailed and the code is always `123456`; the screen also offers four one-tap demo
students (Ayesha, Rafi, Nusrat, Tanvir) and a fifth **admin** button, which bypass
typing.

**`app/(auth)/otp.tsx`** — The six-digit code screen.
*Why:* Typing a code proves you own the email, and it is the only way in — no
link is ever sent or opened.
*How:* Takes the email from the previous screen, shows a 6-box input (demo hint:
`123456`) that accepts a pasted or autofilled code, a "Paste code" button, an
"Open email app" button, a 60-second resend countdown, and a "Change email"
link back to the previous screen with the address kept. It checks the code with
Supabase and, on success, returns you to the front door, which reads the saved
session and the database to send you to onboarding or the tabs.

#### Onboarding (creating a profile)

**`app/(onboarding)/index.tsx`** — The wizard conductor.
*Why:* Signing up needs eight short steps; one giant form would scare people away.
*How:* Holds an ordered list of the eight step components and shows whichever one
matches the current step number. A progress bar at the top fills as you go.

The eight steps live in `features/onboarding/` (described in section 4.4), but the
order is: photo → name → contact → roll number → email → ID card → face check →
finish.

#### The four main tabs

**`app/(tabs)/_layout.tsx`** — The bottom tab bar.
*Why:* The app has four main areas; a bar at the bottom lets people jump between
them.
*How:* Draws Home / Ride Share / Chat / Community with icons and labels in the
chosen language. It also calculates live **badges**: the number of unread chat
messages and the number of new community items since you last looked.

**`app/(tabs)/index.tsx`** — Home.
*Why:* A dashboard that shows what matters right now.
*How:* Top bar with the logo, a search icon and a bell (with an unread count).
Then the Moments strip, two big quick-action cards (**Request Ride** and
**Send Parcel**), the list of open requests, and the newest community posts. A
floating **"+"** button lets anyone start a post from Home without visiting the
Community tab. If you picked a place in global search, Home notices it, opens the
booking sheet with that destination already filled in, and then clears the
hand-off so it happens only once.

**`app/(tabs)/rideshare.tsx`** — The map hub.
*Why:* Ride sharing is visual — people want to see where things are.
*How:* Shows the Dhaka map with nearby members, your location, and route lines
for your active request. A sliding panel lists open requests (and your own active
trip). A floating button opens the booking sheet for bike, car or parcel. If an
admin has temporarily blocked the account, a red banner appears above the map and
the book button is disabled.

**`app/(tabs)/chat.tsx`** — The conversation list.
*Why:* One place to find every conversation.
*How:* Loads conversation summaries from the app's memory: the other person's
avatar and name, the last message, the time, and an unread count. Tapping a row
opens that conversation.

**`app/(tabs)/community.tsx`** — The social feed.
*Why:* Community posts and Moments belong together.
*How:* A sticky Moments strip at the top, then the post feed. When the screen is
open it marks the community as "seen", which clears the tab's badge. A floating
"+" button opens the create-post screen.

#### Detail and action screens

**`app/request/[id].tsx`** — One ride or parcel request in full.
*Why:* Both the requester and the accepting driver need a detailed view.
*How:* `[id]` means "any request ID". The screen changes with the request's
status:
- **Open / searching** — a pulsing radar around the requester and a live list of
  who is nearby.
- **Taken** — the acceptor's card, their vehicle, a call/chat button, and a live
  map of both people. Car requests show the chosen seat count.
- **End ride** — while a ride is live both parties see an **End** button. It opens a
  "What's wrong?" note (optional) and confirms with a "report sent" tick. Ending at
  the destination (driver, after pickup) completes normally; ending mid-ride is
  flagged early and the reason is kept for the admin.
- **Completed** — both phones get a "How was the ride? Tap to rate" prompt and a
  1–5 star picker with optional feedback, once per person. After sending, a tick and
  "Feedback sent" replace the picker, and the other person's star score is shown —
  their written feedback stays private (only the author and the admin can read it).
  The summary keeps the fare, route and Ugo platform charge. If the ride was ended
  early, an amber banner shows the reason.
- **Cancelled / expired** — the outcome, plus a shortcut to book again.

It is also where an acceptor taps **Accept**; the app asks the backend to accept
atomically (first tap wins) and shows a toast either way. If either person is
suspended, the action is refused with a clear message.

**`app/chat/[id].tsx`** — One conversation.
*Why:* People need a real chat: text, pictures, voice notes, documents and edits.
*How:* Shows the message history with day separators, your bubbles on the right
and theirs on the left. The composer supports typing, attaching an image (with a
crop step), a video, a file, or recording a voice note. Long-press your own
message to edit or delete it. It also shows typing indicators and read receipts.
Tapping a photo opens the full-screen viewer. The "…" menu blocks the person
(after a confirmation card); a pink banner then replaces the composer with an
**Unblock** link, and calls are hidden until you unblock.

**`app/call/[id].tsx`** — The call screen.
*Why:* A ride is easier to coordinate with a call.
*How:* A full-screen dark screen with the other person's name, a running timer,
a camera preview, and buttons for mute, speaker, camera flip and hang up.
**Important:** this is a realistic *interface* only — no audio or video is
actually transmitted yet. It is a placeholder for a future calling service.

**`app/create-post.tsx`** — Write a post.
*Why:* Community content has to start somewhere.
*How:* A text box, an image picker (multiple images), a preview, and a Post
button. The image limit and compression targets come from `config/app.config.ts`.

**`app/create-moment.tsx`** — Create a Moment.
*Why:* Moments are short-lived stories and need a different editor.
*How:* Choose text, photo or video; pick a background colour for text; add an
optional caption; then publish. The backend stamps it with a 24-hour expiry.

**`app/search.tsx`** — The global search screen.
*Why:* Students need to find people and places quickly.
*How:* Two tabs.
- **People** — starts after the first character and searches name, email, roll
  number, phone and address. Results are ranked by how well they match: names and
  emails that *start with* what you typed come first, so `N` lists Nusrat before
  anyone whose name merely contains an "n". Typing a full name or email narrows to
  that one account, and small typos (`nesrat`, `nasrut`) are tolerated and ranked
  by closeness. Multi-word search works ("rafi dhanmondi"), and exact roll-number
  or phone matches float to the top. Tapping a person opens a chat with them.
- **Places** — searches Google Places when a key is configured, otherwise
  OpenStreetMap plus a built-in Dhaka list. Selecting a place shows it on a small
  map and offers **Use as destination**, which hands the place to the booking
  sheet on Home.

**`app/notifications.tsx`** — The bell list.
*Why:* People need to know when something concerns them (a request was accepted,
a new message, a like…).
*How:* Lists notifications with an icon per category and a "5 min ago" style
timestamp. Tapping one marks it read and jumps to the right place: the request,
the chat, the Moment, or the feed.

**`app/profile.tsx`** — Your own profile.
*Why:* Shows who you are and what you have done.
*How:* Avatar, name, roll number, phone (formatted `+880 1711 002201`), address,
rating, completed-ride count and member-since year. It has a language switch, a
link to Settings, and Sign out.

**`app/settings.tsx`** — Settings.
*Why:* Some preferences belong to the person, not the account.
*How:* Five cards (plus a sixth for admin accounts):
1. **Notification categories** — mute or unmute ride, parcel, Moment and post
   alerts.
2. **Blocked accounts** — everyone you have blocked, each with an **Unblock**
   button (or a friendly "you haven't blocked anyone" line).
3. **Live location** — a switch that starts/stops GPS tracking, plus a warning if
   permission is denied.
4. **Language** — English or বাংলা, saved on the device.
5. **Privacy + About** — a short explanation of what is shared, the app version,
   and Sign out.
6. **Admin console** (admin only) — a shield card that opens `app/admin.tsx`.

**`app/admin.tsx`** — The admin console.
*Why:* Someone has to collect the platform charges, watch who is riding and who is
earning, and step in when an account does not pay.
*How:* Only visible to a profile with `is_admin`; everyone else gets "not
authorised". It summarises every member — completed rides taken (as passenger) and
given (as driver), money earned on the rides they gave, unpaid Ugo charges with the
number of unpaid rides, and a Blocked badge. Per member it offers **Mark paid**
(clears every unpaid charge), **Block / Unblock** (temporarily suspends booking and
accepting, with a reason and a chat notice), and **Message** (opens a real chat with
that member). The top card totals members, total due, total earned and blocked
accounts. Data is owner-scoped: non-admins get an empty list from the backend, not
just a hidden button.

---

### 4.3 `components/` — reusable building blocks

Think of these as Lego pieces. Screens are built by snapping them together, so a
button looks and behaves the same everywhere.

**`components/Button.tsx`** — The standard button.
*Why:* Every screen needs buttons with the same size, colour, loading spinner and
disabled state.
*How:* Four styles: `primary` (blue), `secondary` (yellow), `ghost` (pale) and
`danger` (red). Passing `loading` shows a spinner and blocks double taps.

**`components/Input.tsx`** — The standard text box.
*Why:* Consistent height, border, padding and placeholder colour on every form.
*How:* Wraps the phone's text input with the app's styling; all normal text-input
options still pass through.

**`components/Avatar.tsx`** — A profile picture.
*Why:* People appear in dozens of places; the fallback must look good.
*How:* If the person has a photo, it shows the photo. If not, it shows their
initials on a colour generated from their user ID, so the same person always gets
the same colour. It also draws the **story ring**: a coloured ring for an unseen
Moment, a grey ring for a seen one, and none otherwise.

**`components/Logo.tsx`** — The `u go !` wordmark.
*Why:* The brand colours must match everywhere (yellow `u`, sky-blue `go`, yellow
`!`).
*How:* Three coloured text spans. Changing the size scales the whole wordmark.

**`components/ProgressBar.tsx`** — The onboarding progress line.
*Why:* People need to know how long a form is.
*How:* Fills a thin bar according to "current step ÷ total steps".

**`components/Screen.tsx`** — The standard page frame.
*Why:* Every screen needs safe margins around notches and home bars, and must not
let the keyboard cover inputs.
*How:* Wraps the page in a safe-area view and a keyboard-avoiding view, with
standard padding. On iPhone the content slides up when the keyboard opens.

**`components/Toast.tsx`** — The little pop-up messages.
*Why:* Sometimes you just need "Request accepted" without a whole dialog.
*How:* Watches the toast queue in memory and draws each message for about three
seconds, in a colour that matches its tone (info / success / danger). Tapping one
dismisses it early.

**`components/WebStyles.tsx`** — Browser-only polish.
*Why:* A phone app shown in a browser otherwise gets ugly default scrollbars and
a white gap around the page.
*How:* Injects a small style sheet that themes scrollbars and sets the page
background — only when running on web.

**`components/ui.tsx`** — The small shared kit.
*Why:* Cards, badges, chips, icon buttons, empty states and loading spinners
appear on nearly every screen.
*How:* Exports several tiny components:
- **Card** — the white rounded panel with a soft shadow.
- **SectionHeader** — a title with an optional "See all" link.
- **Badge** — a small coloured pill (Open, Taken, Verified…).
- **Chip** — a selectable pill, used for filters and categories.
- **IconButton** — a 44×44 tappable icon (the minimum comfortable finger size),
  with an optional number badge.
- **EmptyState** — a friendly icon + message for "nothing here yet".
- **Loading** — a centred spinner.

**`components/ImageLightbox.tsx`** — Full-screen photos.
*Why:* Tapping a picture should fill the screen, like Messenger or Instagram.
*How:* A black overlay with the photo centred; pinch or double-tap to zoom, drag
to pan, swipe left/right between pictures, swipe down to close, an image counter,
arrows for mouse users, and a **save** button that downloads the photo (web) or
writes it to the phone's "Ugo!" album (native). Because a full-screen modal paints
above the app-wide toast on web, save results appear as a pill inside the viewer.

**`components/chat/ImageCropper.tsx`** — Crop a picture before sending.
*Why:* Photos straight from a camera are the wrong shape and huge, and a fixed
square lock hides most of a tall photo.
*How:* Opens a full-screen crop view. Four frame presets — **Original** (the photo's
own shape), **1:1**, **4:5** and **16:9** — and the picture can be dragged and
pinched by two fingers or zoomed with − / + (up to 4×) inside the frame. The frame
itself stays put while the image moves under it, so any subject can be centred, and
panning is clamped so the frame never shows empty space. Apply maps the frame back
to source pixels and uses the image-manipulator library to save a smaller cropped
copy (long edge capped at 1080px, JPEG 0.8). The preview height is measured from
the free space so the controls never overlap on short windows.

**`components/chat/MediaBubble.tsx`** — Voice, video and file messages.
*Why:* A chat is not only text.
*How:* Three bubble types:
- **VoiceBubble** — a play/pause button, a moving waveform, and elapsed time.
- **VideoBubble** — the small inline preview shown before you send a video (kept
  for that one job; received videos use `ChatVideoBubble` below).
- **FileBubble** — a document name and icon (the file itself is opened by the
  system).

**`components/chat/ChatVideoBubble.tsx`** — A video message in the chat list.
*Why:* Downloading every video in a conversation would make the chat slow and eat
the reader's data.
*How:* It draws **only the thumbnail** (cached with `expo-image`) plus a play
button. No video player exists until the person taps it; only then does it create
one `expo-video` player, show a spinner while it buffers, and stream the file with
sound on. The speaker button follows the app-wide mute choice, and only one video
plays at a time — opening another, leaving the screen, or scrolling away stops the
previous one. While the sender's own copy is still uploading it shows a ring with
the percentage instead of the play button, and if the upload failed it says
"Failed. Tap to retry."

---

### 4.4 `features/` — bigger building blocks

These are too big for `components/` (they have their own logic) but are used by
more than one screen. Folders group them by feature.

#### Community

**`features/community/PostCard.tsx`** — One post in the feed.
*Why:* A post is complex: text, pictures, reactions, comments, replies, shares.
*How:* Shows the author, time, text and images. Below it, a reaction bar (👍 like,
❤️ love, 😆 haha, 😮 wow, 😢 sad, 😡 angry, plus the app's smile icon). Tapping
a picture opens the full-screen photo viewer. Tapping Comment opens the comments
sheet (see below). It also shows a share action and a "…" menu on your own posts
to **edit** the text/caption or **delete** the post after it was published (delete
asks for confirmation first, and the feed marks edited posts with "Edited"). Every
reaction or share also teaches the "For you" feed what you like.

**`features/community/CommentsSheet.tsx`** — The full-screen comment window.
*Why:* Facebook-style comments need room, not a cramped strip under the post.
*How:* Slides up over the screen with the post preview pinned at the top, threaded
comments (replies indented), a reaction picker on each comment, a reply bar, and a
composer at the bottom. It hides comments from people you have blocked.

**`features/community/reactions.tsx`** — The reaction pieces.
*Why:* The post card and the comments sheet both draw the same little faces.
*How:* Exports the reaction icons, the counting helper, the summary row, and the
pop-up picker.

#### Moments

**`features/moments/MomentsStrip.tsx`** — The horizontal story bar.
*Why:* Home and Community both need the same story row.
*How:* Collects people who have active Moments, puts unseen ones first, and shows
**Your Moment** with a "+" if you have none. Tapping a ring opens the viewer at
that person's Moment.

**`features/moments/MomentViewer.tsx`** — The full-screen story player.
*Why:* Stories need their own gesture-driven viewer.
*How:* Opens above the app. Shows segmented progress bars at the top, auto-advances
after 5 seconds for photos (up to 15 for video), pauses when you hold, moves
forward/backward on tap, swipes between people, and supports replying and
reacting. It records who has seen what, and the owner can open a viewer list.
The viewer is full screen (status and navigation bars included). A photo always
opens at its **true size** — whole image visible, never auto-zoomed or cropped —
over a blurred, darkened copy of itself that fills the rest of the screen.
Viewers can **pinch to enlarge** (up to 4×) and **drag to reposition** while
zoomed; a reset button (scan icon) appears once adjusted and snaps back to true
size. The photo's own gesture layer only claims touches for two-finger pinches or
when zoomed, so tapping at true size still advances the story. Stories are
view-only: there is no download/save or comment section. The owner's "…" menu
offers **edit** (text, caption and text colour) and **delete**. Auto-advance
freezes while the owner's menus are open so a tap can't land on the next story.
The `MomentViewerHost` export is mounted once in `app/_layout.tsx` so any screen
can open it.

**`app/create-moment.tsx`** — The moment composer.
*Why:* People want control over how long a story lives and how it looks.
*How:* Pick **Text**, **Photo** or **Video**, choose a background, a **text colour**
(white, navy, yellow, red, sky, green) and a caption. "Keep for" offers 1h / 6h /
12h / 24h chips plus −/+ steps (clamped to 1–24 hours); the chosen hours are stored
in `expires_at`, so a 1-hour moment disappears after one hour instead of the old
fixed 24. Photo picking no longer force-crops: the preview shows the whole picture
over a blurred backdrop, matching what viewers will see, with a hint that they can
pinch and drag to adjust.

#### Onboarding steps

**`features/onboarding/StepPhoto.tsx`** — Step 1: profile photo.
*Why:* A friendly face builds trust.
*How:* Opens the photo library, lets the user crop to a square. **Optional** —
people can skip it and use their initials instead.

**`features/onboarding/StepName.tsx`** — Step 2: name.
*Why:* The app needs a first and last name to show on requests and chats.
*How:* Three text boxes (first, middle, last). "Next" stays disabled until first
and last contain something.

**`features/onboarding/StepContact.tsx`** — Step 3: phone + address (required).
*Why:* Ride and parcel partners must be able to reach each other, and the campus
community needs accountability.
*How:* A phone field that accepts `017…`, `+88017…` or `88017…` and validates it
as a Bangladeshi mobile number, and an address field (at least 4 characters). An
inline warning explains what is wrong. "Next" stays disabled until both are valid.

**`features/onboarding/StepUniversityId.tsx`** — Step 4: roll number.
*Why:* The roll number identifies a student and makes people searchable the way
students actually think.
*How:* One field; at least 4 characters.

**`features/onboarding/StepEmail.tsx`** — Step 5: verify email.
*Why:* A verified email is the account's recovery path.
*How:* In live mode it sends a code to your email and asks you to type it. In demo
mode there is no mail server, so it simply confirms the address you signed in
with and moves on.

**`features/onboarding/StepIdCard.tsx`** — Step 6: student ID photo.
*Why:* Proves the person is a ULAB student.
*How:* Take a photo with the camera or pick one from the library, cropped to a
card-like shape. The image is stored in a **private** storage bucket.

**`features/onboarding/StepFace.tsx`** — Step 7: face/liveness check.
*Why:* Stops someone from using another student's ID card.
*How:* Shows a camera preview and asks for three actions in order: blink, turn
left, turn right. It captures frames (or, in demo mode, simulates capture) and
sends them to the verification service. The current service is a **mock**: it
always answers "pending", meaning a human admin must review the ID later. The
screen says so rather than pretending the check passed.

**`features/onboarding/StepDone.tsx`** — Step 8: finish.
*Why:* This is where the collected answers become a real profile.
*How:* Re-checks the phone and address, uploads the avatar (live mode), writes the
profile row with the normalised phone number, and marks verification pending. It
then sends the new user into the app.

#### Verification services

**`features/verification/FaceVerificationProvider.ts`** — The rulebook for face
checks.
*Why:* The app should be able to swap the mock checker for a real one (AWS
Rekognition, Onfido, etc.) without rewriting screens.
*How:* Defines the shape of a verification result and the list of liveness
prompts. It is an **interface**: a promise that any future provider will behave
the same way.

**`features/verification/MockFaceVerificationProvider.ts`** — The placeholder
checker.
*Why:* There is no paid identity service connected yet.
*How:* Waits about a second, checks that an ID photo and at least one selfie
exist, and returns `pending`. `getFaceVerificationProvider()` is the one function
screens call, so replacing the mock later means changing only this file.

#### Ride features

**`features/ride/DhakaMap.tsx`** — The map.
*Why:* Rides need a map that is fast, free and reliable for many students.
*How:* Downloads small square map images ("tiles") from a free provider and
arranges them like a jigsaw. It supports real pan, pinch-zoom and tap-to-pick,
draws your location dot with an accuracy circle, and shows markers, member
avatars and route lines. If a provider fails, it automatically switches to the
next one (Esri World Street Map → OSM.de → OpenStreetMap). It is entirely
keyless, so there is no bill and no key to leak.

**`features/ride/LocationPicker.tsx`** — Full-screen place picker.
*Why:* Sometimes tapping the exact building on a map is easier than typing.
*How:* Opens the map with a centre pin. Moving the map moves the pin; when you
stop, it converts the pin's coordinates into a readable address and offers
"Use this spot".

**`features/ride/BookingSheet.tsx`** — The request form.
*Why:* This is the heart of ride sharing.
*How:* A bottom sheet with:
- Service choice: bike, car or parcel.
- Pickup: your GPS spot by default, or choose on the map.
- Destination: search the built-in Dhaka place list, Google Places, or pick on
  the map.
- A live fare estimate that updates as the route changes, now priced per kilometre
  (bike ৳19/km, car ৳20/km per seat, parcels ৳14/km) and rounded **down** to the
  nearest ৳5.
- For cars: a seat chooser (1, 2, 3 or **Full car** = 4 seats). Full car costs
  4 × the one-seat fare; the chosen seat count travels with the request.
- A Ugo platform-charge line under the quote (৳2 under ৳50, ৳4 under ৳100, ৳5 from
  ৳100; parcels exempt). After 10 unpaid rides an amber banner asks the passenger
  to settle them, and a suspended account sees a red banner with Confirm disabled.
- For parcels: receiver name, phone, an optional office/room number (for professor
  or office deliveries), the delivery location, size, weight, note and an optional
  photo.
- Location permission is asked **when this sheet opens**, never at app launch.
The Confirm button creates the request and starts the 10-minute countdown.

**`features/ride/RequestCard.tsx`** — The request summary card.
*Why:* The same request appears on Home, Ride Share and inside the booking flow.
*How:* Shows the requester, route, distance, duration and fare, plus a status
badge. Car requests also show how many seats were booked. An "Accept" button
appears when you are allowed to take it, and it greys out to "Taken" once someone
else wins; a suspended account is told why it cannot accept.

**`features/ride/useLocation.ts`** — A tiny convenience wrapper.
*Why:* Screens should not each repeat the same "read location from memory" code.
*How:* Returns the current coordinates, accuracy, address label, permission state
and a `locate()` function. If there is no GPS fix yet it falls back to the centre
of Dhaka, so the map never opens blank.

---

### 4.5 `stores/` — the app's short-term memory

A "store" is a shared notebook that many screens can read and write. When the
notebook changes, every screen using it redraws automatically. This is how the
unread badge, the location dot and the profile stay in sync everywhere without
passing data screen-to-screen.

**`stores/authStore.ts`** — Who is signed in.
*Why:* Almost every screen needs the current user.
*How:* Holds the session (the login ticket), the profile, a loading flag and an
error message, with setters for each.

**`stores/dataStore.ts`** — The big shared cache.
*Why:* Loading the feed, chats, people and notifications separately on every
screen would be slow and inconsistent.
*How:* Once per login it loads everything relevant: profiles, requests, Moments,
posts, likes, comments, comment likes, notifications, conversations, blocks and
settings.
It also subscribes to backend change events and refreshes shortly after any
change. Finally it holds small helper calculations used by the tab bar: number of
open requests, unread notifications, unread chats, and how many community items
are new since the last visit.

**`stores/locationStore.ts`** — GPS and permissions.
*Why:* Location is used by the map, booking, the Ride Share screen and Settings —
and it must behave the same in a browser and on a phone.
*How:* It only asks for permission when the user acts (opening the booking sheet or
tapping "Turn on location"), never at launch. It gets a fast last-known fix, then a
precise fix, then keeps watching as the person moves. A separate `watch()` follows
the device during a live trip without changing the saved tracking preference, and
the request screen reports each new fix to the backend so the admin has both
parties' positions and a saved history. It converts coordinates into a readable
address, but only when the person has moved more than 200 metres (to avoid
constant network calls). It remembers whether tracking is on, and it uses the
browser's own geolocation watcher on web because the phone library's web version
can drop updates.

**`stores/onboardingStore.ts`** — The sign-up draft.
*Why:* Eight screens must share one half-finished profile.
*How:* Keeps every field plus the current step number, and provides
next/back/reset.

**`stores/toastStore.ts`** — The pop-up message queue.
*Why:* Any code, anywhere, may need to show a short message.
*How:* A list of messages with a `show()` function; each message removes itself
after 3.2 seconds. `toast(...)` is a shortcut that can be called outside React.

**`stores/momentViewerStore.ts`** — Which story is open.
*Why:* The viewer lives above all screens, but any screen may open it.
*How:* Stores whether it is open, for which person, and for which Moment.

**`stores/interestStore.ts`** — What you like.
*Why:* The "For you" feed needs to remember what each person reacts to, without a
server.
*How:* Keeps a small on-device profile (favourite topics, favourite authors, time
spent, Moments finished), loads it on login, updates it whenever you react,
comment, share, read a post for a minute, or watch a Moment to the end, and saves
it to the device a fraction of a second later.

**`stores/bookingIntentStore.ts`** — The search → booking hand-off.
*Why:* Choosing a place in search and then pressing "Use as destination" must
open Home's booking form prefilled.
*How:* Stores the chosen point, its label, and a timestamp used once to trigger
the hand-off, then clears itself so it does not fire again.

**`stores/chatUploadStore.ts`** — The queue of videos leaving your phone.
*Why:* A 20 MB video takes a while to upload, and the sender must not have to sit
and watch it. The upload has to survive moving between screens.
*How:* When you send a video it adds a task (`starting → uploading → sent`, or
`failed` with a retry) and returns immediately, so the message bubble appears at
once with a progress ring. The task then shrinks the video, makes the thumbnail,
uploads both, and finally writes the message row into the chat. Because the task
lives in this shared store (not in a screen), leaving the chat does not stop it.

---

### 4.6 `lib/` — the rules and helpers

This is the app's "brain": calculations, data access and integrations. Nothing in
here draws a button; it answers questions.

**`lib/backend.ts`** — The single front desk for data.
*Why:* Screens should not care whether the data comes from an offline demo or a
real server.
*How:* Exports one object called `backend`. Today it points at the demo engine.
Its comment explains that when Supabase is configured, the same set of actions is
served by the database and server triggers.

**`lib/supabase.ts`** — The switch between demo and live.
*Why:* The app must work with or without a database.
*How:* Reads the two Supabase settings. If the URL starts with `https://` and
the key is long enough, it creates a **real** connection and stores the session in
the device's storage. Otherwise it creates a **fake** connection (see
`demoClient.ts`) that looks identical to the rest of the app. This is why the app
runs with zero setup.

**`lib/chatVideo.ts`** — The chat video pipeline.
*Why:* Chat videos used to be slow to send and slow to start. This file holds every
step that makes them small and quick.
*How:*
- The limits: **60 seconds** and **25 MB** per video.
- `pickChatVideo()` opens the gallery already limited to 60 s at medium quality,
then double-checks the length and size (Android camera apps ignore the limit).
- `prepareChatVideo()` asks `react-native-compressor` to shrink the clip to 720p /
  ~1.5 Mbps, **keeping the sound**. That library only exists in a development or
  production build; in Expo Go the step is skipped and the app says so.
- `makeChatVideoThumbnail()` grabs one frame with `expo-video-thumbnails` and
  re-saves it as a ~20 KB JPEG.
- `uploadChatVideoFile()` / `uploadChatThumbnail()` send both files to the `chat`
bucket in Supabase storage: a **signed upload URL** with the real content type,
and a **resumable (TUS) upload** for anything over 6 MB so a dropped signal
continues instead of restarting.
- `perfLog()` prints upload and first-frame timings in the developer console.

**`lib/demoClient.ts`** — The imitation Supabase.
*Why:* Demo mode needs login, a database and change notifications, but no server.
*How:* Implements the small slice of the Supabase interface the app uses —
sign-in, sign-up, sign-out, code verification, `select`/`insert`/`update`/`upsert`
with basic filters — on top of device storage. The demo code is `123456`.
Everything is stored in the device's local storage and never leaves it.

**`lib/demoBackend.ts`** — The offline ride/chat/community engine.
*Why:* Real servers enforce rules like "only one person can accept" and "requests
expire". Demo mode must behave the same way, or the demo would teach wrong
behaviour.
*How:* The largest logic file. It:
- Seeds four demo students (with roll numbers, phones, addresses, vehicles) plus a
  demo **admin** (`admin@ulab.demo`, `is_admin`), a few requests, Moments, posts,
  comments and a conversation.
- Prices requests with the real fare engine (bike ৳19/km, car ৳20/km per seat,
  full car = 4 seats, parcels ৳14/km), rounds down, and stores the chosen seat count
  and the parcel's receiver office.
- Stores everything in device storage.
- Runs all read-modify-write operations one at a time, so two "Accept" taps cannot
  both win.
- Enforces the 10-minute expiry.
- Sends notifications when a request is accepted and opens a chat.
- Ends rides: either party can stop a live trip; ending at the destination completes
  it, while an early end keeps the "what's wrong" reason. Both parties are then
  prompted to rate.
- Records **ratings & feedback** once per participant per ride and folds each new
  rating into the recipient's running-average profile rating. Reading ratings is
  limited to the two participants and the admin; when a participant reads the
  other person's row the written feedback is blanked, so only its author (and the
  admin running the feed) sees it.
- Saves **location history**: both parties' positions during an active trip (initial,
  live updates and arrival) plus any fixes the app reports, and exposes the live
  ride summary and full trail to the admin only.
- Writes a **platform charge** once when a ride completes (parcels exempt), refuses
  to bill the same request twice, and raises a system notification every 10 unpaid
  rides.
- Enforces blocking in both directions: a blocked pair cannot start a chat or send
  messages.
- Enforces **temporary suspension**: a suspended account cannot create or accept a
  ride.
- Runs the admin actions: list per-member rides/earnings/dues (non-admins get an
  empty list), live rides with locations and history, the ratings feed, mark charges
  paid, block/unblock with a reason, and message a member. The admin is excluded from
  normal fan-out.
- Publishes change events that `dataStore` listens to.
- Keeps demo login separate from real login.

**`lib/types.ts`** — The shared dictionary of shapes.
*Why:* If one screen thinks a profile has `phone` but another thinks it has
`phone_number`, bugs appear everywhere.
*How:* Declares what a Profile, RideRequest, Message, Post, Moment, Notification,
platform charge, platform summary and admin per-member summary look like. The
profile shape carries the admin/suspension flags (`is_admin`, `suspended`,
`suspended_reason`, `suspended_at`) and a car request carries `seats`. It also declares the shape of the database, which gives the
Supabase client automatic checking. Helpers like `displayName()` and `initials()`
live here too.

**`lib/recommend.ts`** — The "For you" ranking brain.
*Why:* The audience asked to see more of what they engage with.
*How:* A pure, testable model. It guesses a post's topics from whole-word keywords
and hashtags (English and বাংলা), learns weights from likes (3), comments (4),
shares (5), a full minute of reading (2 per minute, up to 3 minutes), and finished
Moments (3). Each post then scores on freshness, learned topics and authors,
community engagement, and pictures, minus a small penalty for posts you already
stared at. "Latest" simply sorts by time.

**`lib/dhaka.ts`** — Dhaka geography and simple maths.
*Why:* The app is deliberately Dhaka-only for routing and fares.
*How:* Holds the city centre, the city's bounding box, a curated list of ~30
well-known places, a text search over that list, distance (haversine), a rough
route estimate (distance, duration), a route line for the map, and BDT currency
formatting (৳).

**`lib/tiles.ts`** — Map mathematics.
*Why:* Turning latitude/longitude into pixels on a screen is fiddly; getting it
wrong makes the map jump or stretch.
*How:* Converts coordinates to "world pixels" and back (Mercator projection),
computes metres per pixel, and decides which map tiles are visible in the current
view. It also holds the provider list and builds each provider's tile URL.

**`lib/geocode.ts`** — Coordinates → readable address.
*Why:* "House 12, Road 5, Dhanmondi" means more to a person than `23.7465, 90.3762`.
*How:* Uses the phone's built-in geocoder on iOS/Android and OpenStreetMap's
Nominatim service on web, with a 5-minute cache per location.

**`lib/places.ts`** — Place search.
*Why:* Typing "Mirpur" should suggest the right area quickly.
*How:* Uses the Google Places API (New) autocomplete when a key exists, biased to
Dhaka and restricted to Bangladesh. Without a key it uses OpenStreetMap's
Nominatim plus the built-in Dhaka list. Results are de-duplicated and cached for
5 minutes; selecting a result fetches its exact coordinates.

**`lib/people.ts`** — People search.
*Why:* Students search by whatever they remember: a name, a roll, a phone, an
area.
*How:* Splits the query into words and gives each word a score against the
person's first/middle/last name, email, roll number, phone and address. The best
(worst-word) score decides the order: exact name/roll/phone first, then prefixes,
then fuzzy name/email matches using a bounded Levenshtein distance, then "contains"
matches. For one- and two-letter queries only prefixes are allowed, so `n` doesn't
match every Dhanmondi address. If a query exactly equals someone's full name or
email, the result is narrowed to exactly that account. In live mode it calls a
database function (`search_people`) and re-ranks the rows; in demo mode it filters
the seeded students locally.

**`lib/phone.ts`** — Bangladeshi phone number rules.
*Why:* People type numbers in many formats: `017…`, `+88017…`, `88017…`, with
spaces or dashes.
*How:* Strips non-digits, converts to the 10-digit local form, validates with the
official mobile pattern (`1` + `3–9` + 8 digits), saves numbers as `+880…`, and
displays them as `+880 1711 002201`.

**`lib/email.ts`** — ULAB email rule.
*Why:* Ugo! is for ULAB students, so sign-in must use a university address.
*How:* One regular expression rejects malformed addresses, `normalizeEmail` trims
and lowercases, and `isUlabEmail` accepts only addresses ending in
`@ulab.edu.bd` (so `@ulab.edu`, `notulab.edu.bd` and lookalike domains fail). It
deliberately does **not** claim to know whether one mailbox exists; the emailed
code is the proof of ownership.

**`lib/saveMedia.ts`** — Save a photo the app already holds.
*Why:* "Save photo" must work in the browser build and on phones.
*How:* On web it downloads the file through a temporary object URL; on native it
asks for media-library permission and writes the cache file into a "Ugo!" album.
Remote or data URIs are refused because the media library can only write local
files.

**`lib/profile.ts`** — Load the signed-in person's profile.
*Why:* Login tells you *who* someone is; the profile tells you their name, roll
and photo.
*How:* Fetches the profile row and considers it "complete" only when first and
last name exist. A failed fetch is stored as an error so the front door can show
Retry instead of silently dumping the user into a broken app.

**`lib/time.ts`** — Human-friendly times.
*Why:* "3 min ago" is friendlier than a timestamp.
*How:* `timeAgo()` converts a date into "just now / 5 min ago / 2 hr ago / date";
`clockTime()` gives `14:05` for chat bubbles.

---

### 4.7 `config/` and `constants/` — the dials

**`config/app.config.ts`** — Product timings and limits.
*Why:* These numbers are business decisions, not code. They should be easy to
find and change.
*How:* Request expiry (10 minutes), Moment maximum lifetime (24 hours; each
moment can be set to 1–24), story timing (5 s photo, 15 s video max),
notification categories, GPS publish interval (2.5 s), marker animation interval,
image max size (1280 px) and quality (0.7).

**`config/pricing.config.ts`** — The fare recipe numbers.
*Why:* Fares change; the formula should not.
*How:* Bike ৳19 per km, car ৳20 per km per seat, 4 seats = full car, parcels ৳14 per
km, rounding **down** to ৳5, the platform-charge tiers (৳2 under ৳50, ৳4 under ৳100,
৳5 from ৳100) and the reminder threshold (10 unpaid rides).

**`config/pricing.ts`** — The fare calculator.
*Why:* One place must own the maths so the app and the receipt never disagree.
*How:* `bikeFare` = km × ৳19, floored to ৳5. `carFare(km, seats)` = km × ৳20 ×
seats, floored to ৳5 (`carSeatFare` is seats = 1, `fullCarFare` is seats = 4).
`parcelFare` = km × ৳14, floored. `platformChargeFor(fare)` returns the tier
charge. `quote(distanceKm)` returns the bike, per-seat and full-car prices together.
Flooring is deliberate: 76.5 → 75, 90.5 → 90, 81.5 → 80 — the customer is never
rounded up.

**`config/constants.ts`** — Location constants.
*Why:* The app needs a campus point and a Dhaka boundary.
*How:* Holds the ULAB campus coordinates (marked TODO — needs confirming in
`ASSUMPTIONS.md`), the Dhaka bounding box, a default zoom, and `isInsideDhaka()`.
*Note:* `lib/dhaka.ts` now holds the version actually used by the map. **No file
imports `config/constants.ts`** — it is an older, unused duplicate. It is safe to
delete once you have confirmed nothing needs its `isInsideDhaka` helper.

**`constants/theme.ts`** — The visual design system.
*Why:* Colours, spacing, corner roundness and shadows must be identical across
hundreds of elements.
*How:* Defines the brand colours (yellow, sky blue), the royal-blue primary
family, status colours (success/warning/danger), text colours, borders, map
colours, gradients, a spacing scale (4/8/12/16/24/32), corner radii, text sizes
and two shadow presets.

---

### 4.8 `i18n/` — English and বাংলা

**`i18n/index.ts`** — The language engine.
*Why:* Every visible word must exist in both languages, and the choice must
survive closing the app.
*How:* Loads the two word lists, guesses the phone's language on first launch,
saves the user's choice, and provides `useT()` — a function screens call like
`t("settings.title")` to get the right word.

**`i18n/en.json`** — Every English phrase, grouped by area (auth, onboarding,
tabs, ride, chat, community, search, settings…).

**`i18n/bn.json`** — The same phrases in Bangla. **Important:** the two files must
have the same keys. If you add a key to `en.json` and forget `bn.json`, English
text will appear inside the Bangla app.

---

### 4.9 `supabase/` — the permanent database (live mode only)

Supabase is a hosted database + login service + file storage, built on PostgreSQL.
These SQL files are the instructions for building it. Run them **in order**:
`0001` → `0002` → `0003` → `0004` → `storage.sql`.

**`supabase/migrations/0001_init.sql`** — The foundation.
*Why:* Creates the original tables: profiles, verifications, providers, vehicles,
rides, passengers, price offers, parcels, ledger, ratings, Moments, Moment views,
conversations, members, messages, posts, likes, comments, reports, blocks,
notifications, app config and admin roles.
*How:* Defines each table, then switches on **Row Level Security (RLS)** — the
rulebook that decides which signed-in person may read or change which row — and
writes policies such as "everyone can read public profile fields; only you can
edit your own profile" and "verification files are visible only to their owner and
admins".

**`supabase/migrations/0002_fixes.sql`** — Patches for a database created before
the fixes.
*Why:* Real bugs were found: chats could not be created (missing insert policy),
and messages could be inserted by non-members.
*How:* Adds the missing policies, adds owner update/delete policies for Moments,
posts, avatars and private ID/selfie files, and locks down the signup helper's
search path (a hardening measure against search-path attacks).

**`supabase/migrations/0003_community.sql`** — Requests, Moments, feed,
notifications, chat.
*Why:* The community half of the app needs server-side rules, not client trust.
*How:* Creates the `requests`, `moments`, `moment_views`, `posts`,
`post_likes`, `post_comments`, `notifications`, `user_settings`, `conversations`,
`conversation_members` and `messages` tables; enables RLS with tight policies
(e.g. notifications are readable only by their recipient; chat messages only by
members). It also adds the important server logic:
- **Fan-out triggers** — inserting a request/post/Moment automatically creates
  notifications for other people, even if the author's app is closed.
- **`accept_request`** — an atomic "first accept wins" function; two people
  tapping at once cannot both win.
- **`expire_open_requests`** — a scheduled cleanup for the 10-minute expiry.
- **Realtime** — publishes changes so apps update live.

**`supabase/migrations/0004_search.sql`** — Fast people search.
*Why:* Searching a large student body by several fields needs an index or it
becomes slow.
*How:* Adds the required `phone` and `address` columns, a unique index on
non-empty phone numbers, trigram indexes for fast partial text matching, and a
`search_people(q, max_rows)` function that searches all the fields, ranks exact
roll/phone matches first, and returns at most 50 rows. It is `security invoker`,
so the caller's own permissions and RLS still apply — it cannot be used to bypass
privacy rules.

**`supabase/migrations/0005_blocking.sql`** — The block list table.
*Why:* "Block" must be enforced by the database, not just hidden in the app.
*How:* Creates a `blocks` table (blocker, blocked, when), turns on row-level
security, and lets each person read, add and remove only their own block rows.
Chat and message rules then use it in both directions.

**`supabase/storage.sql`** — File storage rules.
*Why:* Profile photos are public; student ID cards and selfies are sensitive.
*How:* Creates three buckets:
- `avatars` — public read; only the owner can upload into their own folder.
- `id-cards` — private; only the owner and admins can read.
- `selfies` — private; only the owner and admins can read.
Upload paths must start with the user's ID, which is enforced by the policies.

**`supabase/seed.sql`** — Optional starter data.
*Why:* Gives a fresh database a sensible starting price configuration.
*How:* Inserts one `app_config` row containing the fare recipe. It deliberately
does not create fake users, because users belong in Supabase's authentication
system.

---

### 4.10 `assets/` — pictures

**`assets/ugo-icon.png`** — The square app icon (home screen).
**`assets/ugo-adaptive-icon.png`** — The Android adaptive icon foreground layer
(Android masks it into circles/squircles).
**`assets/ugo-splash.png`** — Legacy splash artwork, no longer referenced. The
start-up animation now draws the ULAB GO! wordmark itself
(`components/SplashScreen.tsx` on native, `public/index.html` on web) over a
plain `#0B1220` native splash configured in `app.json`.
**`assets/ugo-favicon.png`** — The little icon in a browser tab.
**`assets/emoji-smile.png`** — The custom smile reaction used inside posts.
**`assets/icon.png`** — A placeholder image, currently only **1×1 pixel**.
**`assets/ulab-logo.jpg`** — Also a **1×1 pixel** placeholder.

> The two 1×1 placeholders are not used by the real app — they are only mentioned
> in the ignored duplicate `__tests__/app.json`. The real icons are the four
> `ugo-*` files above. Safe to delete (or replace) before publishing.

---

### 4.11 `__tests__/` — the automatic safety net

Tests are small programs that check the rules still behave correctly after a
change. Run them all with `npm test`.

**`__tests__/pricing.test.ts`** — 10 fare-engine checks: the rates live in the
config, floor rounding (76.5 → 75, 90.5 → 90, 81.5 → 80), bike ৳19/km, per-seat car
fares, full car = 4 seats, seat clamping, parcel pricing and the platform-charge
tiers.

**`__tests__/platform.test.ts`** — 8 platform-charge and admin checks: one charge per
completed ride (a duplicate completion does not double-bill), parcels exempt, the
10-unpaid-ride reminder notification, suspension blocking both booking and
accepting, admin-only list/suspend/mark-paid, per-member ride and earning totals,
admin messages opening a chat, and the admin being excluded from fan-out.

**`__tests__/tiles.test.ts`** — 15 checks that map coordinates convert to pixels
and back correctly at every zoom level, that tiles are chosen correctly, and that
the provider URLs are well-formed. This is what stops the map from drifting.

**`__tests__/search.test.ts`** — 10 checks that people search matches name, roll,
phone, email and address, that one-letter queries only match prefixes, that typo
queries (`nesrat`, `nasrut`) find `Nusrat`, that exact full-name/email queries
narrow to one account, that phone formats are normalised, and that
Google/OpenStreetMap responses are parsed correctly.

**`__tests__/email.test.ts`** — 5 checks that malformed addresses, Gmail addresses
and lookalike domains are rejected while `@ulab.edu.bd` addresses are accepted
case-insensitively.

**`__tests__/acceptance.test.ts`** — 26 checks of the whole ride lifecycle in demo
mode plus Moments: seeding (four students + admin) → create → first accept wins →
second accept is refused → notification and chat created → expiry → parcel rules →
car seat/full-car pricing; custom 1–24h Moment lifetimes (with clamping), seen
state, expiry, and caption/text-colour edits. This is the "does the app still make
sense" test.

**`__tests__/.gitignore`, `__tests__/.env.example`** — Small local conveniences
left from the test setup. Safe.

**Ignored leftovers** — `__tests__/app.json`, `__tests__/babel.config.js`,
`__tests__/tsconfig.json`, `__tests__/package-lock.json`, `__tests__/node_modules`
and `__tests__/package.json.bak` are duplicate scaffolding created inside the test
folder. The real configs live at the project root. They are ignored by Git so the
repository stays clean; you may delete them from disk whenever you like.

---

## Part 5 — The two ways the app can run

This is the single most important thing to understand before updating anything.

### Demo mode (no keys)

- Triggered when `.env` has no Supabase URL/key.
- **Everything** — accounts, rides, chats, posts, Moments, likes — is stored in
  the browser or phone's local storage.
- Any **`@ulab.edu.bd`** email plus code `123456` works (nothing is emailed), or
  use the one-tap demo students (or the admin).
- Demo data never leaves the device. Two different phones do **not** see each
  other's data.
- Perfect for: demos, UI work, testing on a plane, showing investors.
- Not for: real students. There is no password, no real identity check, and
  clearing browser data erases everything.

### Live mode (Supabase keys present)

- The app connects to a real PostgreSQL database with real email login.
- Row Level Security decides who can read and write what.
- Notifications and "first accept wins" happen on the server, so they work even
  when the other person's app is closed.
- Files go to three storage buckets with different privacy levels.
- Requires the four SQL steps in `supabase/` and correctly restricted API keys.

### Which mode am I in?

- Settings → About, or simply: if you can log in with `123456` from any made-up
  email, you are in demo mode.
- The code decides in `lib/supabase.ts`: a URL starting with `https://` plus a
  key longer than 20 characters means live mode.

> **Important nuance:** ride/chat/community actions always go through the demo
> engine (`lib/backend.ts`). Profile creation and login go to Supabase when
> configured. This means the **database schema is ready** for the production data
> layer, but the screens currently read demo data even in live mode. Treat the
> current build as a complete, polished front-end with a production-ready
> database design, not yet as a fully connected production app.

---

## Part 6 — What happens when you do something

### "I sign in for the first time"

1. `login.tsx` checks the address shape and that it ends with `@ulab.edu.bd`,
   then asks Supabase to send the code automatically (demo: nothing is emailed,
   code `123456`). A non-ULAB address stops here with a clear message.
2. `otp.tsx` verifies the code and stores a session.
3. `_layout.tsx` hears "signed in", loads the profile, finds none, and redirects
   to onboarding.
4. You complete eight steps; each one writes into `onboardingStore`.
5. `StepDone.tsx` validates the phone/address, uploads the avatar, writes the
   profile row, and the front door sends you to the tabs.
6. `dataStore` loads all feeds and starts listening for changes.

### "I request a ride"

1. Home or Ride Share opens `BookingSheet`.
2. You pick bike/car/parcel, a pickup and a destination; for a car you also pick
   1–4 seats.
3. `lib/dhaka.ts` estimates distance and duration; `config/pricing.ts` turns that
   into a floor-rounded fare and a platform charge.
4. The sheet also asks the backend for your unpaid-charge summary, so the reminder
   banner appears before you confirm.
5. Confirm calls `backend.createRequest` (refused if the account is suspended).
6. The request is saved with status **open**, the seat count and an expiry 10
   minutes away.
7. The feed updates everywhere, and the request detail screen shows the searching
   pulse.

### "My ride finishes"

1. The acceptor advances the request to **completed**.
2. On that transition the backend writes one platform charge for the passenger
   (`platformChargeFor(fare)`; parcels are exempt) and refuses to add it twice.
3. Every 10 unpaid rides, a system notification asks the passenger to settle up.
4. The admin console shows the new due amount; **Mark paid** clears it, and
   **Block** prevents further booking and accepting until unblocked.

### "Someone else accepts my request"

1. They tap **Accept** on `RequestCard` or the detail screen.
2. The backend performs an atomic check-and-set: if the request is still open it
   becomes **taken** and records the acceptor. If not, the second person is told
   it is already taken.
3. A notification is created for the requester.
4. A 1:1 conversation is created between the two people.
5. Both apps refresh through the change event and now show the live map, vehicle
   details, chat and call buttons.

### "I send a photo in chat"

1. `chat/[id].tsx` opens the photo library.
2. `ImageCropper` lets you pick a frame shape, pinch/drag the picture, and zoom;
   the result is a new smaller file.
3. The message is saved with an attachment kind and path.
4. The other person's app receives the change event and renders it with the same
   bubble component.

### "I search for 'Mirpur 10'"

1. `search.tsx` waits for 2+ characters.
2. The Places tab asks `lib/places.ts`.
3. With a Google key: autocomplete biased to Dhaka. Without: OpenStreetMap plus
   the built-in list.
4. Selecting a result fetches exact coordinates.
5. **Use as destination** writes into `bookingIntentStore`, goes back to Home,
   and Home opens the booking sheet with the destination and fare already filled.

---

## Part 7 — Security, safety and assurance, in plain language

You asked for security checks and "safe and assurance" checks. Here is the honest
picture: what is already protected, what is not, and what to verify before real
students use it.

### 7.1 What is already done well

| Protection | Where | What it means |
| --- | --- | --- |
| Secrets are not in Git | `.gitignore` | `.env` is ignored, so database and Google keys never enter the repository history. |
| No hardcoded keys | whole project | A scan found no service-role keys, Google keys or tokens pasted into source files. |
| Public vs. private files | `supabase/storage.sql` | Profile photos are public; student IDs and selfies are private, readable only by the owner and admins. |
| Database rules, not app rules | all migrations | RLS means a malicious user cannot edit someone else's profile, read someone else's notifications, or read a private chat even if they modify the app. |
| First-accept-wins is server-side | `0003_community.sql` | Two people cannot both win a ride, even with a hacked client. |
| Search cannot bypass privacy | `0004_search.sql` | The search function runs with the caller's permissions (`security invoker`), so RLS still applies. |
| Strong signup password replacement | OTP login | No reusable password to steal; a short-lived code is emailed. |
| Private local data in demo | `demoClient.ts` / `demoBackend.ts` | Demo data stays on the device. |
| Phone validation | `lib/phone.ts` | Prevents junk and malformed contacts at signup. |
| Defence in depth on uploads | storage policies | Upload paths must begin with the user's own ID, so one user cannot overwrite another's file. |

### 7.2 What still needs attention (real risks)

**1. Phone numbers and addresses are visible to every signed-in user.**
The `profiles` table has a read policy of `using (true)` and
`search_people` returns full profile rows — so depending on the database's
default grants, anonymous visitors may read them too, not just signed-in
students. `ASSUMPTIONS.md` says phone numbers
should be masked unless a trip is active — **that masking is not implemented
yet.** Before real students join, decide one of:
- return only name/roll/photo from people search, and reveal phone/address only
  to a confirmed trip partner, or
- keep full profiles but remove address from search results and hide phone behind
  an explicit "show contact" action that logs who viewed it.

This is the single most important privacy decision to make.

**2. `EXPO_PUBLIC_*` values are not secret.**
Anything named `EXPO_PUBLIC_` is baked into the downloadable app. That is fine for
the Supabase **anon** key *because* RLS protects the data, and for the Google key
only if it is restricted. It is **never** fine for the Supabase **service-role**
key. That key must live only on a server.
- Restrict the Google key to the Places API (New) and to your Android
  package/iOS bundle ID (`bd.edu.ulab.ugo`) and web referrers.
- Set a daily quota/billing cap on Google.
- Never put `SUPABASE_SERVICE_ROLE_KEY` in `.env` for the app.

**3. The mock face check does not verify anyone.**
`MockFaceVerificationProvider` always returns `pending`. Anyone can upload any ID
picture. Until a real provider is connected and an admin review screen exists,
"verified student" means nothing. Treat the badge as decorative.

**4. The call screen is not a real call.**
`app/call/[id].tsx` shows a camera preview and a timer. No audio or video leaves
the device. Do not advertise calling until a real service (WebRTC, LiveKit,
Agora…) is connected.

**5. Demo mode is not secure and must never hold real data.**
There is no password check (any `@ulab.edu.bd` email + `123456`), and everything
is stored in plain device storage. If a demo build is left online, anyone can sign in as a demo
student — including the demo admin. Keep demo builds off the public internet, or
clearly label them.

**5a. The admin console and platform charges are client-side in this build.**
`is_admin`, suspension and the charge ledger live in the demo backend, so a
determined user could edit local storage. The checks stop accidental abuse and
prove the flow, not a hostile one. For real money, the charge write, the suspension
and every admin action must run behind server-side checks (RLS + a security-definer
function that verifies the caller's admin role) before launch.

**6. The database may not match the code yet.**
The migrations describe the intended production schema. Because the backend layer
still reads demo data, a "live" build has not been exercised against the real
tables end-to-end. Before launch, run the four SQL files on a staging project and
walk through signup → request → accept → chat with two real devices.

**7. Android/iOS signing keys and `eas.json`.**
Keystores (`*.jks`, `*.p12`, `*.key`) are ignored, which is correct. Back them up
somewhere private (a password manager or secure vault), because losing them means
you cannot publish updates to the same store listing.

**8. Small housekeeping risks.**
- `assets/icon.png` and `assets/ulab-logo.jpg` are 1×1 placeholders.
- `config/constants.ts` duplicates Dhaka constants now living in `lib/dhaka.ts`.
- `__tests__` contains duplicate scaffolding (ignored by Git).
- `ASSUMPTIONS.md` contains a TODO for the exact ULAB campus coordinates.

None of these are security holes, but they are exactly the kind of thing that
confuses a future maintainer.

### 7.3 The four checks to run before every release

1. **Secrets check** — `git status` shows no `.env`; run the search commands in
   `SECURITY-CHECKLIST.md`.
2. **Rules check** — sign in as two different test users and confirm neither can
   read the other's notifications or chats, and that a second Accept is refused.
3. **Privacy check** — search a person and confirm what is exposed matches the
   decision you made in risk #1.
4. **Build check** — `npm run typecheck`, `npm run lint`, `npm test`,
   `npm run export:web` all pass.

`SECURITY-CHECKLIST.md` turns these into a tick-box list.

---

## Part 8 — Updating the app safely (Git for non-coders)

Git is a time machine for your files. Every time you finish a piece of work, you
"commit" a snapshot with a short message. You can then compare, undo, or go back
to any snapshot.

The repository has now been created in this folder with a first commit.

### The everyday loop

```bash
git status                     # what changed?
git diff                       # show the actual changes
git add <file>                 # choose the files to save
git commit -m "what I changed" # save the snapshot
```

### Before you start any update

```bash
git status                     # must be clean, or commit/stash first
```

### If something goes wrong

```bash
git log --oneline              # list snapshots
git diff <snapshot>            # compare with an old snapshot
git restore <file>             # throw away changes to one file
```

`git restore` is destructive — it discards uncommitted work in that file. When in
doubt, commit first, then experiment.

### Rules of thumb

- **One change per commit.** "Add voice notes" is a good commit; "fix everything"
  is not.
- **Never commit `.env`.** The ignore file already protects you.
- **Run the four checks before committing** (typecheck, lint, test, export).
- **Do not commit `node_modules`, `dist`, or `.expo`.** Already ignored.
- **Adding a new dependency?** Commit `package.json` **and** `package-lock.json`
  together so everyone installs the same versions.
- **If you ever paste a key by accident**, do not just delete the line and
  commit — it stays in history. Rotate (regenerate) the key immediately and, if
  the repo was ever pushed, clean the history.

### What is in the first commit

All source code, config, SQL, tests, assets and documentation. It excludes your
private `.env`, installed libraries, build output, caches and the test-harness
duplicates.

---

## Part 9 — Small dictionary

| Word | Plain meaning |
| --- | --- |
| **Expo** | The toolkit that builds one codebase into iPhone, Android and web apps. |
| **React Native** | The system that lets JavaScript draw real phone screens. |
| **Component** | A reusable piece of screen (button, card, map). |
| **Hook** | A function whose name starts with `use` that lets a component use shared state. |
| **Store** | A shared notebook of data that many screens read. |
| **Backend** | The part that stores data and enforces rules, away from the screen. |
| **Supabase** | A hosted database + login + file storage service built on PostgreSQL. |
| **PostgreSQL / SQL** | A powerful database and the language used to give it instructions. |
| **Migration** | A numbered SQL file that upgrades the database schema. |
| **RLS (Row Level Security)** | A database rule saying exactly who may read or change each row. |
| **Policy** | One such rule (e.g. "you may update only your own profile"). |
| **RPC** | Calling a function that lives in the database (e.g. `accept_request`). |
| **Trigger** | Code the database runs automatically when a row is inserted. |
| **Realtime** | Live updates pushed to the app when data changes. |
| **OTP** | One-Time Password — the 6-digit code sent to your email. |
| **TypeScript** | JavaScript with labels that let the computer catch mistakes early. |
| **Lint** | Automatic style and bug checking. |
| **Git / commit** | The time machine for files; a commit is one saved snapshot. |
| **Tile** | One small square image of a map; the map is a jigsaw of tiles. |
| **Geocoding** | Turning an address into coordinates; reverse geocoding does the opposite. |
| **Demo mode** | Running entirely on the device with fake data. |
| **Live mode** | Running against the real database. |
| **PII** | Personally Identifiable Information — phone, address, student ID, face. |

---

## Part 10 — Putting it in front of people (launch)

The full runbook is in **`LAUNCH.md`**. In one paragraph: run it in the browser
with `npm run web`; make the uploadable website with `npm run export:web` (the
folder `dist/`); make the Play Store file with `eas build --profile production
--platform android`, which needs a free Expo account, a Google Play Console
account ($25 once) and a Supabase project for the real environment. Before every
build run `npm run release:check`, a script that reads the config and lists
anything the stores would reject — missing icon, missing version code, an empty
`.env`, or the app still being on the demo backend.

The one thing that is **not** ours to switch on: the real multi-user server. Part
5 of `LAUNCH.md` explains that every ride, chat and post is currently stored on
the phone (`lib/demoBackend.ts`), what that means for a store listing, and the six
steps to connect `lib/backend.ts` to Supabase.

---

### Where to look next

- **"How do I run it?"** → `README.md`
- **"Why does it behave this way?"** → `ASSUMPTIONS.md`
- **"Is it safe to release?"** → `SECURITY-CHECKLIST.md`
- **"How do I publish it?"** → `LAUNCH.md`
- **"What does this file do?"** → this document
