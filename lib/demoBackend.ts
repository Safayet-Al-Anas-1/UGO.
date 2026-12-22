import AsyncStorage from "@react-native-async-storage/async-storage";
import { APP_CONFIG } from "@/config/app.config";
import { bikeFare, carFare, parcelFare, platformChargeFor, clampSeats, PRICING } from "@/config/pricing";
import { estimateRoute, routePath, type LatLng } from "./dhaka";
import { RIDE_SAFETY } from "@/config/safety";
import { accuracyOk } from "@/config/safety";
import { evaluateDeviation, isSharingStatus } from "./rideSafety";
import { hashPassword, makeSalt } from "./password";
import type {
  AdminFlaggedRide,
  AdminRideSummary,
  AdminUserSummary,
  AppNotification,
  Block,
  CommentLike,
  Conversation,
  ConversationMember,
  Follow,
  MediaKind,
  Message,
  MessageAttachmentKind,
  MessageReplyContext,
  Moment,
  MomentView,
  MomentVisibility,
  NotificationCategory,
  ParcelDetails,
  PlatformCharge,
  PlatformSummary,
  Post,
  PostComment,
  PostLike,
  Profile,
  RatingResult,
  ReactionType,
  RideLivePosition,
  RideLocationTrail,
  RideLocationPing,
  RideRating,
  RideRole,
  RideSafetyEvent,
  RideSafetyKind,
  RideSafetyResponse,
  RideRequest,
  ServiceType,
  UserSettings,
  Verification,
  VerificationStatus,
} from "./types";

// Shares the same persisted store as the demo auth client so profiles stay in sync.
const TABLES_KEY = "ugo.demo.tables";
const SEED_FLAG = "ugo.demo.seeded.v2";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
// A mutation event can carry the single ride it changed, so subscribers patch that
// one row instead of refetching every table.
export type BackendEvent = { scope: string; request?: RideRequest };
type Listener = (e: BackendEvent) => void;

const listeners = new Set<Listener>();
let counter = 0;
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${(counter++).toString(36)}`;
const now = () => new Date().toISOString();
const minutesFromNow = (m: number) => new Date(Date.now() + m * 60000).toISOString();

async function readTables(): Promise<Tables> {
  const raw = await AsyncStorage.getItem(TABLES_KEY);
  return raw ? (JSON.parse(raw) as Tables) : {};
}
async function writeTables(t: Tables) {
  await AsyncStorage.setItem(TABLES_KEY, JSON.stringify(t));
}

const DB_TRACE = typeof __DEV__ !== "undefined" && __DEV__;

// Serialize all read-modify-write operations so accept/fan-out are atomic in-process.
let chain: Promise<unknown> = Promise.resolve();
function withDb<T>(fn: (t: Tables) => T | Promise<T>, scope = "all", requestId?: string): Promise<T> {
  const run = chain.then(async () => {
    const t0 = Date.now();
    const t = await readTables();
    const t1 = Date.now();
    const result = await fn(t);
    const t2 = Date.now();
    await writeTables(t);
    const t3 = Date.now();
    const request = requestId
      ? arr<RideRequest>(t, "requests").find((r) => r.id === requestId)
      : undefined;
    listeners.forEach((l) => l({ scope, request }));
    if (DB_TRACE && requestId) {
      // eslint-disable-next-line no-console
      console.log(`[ugo:db] ${scope} read=${t1 - t0}ms mutate=${t2 - t1}ms write=${t3 - t2}ms notify=${Date.now() - t3}ms`);
    }
    return result;
  });
  chain = run.catch(() => undefined);
  return run;
}

const arr = <T>(t: Tables, key: string): T[] => (t[key] ?? []) as T[];

// Blocks are symmetric for contact: either side blocking stops messaging.
function pairBlocked(t: Tables, a: string, b: string): boolean {
  return arr<Block>(t, "blocks").some(
    (x) => (x.blocker_id === a && x.blocked_id === b) || (x.blocker_id === b && x.blocked_id === a),
  );
}

export type DemoMember = {
  email: string;
  id: string;
  first_name: string;
  last_name: string;
  university_id: string;
  phone: string;  rating: number;
  vehicle: string;
  hue: number;
  home: LatLng;
  is_admin?: boolean;
};

export const DEMO_MEMBERS: DemoMember[] = [
  { email: "ayesha@ulab.demo", id: "demo-ayesha@ulab.demo", first_name: "Ayesha", last_name: "Rahman", university_id: "211014201", phone: "+8801711002201", rating: 4.9, vehicle: "Honda Civic · Silver", hue: 210, home: { lat: 23.7806, lng: 90.4142 } },
  { email: "rafi@ulab.demo", id: "demo-rafi@ulab.demo", first_name: "Rafi", last_name: "Hasan", university_id: "211014202", phone: "+8801711002202", rating: 4.8, vehicle: "Yamaha FZ · Blue", hue: 28, home: { lat: 23.7561, lng: 90.3742 } },
  { email: "nusrat@ulab.demo", id: "demo-nusrat@ulab.demo", first_name: "Nusrat", last_name: "Jahan", university_id: "211014203", phone: "+8801711002203", rating: 4.7, vehicle: "Toyota Aqua · White", hue: 320, home: { lat: 23.8069, lng: 90.3687 } },
  { email: "tanvir@ulab.demo", id: "demo-tanvir@ulab.demo", first_name: "Tanvir", last_name: "Ahmed", university_id: "211014204", phone: "+8801711002204", rating: 4.6, vehicle: "Suzuki Gixxer · Black", hue: 150, home: { lat: 23.7925, lng: 90.4078 } },
];

// Operator account. It is not part of DEMO_MEMBERS so it never shows up in peer search,
// ride-share suggestions or notification fan-out.
export const DEMO_ADMIN: DemoMember = {
  email: "admin@ulab.demo",
  id: "demo-admin@ulab.demo",
  first_name: "Ugo",
  last_name: "Admin",
  university_id: "000000000",
  phone: "+8801700000000",  rating: 5,
  vehicle: "—",
  hue: 197,
  home: { lat: 23.8377, lng: 90.4492 },
  is_admin: true,
};

function memberProfile(m: DemoMember): Profile {
  return {
    id: m.id,
    first_name: m.first_name,
    middle_name: null,
    last_name: m.last_name,
    university_id: m.university_id,
    email: m.email,
    phone: m.phone,    avatar_path: null,
    rating: m.rating,
    is_provider: true,
    is_admin: m.is_admin ?? false,
    created_at: now(),
  };
}

// Demo tables seeded before phone existed keep working after an update.
const DEMO_PASSWORD = "ugo12345";
const DEMO_BIOS: Record<string, string> = {
  [DEMO_MEMBERS[0].id]: "CSE junior · library regular · always up for a ride share.",
  [DEMO_MEMBERS[1].id]: "BBA final year · bike rider · Dhaka mornings.",
  [DEMO_MEMBERS[2].id]: "EEE · campus shuttle survivor · chai enthusiast.",
  [DEMO_MEMBERS[3].id]: "Football club · Mirpur to campus daily.",
  [DEMO_ADMIN.id]: "Keeping ULAB GO! running for ULAB."
};
const SEED_POST_IMAGE = "https://images.unsplash.com/photo-1521587760476-6c12a4b040da?auto=format&fit=crop&w=640&q=70";

// Social graph, bios, credentials and one sample reply so the new profile/inbox
// screens have data on installs that were seeded before this feature existed.
async function backfillDemoSocial(): Promise<void> {
  const t = await readTables();
  let changed = false;
  const profiles = (t.profiles ?? []) as unknown as Profile[];
  for (const m of [...DEMO_MEMBERS, DEMO_ADMIN]) {
    const p = profiles.find((x) => x.id === m.id);
    if (p && !p.bio) { p.bio = DEMO_BIOS[m.id] ?? null; changed = true; }
  }

  const follows = (t.follows ??= []) as unknown as Follow[];
  for (const a of DEMO_MEMBERS) {
    for (const b of DEMO_MEMBERS) {
      if (a.id === b.id) continue;
      if (!follows.some((f) => f.follower_id === a.id && f.following_id === b.id)) {
        follows.push({ follower_id: a.id, following_id: b.id, created_at: now() });
        changed = true;
      }
    }
  }

  const credentials = (t.credentials ??= []);
  for (const m of [...DEMO_MEMBERS, DEMO_ADMIN]) {
    if (!credentials.some((c) => c.user_id === m.id)) {
      const salt = makeSalt();
      credentials.push({ user_id: m.id, salt, hash: hashPassword(DEMO_PASSWORD, salt), updated_at: now() });
      changed = true;
    }
  }

  const moments = (t.moments ?? []) as unknown as Moment[];
  const firstMoment = moments.find((m) => m.user_id === DEMO_MEMBERS[0].id);
  if (firstMoment) {
    const views = (t.moment_views ??= []) as unknown as MomentView[];
    if (!views.some((v) => v.moment_id === firstMoment.id && v.viewer_id === DEMO_MEMBERS[1].id)) {
      views.push({ moment_id: firstMoment.id, viewer_id: DEMO_MEMBERS[1].id, viewed_at: now(), reaction: "❤️" });
      changed = true;
    }
  }

  const posts = (t.posts ?? []) as unknown as Post[];
  const firstPost = posts.find((p) => p.user_id === DEMO_MEMBERS[0].id);
  if (firstPost) {
    if (!firstPost.image_paths?.length) { firstPost.image_paths = [SEED_POST_IMAGE]; changed = true; }
    const conversations = (t.conversations ?? []) as unknown as Conversation[];
    const members = (t.conversation_members ?? []) as unknown as ConversationMember[];
    const conv = conversations.find((c) => {
      const ids = members.filter((m) => m.conversation_id === c.id).map((m) => m.user_id);
      return ids.includes(DEMO_MEMBERS[0].id) && ids.includes(DEMO_MEMBERS[1].id);
    });
    if (conv) {
      const messages = (t.messages ??= []) as unknown as Message[];
      if (!messages.some((m) => m.reply_to_id === firstPost.id && m.reply_to_type === "post")) {
        messages.push({
          id: uid("msg"),
          conversation_id: conv.id,
          sender_id: DEMO_MEMBERS[1].id,
          text: "Is this the CSE305 group? Count me in!",
          image_path: null,
          reply_to_type: "post",
          reply_to_id: firstPost.id,
          reply_excerpt: firstPost.text.slice(0, 90),
          reply_thumb: firstPost.image_paths[0] ?? null,
          created_at: now(),
          read_by: [DEMO_MEMBERS[1].id],
        });
        changed = true;
      }
    }
  }

  if (changed) await writeTables(t);
}

async function backfillDemoContacts(): Promise<void> {
  const t = await readTables();
  const profiles = (t.profiles ?? []) as unknown as Profile[];
  let changed = false;
  for (const m of DEMO_MEMBERS) {
    const p = profiles.find((x) => x.id === m.id);
    if (!p) continue;
    if (!p.phone) { p.phone = m.phone; changed = true; }    if (!p.university_id || p.university_id.startsWith("ULAB-")) { p.university_id = m.university_id; changed = true; }
  }
  if (changed) await writeTables(t);
}

function settingsFor(t: Tables, userId: string): UserSettings {
  let s = arr<UserSettings>(t, "settings").find((x) => x.user_id === userId);
  if (!s) {
    s = { user_id: userId, muted: {} };
    (t.settings ??= []).push(s as unknown as Row);
  }
  return s;
}

// Backend-side fan-out: every other member gets an in-app notification unless muted.
// In production this same logic lives in a Postgres trigger / edge function.
function fanOut(
  t: Tables,
  actorId: string,
  category: NotificationCategory,
  build: (recipient: Profile) => Omit<AppNotification, "id" | "user_id" | "read" | "created_at">,
) {
  const profiles = arr<Profile>(t, "profiles");
  const notifications = (t.notifications ??= []);
  for (const p of profiles) {
    if (p.id === actorId) continue; // never notify the actor
    if (p.is_admin) continue; // the operator account does not get member alerts
    if (pairBlocked(t, actorId, p.id)) continue;
    const s = settingsFor(t, p.id);
    if (s.muted[category]) continue;
    const base = build(p);
    notifications.push({
      id: uid("ntf"),
      user_id: p.id,
      read: false,
      created_at: now(),
      ...base,
    } as unknown as Row);
  }
}

function sweepExpired(t: Tables) {
  const t0 = Date.now();
  for (const r of arr<RideRequest>(t, "requests")) {
    if (r.status === "open" && new Date(r.expires_at).getTime() < t0) r.status = "expired";
  }
  const moments = arr<Moment>(t, "moments").filter((m) => new Date(m.expires_at).getTime() > t0);
  t.moments = moments as unknown as Row[];
}

// Student ID images are sensitive: an approved review clears them immediately,
// and anything older than 30 days is cleared whether or not it was reviewed.
const ID_IMAGE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
function purgeIdImages(t: Tables) {
  const rows = (t.verifications ?? []) as unknown as Verification[];
  const cutoff = Date.now() - ID_IMAGE_TTL_MS;
  for (const row of rows) {
    const expired = new Date(row.created_at).getTime() < cutoff;
    if (row.status === "approved" || expired) {
      if (row.id_card_front_path) row.id_card_front_path = "";
      if (row.id_card_back_path) row.id_card_back_path = "";
    }
  }
}

function fareFor(service: ServiceType, distanceKm: number, seats = 1): number {
  if (service === "bike") return bikeFare(distanceKm);
  if (service === "parcel") return parcelFare(distanceKm);
  return carFare(distanceKm, seats);
}

export type CreateRequestInput = {
  service: ServiceType;
  pickup: LatLng;
  pickup_label: string;
  destination: LatLng;
  destination_label: string;
  parcel?: ParcelDetails | null;
  seats?: number;
};

class DemoBackend {
  private tripTimers = new Map<string, ReturnType<typeof setInterval>>();

  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  }

  async ensureSeeded(): Promise<void> {
    const flagged = await AsyncStorage.getItem(SEED_FLAG);
    await this.ensureDemoVerifications();
    if (flagged) {
      await backfillDemoContacts();
      await this.ensureAdminProfile();
      await backfillDemoSocial();
      return;
    }
    await withDb((t) => {
      const profiles = (t.profiles ??= []);
      for (const m of DEMO_MEMBERS) {
        if (!profiles.some((p) => (p as Profile).id === m.id)) profiles.push(memberProfile(m) as unknown as Row);
      }
      const requests = (t.requests ??= []);
      const seedReq = (service: ServiceType, requester: DemoMember, pickup: LatLng, pl: string, dest: LatLng, dl: string, parcel: ParcelDetails | null) => {
        const { distanceKm, durationMin } = estimateRoute(pickup, dest);
        requests.push({
          id: uid("req"),
          requester_id: requester.id,
          service,
          status: "open",
          pickup,
          pickup_label: pl,
          destination: dest,
          destination_label: dl,
          distance_km: distanceKm,
          duration_min: durationMin,
          fare: fareFor(service, distanceKm, 1),
          ...(service === "car" ? { seats: 1 } : {}),
          parcel,
          acceptor_id: null,
          acceptor_location: null,
          created_at: now(),
          expires_at: minutesFromNow(APP_CONFIG.requestExpiryMinutes),
          taken_at: null,
          completed_at: null,
        } as unknown as Row);
      };
      seedReq("car", DEMO_MEMBERS[0], { lat: 23.7806, lng: 90.4142 }, "Gulshan 1", { lat: 23.7646, lng: 90.3590 }, "ULAB Campus", null);
      seedReq("bike", DEMO_MEMBERS[1], { lat: 23.7561, lng: 90.3742 }, "Dhanmondi 27", { lat: 23.7786, lng: 90.4008 }, "Mohakhali", null);
      seedReq("parcel", DEMO_MEMBERS[2], { lat: 23.8069, lng: 90.3687 }, "Mirpur 10", { lat: 23.7516, lng: 90.3934 }, "Karwan Bazar", {
        receiver_name: "Imran Khan", receiver_phone: "+8801700000000", size: "small", weight_kg: 1.2, note: "Laptop charger — fragile", photo_path: null,
      });

      const moments = (t.moments ??= []);
      const seedMoment = (m: DemoMember, text: string, bg: string, caption: string, ageMin: number) => {
        moments.push({
          id: uid("mom"), user_id: m.id, media: "text", media_path: null, text, bg_color: bg, caption,
          created_at: new Date(Date.now() - ageMin * 60000).toISOString(),
          expires_at: new Date(Date.now() + (APP_CONFIG.momentExpiryHours * 60 - ageMin) * 60000).toISOString(),
        } as unknown as Row);
      };
      seedMoment(DEMO_MEMBERS[0], "Library seats free on level 3 right now 📚", "#1E56C8", "Study spot check", 12);
      seedMoment(DEMO_MEMBERS[1], "Anyone heading to Dhanmondi after 5pm? Splitting a ride.", "#F5B921", "Ride share", 40);
      seedMoment(DEMO_MEMBERS[2], "Lost my water bottle near cafeteria — pink cap 🙏", "#E0529C", "Help!", 90);
      seedMoment(DEMO_MEMBERS[3], "Match day! ULAB vs NSU, football ground 4pm ⚽", "#16A34A", "Campus life", 150);

      const posts = (t.posts ??= []);
      const seedPost = (m: DemoMember, text: string, ageMin: number) => {
        posts.push({ id: uid("post"), user_id: m.id, text, image_paths: [], created_at: new Date(Date.now() - ageMin * 60000).toISOString() } as unknown as Row);
      };
      seedPost(DEMO_MEMBERS[0], "Starting a study group for CSE305 algorithms — meeting at the library tomorrow 3pm. Drop a comment if you're in! 📖", 25);
      seedPost(DEMO_MEMBERS[3], "Selling my barely-used scientific calculator (Casio fx-991EX). Perfect for engineering math. DM me, campus pickup only.", 70);
      seedPost(DEMO_MEMBERS[2], "The cafeteria finally added fuad's tea stall style milk tea. 10/10. You're welcome. ☕", 130);
      seedPost(DEMO_MEMBERS[1], "Reminder: campus shuttle leaves Mohakhali at 8:15 sharp. Don't be the person chasing it down the road 🚌", 200);
      const likes = (t.post_likes ??= []);
      const postsArr = posts as unknown as Post[];
      if (postsArr[0]) {
        likes.push({ post_id: postsArr[0].id, user_id: DEMO_MEMBERS[1].id, type: "love" } as Row);
        likes.push({ post_id: postsArr[0].id, user_id: DEMO_MEMBERS[2].id, type: "haha" } as Row);
      }
      const comments = (t.post_comments ??= []);
      if (postsArr[0]) {
        const rootCommentId = uid("cmt");
        comments.push({ id: rootCommentId, post_id: postsArr[0].id, user_id: DEMO_MEMBERS[3].id, text: "Count me in!", parent_id: null, created_at: now() } as Row);
        comments.push({ id: uid("cmt"), post_id: postsArr[0].id, user_id: DEMO_MEMBERS[2].id, text: "Same! See you at 3.", parent_id: rootCommentId, created_at: now() } as Row);
        (t.comment_likes ??= []).push({ comment_id: rootCommentId, user_id: DEMO_MEMBERS[1].id, type: "like" } as Row);
      }

      // A seeded conversation so Chat is populated for demo members.
      const conversations = (t.conversations ??= []);
      const members = (t.conversation_members ??= []);
      const messages = (t.messages ??= []);
      const convId = uid("conv");
      conversations.push({ id: convId, request_id: null, created_by: DEMO_MEMBERS[0].id, created_at: now(), is_group: false, title: null } as Row);
      members.push({ conversation_id: convId, user_id: DEMO_MEMBERS[0].id } as Row);
      members.push({ conversation_id: convId, user_id: DEMO_MEMBERS[1].id } as Row);
      messages.push({ id: uid("msg"), conversation_id: convId, sender_id: DEMO_MEMBERS[0].id, text: "Hey! Are you going to campus tomorrow?", image_path: null, created_at: new Date(Date.now() - 3600000).toISOString(), read_by: [DEMO_MEMBERS[0].id, DEMO_MEMBERS[1].id] } as Row);
      messages.push({ id: uid("msg"), conversation_id: convId, sender_id: DEMO_MEMBERS[1].id, text: "Yes! Want to share a ride from Dhanmondi?", image_path: null, created_at: new Date(Date.now() - 3000000).toISOString(), read_by: [DEMO_MEMBERS[1].id] } as Row);

      // Welcome notification for each demo member.
      const notifications = (t.notifications ??= []);
      for (const m of DEMO_MEMBERS) {
        notifications.push({ id: uid("ntf"), user_id: m.id, actor_id: m.id, category: "system", text: "Welcome to ULAB GO! Share rides, send parcels, belong.", target_type: "post", target_id: postsArr[0]?.id ?? "", read: false, created_at: now() } as Row);
      }
    }, "all");
    await AsyncStorage.setItem(SEED_FLAG, "1");
    await this.ensureAdminProfile();
    await backfillDemoSocial();
  }

  // Runs on every boot, outside the v2 seed flag, so existing installs gain the operator
  // account without losing their own data.
  private async ensureAdminProfile(): Promise<void> {
    const snapshot = await readTables();
    const existing = arr<Profile>(snapshot, "profiles").find((p) => p.id === DEMO_ADMIN.id);
    if (existing?.is_admin) return;
    await withDb((t) => {
      const profiles = (t.profiles ??= []);
      const row = profiles.find((p) => (p as Profile).id === DEMO_ADMIN.id) as Profile | undefined;
      if (row) row.is_admin = true;
      else profiles.push(memberProfile(DEMO_ADMIN) as unknown as Row);
    }, "profiles");
  }

  // ---- Profiles ----
  async listProfiles(): Promise<Profile[]> {
    const t = await readTables();
    return arr<Profile>(t, "profiles");
  }
  async getProfile(id: string): Promise<Profile | null> {
    const t = await readTables();
    return arr<Profile>(t, "profiles").find((p) => p.id === id) ?? null;
  }

  async updateProfile(
    actorId: string,
    patch: {
      first_name?: string;
      last_name?: string;
      bio?: string | null;
      phone?: string;
      avatar_path?: string | null;
      emergency_contact_name?: string | null;
      emergency_contact_phone?: string | null;
    },
  ): Promise<Profile | null> {
    return withDb((t) => {
      const profile = arr<Profile>(t, "profiles").find((p) => p.id === actorId);
      if (!profile) return null;
      if (patch.first_name !== undefined) profile.first_name = patch.first_name.trim();
      if (patch.last_name !== undefined) profile.last_name = patch.last_name.trim();
      if (patch.bio !== undefined) profile.bio = patch.bio?.trim() || null;
      if (patch.phone !== undefined) profile.phone = patch.phone;
      if (patch.avatar_path !== undefined) profile.avatar_path = patch.avatar_path;
      if (patch.emergency_contact_name !== undefined) {
        profile.emergency_contact_name = patch.emergency_contact_name?.trim() || null;
      }
      if (patch.emergency_contact_phone !== undefined) {
        profile.emergency_contact_phone = (patch.emergency_contact_phone ?? "").trim() || null;
      }
      return profile;
    }, "profiles");
  }

  // ---- Student ID verification (front + back only, no selfie) ----
  // ID images live in the PRIVATE `id-cards` bucket and are only readable by the
  // owner and admins. They are purged when the review is approved and after 30
  // days at the latest, so a copy never lingers on the device or in the bucket.
  async getVerification(userId: string): Promise<Verification | null> {
    return withDb((t) => {
      purgeIdImages(t);
      return arr<Verification>(t, "verifications").find((v) => v.user_id === userId) ?? null;
    }, "verifications");
  }

  async submitVerification(
    actorId: string,
    input: { id_card_front_path: string; id_card_back_path: string },
  ): Promise<Verification> {
    return withDb((t) => {
      const rows = (t.verifications ??= []) as unknown as Verification[];
      const existing = rows.find((v) => v.user_id === actorId);
      if (existing) {
        existing.id_card_front_path = input.id_card_front_path;
        existing.id_card_back_path = input.id_card_back_path;
        existing.status = "pending";
        existing.reviewer_notes = null;
        existing.reviewed_at = null;
        existing.created_at = now();
        return existing;
      }
      const row: Verification = {
        id: uid("ver"),
        user_id: actorId,
        id_card_front_path: input.id_card_front_path,
        id_card_back_path: input.id_card_back_path,
        status: "pending",
        reviewer_notes: null,
        reviewed_at: null,
        created_at: now(),
      };
      rows.push(row);
      return row;
    }, "verifications");
  }

  async listVerifications(adminId: string): Promise<Verification[]> {
    return withDb((t) => {
      if (!this.isAdmin(t, adminId)) return [];
      purgeIdImages(t);
      return [...arr<Verification>(t, "verifications")].sort((a, b) => b.created_at.localeCompare(a.created_at));
    }, "verifications");
  }

  async reviewVerification(
    adminId: string,
    userId: string,
    status: Exclude<VerificationStatus, "pending">,
    reason?: string | null,
  ): Promise<boolean> {
    return withDb((t) => {
      if (!this.isAdmin(t, adminId)) return false;
      const row = arr<Verification>(t, "verifications").find((v) => v.user_id === userId);
      if (!row) return false;
      row.status = status;
      row.reviewer_notes = status === "rejected" ? (reason ?? "").trim() || null : null;
      row.reviewed_at = now();
      // Approved means the images have done their job — delete them right away.
      if (status === "approved") {
        row.id_card_front_path = "";
        row.id_card_back_path = "";
      }
      (t.notifications ??= []).push({
        id: uid("ntf"),
        user_id: userId,
        actor_id: adminId,
        category: "system",
        text:
          status === "approved"
            ? "Your ULAB student ID was approved. Welcome to ULAB GO!"
            : `Your student ID could not be verified${row.reviewer_notes ? `: ${row.reviewer_notes}` : "."} Please upload it again.`,
        target_type: "post",
        target_id: "",
        read: false,
        created_at: now(),
      } as Row);
      return true;
    }, "verifications");
  }

  async setPassword(actorId: string, password: string): Promise<void> {
    await withDb((t) => {
      const salt = makeSalt();
      const entry = { user_id: actorId, salt, hash: hashPassword(password, salt), updated_at: now() };
      const rows = (t.credentials ??= []);
      const i = rows.findIndex((r) => r.user_id === actorId);
      if (i >= 0) rows[i] = entry as Row;
      else rows.push(entry as Row);
    }, "profiles");
  }

  async hasPassword(actorId: string): Promise<boolean> {
    const t = await readTables();
    return arr<Row>(t, "credentials").some((r) => r.user_id === actorId);
  }

  async verifyPassword(actorId: string, password: string): Promise<boolean> {
    const t = await readTables();
    const entry = arr<Row>(t, "credentials").find((r) => r.user_id === actorId);
    if (!entry) return false;
    return entry.hash === hashPassword(password, String(entry.salt));
  }

  // Removes every row the account owns. Demo mode signs the user out afterwards.
  async deleteAccount(actorId: string, password?: string): Promise<boolean> {
    const snapshot = await readTables();
    const entry = arr<Row>(snapshot, "credentials").find((r) => r.user_id === actorId);
    if (entry && !password) return false;
    if (entry && entry.hash !== hashPassword(password ?? "", String(entry.salt))) return false;
    const ownedConversations = new Set(
      arr<ConversationMember>(snapshot, "conversation_members")
        .filter((m) => m.user_id === actorId)
        .map((m) => m.conversation_id),
    );
    const ownedPosts = new Set(arr<Post>(snapshot, "posts").filter((p) => p.user_id === actorId).map((p) => p.id));
    const ownedMoments = new Set(arr<Moment>(snapshot, "moments").filter((m) => m.user_id === actorId).map((m) => m.id));

    await withDb((t) => {
      t.profiles = arr<Profile>(t, "profiles").filter((p) => p.id !== actorId) as unknown as Row[];
      t.verifications = arr<Row>(t, "verifications").filter((v) => v.user_id !== actorId);
      t.requests = arr<RideRequest>(t, "requests").filter((r) => r.requester_id !== actorId && r.acceptor_id !== actorId) as unknown as Row[];
      t.moments = arr<Moment>(t, "moments").filter((m) => m.user_id !== actorId) as unknown as Row[];
      t.moment_views = arr<MomentView>(t, "moment_views").filter((v) => v.viewer_id !== actorId && !ownedMoments.has(v.moment_id)) as unknown as Row[];
      t.posts = arr<Post>(t, "posts").filter((p) => p.user_id !== actorId) as unknown as Row[];
      t.post_likes = arr<PostLike>(t, "post_likes").filter((l) => l.user_id !== actorId && !ownedPosts.has(l.post_id)) as unknown as Row[];
      const removedCommentIds = new Set(arr<PostComment>(t, "post_comments").filter((c) => c.user_id === actorId || ownedPosts.has(c.post_id)).map((c) => c.id));
      t.post_comments = arr<PostComment>(t, "post_comments").filter((c) => !removedCommentIds.has(c.id)) as unknown as Row[];
      t.comment_likes = arr<CommentLike>(t, "comment_likes").filter((l) => l.user_id !== actorId && !removedCommentIds.has(l.comment_id)) as unknown as Row[];
      t.blocks = arr<Block>(t, "blocks").filter((b) => b.blocker_id !== actorId && b.blocked_id !== actorId) as unknown as Row[];
      t.follows = arr<Follow>(t, "follows").filter((f) => f.follower_id !== actorId && f.following_id !== actorId) as unknown as Row[];
      t.notifications = arr<AppNotification>(t, "notifications").filter((n) => n.user_id !== actorId && n.actor_id !== actorId) as unknown as Row[];
      t.conversations = arr<Conversation>(t, "conversations").filter((c) => !ownedConversations.has(c.id)) as unknown as Row[];
      t.conversation_members = arr<ConversationMember>(t, "conversation_members").filter((m) => m.user_id !== actorId) as unknown as Row[];
      t.messages = arr<Message>(t, "messages").filter((m) => m.sender_id !== actorId && !ownedConversations.has(m.conversation_id)) as unknown as Row[];
      t.settings = arr<UserSettings>(t, "settings").filter((s) => s.user_id !== actorId) as unknown as Row[];
      t.platform_charges = arr<PlatformCharge>(t, "platform_charges").filter((c) => c.user_id !== actorId) as unknown as Row[];
      t.ride_ratings = arr<RideRating>(t, "ride_ratings").filter((r) => r.rater_id !== actorId && r.ratee_id !== actorId) as unknown as Row[];
      t.ride_locations = arr<RideLocationPing>(t, "ride_locations").filter((p) => p.user_id !== actorId) as unknown as Row[];
      t.credentials = arr<Row>(t, "credentials").filter((r) => r.user_id !== actorId);
    }, "all");
    return true;
  }

  // ---- Follows ----
  async followUser(actorId: string, targetId: string): Promise<void> {
    if (actorId === targetId) return;
    await withDb((t) => {
      const follows = arr<Follow>(t, "follows");
      if (!follows.some((f) => f.follower_id === actorId && f.following_id === targetId)) {
        (t.follows ??= []).push({ follower_id: actorId, following_id: targetId, created_at: now() } as Row);
      }
    }, "follows");
  }
  async unfollowUser(actorId: string, targetId: string): Promise<void> {
    await withDb((t) => {
      const follows = arr<Follow>(t, "follows");
      const i = follows.findIndex((f) => f.follower_id === actorId && f.following_id === targetId);
      if (i >= 0) follows.splice(i, 1);
    }, "follows");
  }
  async listFollows(): Promise<Follow[]> {
    const t = await readTables();
    return arr<Follow>(t, "follows");
  }

  // ---- Requests ----
  async listRequests(): Promise<RideRequest[]> {
    // Read-only on purpose: a query must not write the store or emit an event, or
    // each dataStore.refresh() would schedule the next refresh forever.
    const t = await readTables();
    sweepExpired(t);
    return [...arr<RideRequest>(t, "requests")].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async getRequest(id: string): Promise<RideRequest | null> {
    const t = await readTables();
    return arr<RideRequest>(t, "requests").find((r) => r.id === id) ?? null;
  }

  async createRequest(actorId: string, input: CreateRequestInput): Promise<RideRequest> {
    return withDb((t) => {
      const actor = arr<Profile>(t, "profiles").find((p) => p.id === actorId);
      const { distanceKm, durationMin } = estimateRoute(input.pickup, input.destination);
      const seats = input.service === "car" ? clampSeats(input.seats ?? 1) : null;
      const req: RideRequest = {
        id: uid("req"),
        requester_id: actorId,
        service: input.service,
        status: "open",
        pickup: input.pickup,
        pickup_label: input.pickup_label,
        destination: input.destination,
        destination_label: input.destination_label,
        distance_km: distanceKm,
        duration_min: durationMin,
        fare: fareFor(input.service, distanceKm, seats ?? 1),
        ...(seats ? { seats } : {}),
        parcel: input.parcel ?? null,
        acceptor_id: null,
        acceptor_location: null,
        created_at: now(),
        expires_at: minutesFromNow(APP_CONFIG.requestExpiryMinutes),
        taken_at: null,
        completed_at: null,
      };
      (t.requests ??= []).push(req as unknown as Row);
      const name = actor ? `${actor.first_name} ${actor.last_name}`.trim() : "A member";
      const cat: NotificationCategory = input.service === "parcel" ? "parcel" : "ride";
      const label = input.service === "parcel" ? "a parcel delivery" : seats && seats > 1 ? `a car ride for ${seats} seats` : `a ${input.service} ride`;
      fanOut(t, actorId, cat, () => ({
        actor_id: actorId,
        category: cat,
        text: `${name} requested ${label} · ${input.pickup_label} → ${input.destination_label}`,
        target_type: "request",
        target_id: req.id,
      }));
      return req;
    }, "requests");
  }

  // First accept wins — atomic compare-and-set on status='open'.
  async acceptRequest(actorId: string, requestId: string): Promise<{ ok: boolean; reason?: string; request?: RideRequest; conversationId?: string }> {
    return withDb((t) => {
      sweepExpired(t);
      const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
      if (!req) return { ok: false, reason: "missing" };
      const actorProfile = arr<Profile>(t, "profiles").find((p) => p.id === actorId);
      if (actorProfile?.suspended) return { ok: false, reason: "suspended" };
      if (req.requester_id === actorId) return { ok: false, reason: "own" };
      if (req.status === "expired") return { ok: false, reason: "expired" };
      if (req.status !== "open") return { ok: false, reason: "taken", request: req };
      // Only an ID-approved driver may take a ride (same rule as the SQL function).
      if (!this.isApprovedDriver(t, actorId)) return { ok: false, reason: "not_verified" };
      req.status = "taken";
      req.acceptor_id = actorId;
      req.taken_at = now();
      const acceptor = arr<Profile>(t, "profiles").find((p) => p.id === actorId);
      const member = DEMO_MEMBERS.find((m) => m.id === actorId);
      req.acceptor_location = member?.home ?? { lat: req.pickup.lat + 0.004, lng: req.pickup.lng + 0.004 };

      // Auto-create 1:1 chat between requester and acceptor.
      const convId = this.ensureConversation(t, req.id, req.requester_id, actorId);
      const acceptorName = acceptor ? `${acceptor.first_name} ${acceptor.last_name}`.trim() : "A member";
      (t.messages ??= []).push({
        id: uid("msg"), conversation_id: convId, sender_id: actorId,
        text: `Hi! I accepted your ${req.service === "parcel" ? "parcel" : "ride"} request. On my way 🚗`,
        image_path: null, created_at: now(), read_by: [actorId],
      } as Row);

      // Notify ONLY the requester that it was taken (others update via realtime UI, no push).
      (t.notifications ??= []).push({
        id: uid("ntf"), user_id: req.requester_id, actor_id: actorId, category: "request_taken",
        text: `${acceptorName} accepted your request`, target_type: "request", target_id: req.id, read: false, created_at: now(),
      } as Row);
      this.recordInitialPings(t, req);
      this.startTripSimulation(req.id);
      return { ok: true, request: req, conversationId: convId };
      // "+" also refreshes chat/notification lists; the ride itself is patched in place.
    }, "requests+chats", requestId);
  }

  // One round trip, idempotent: a second cancel of an already-cancelled request is a
  // success with no write and no event, so a double tap cannot double-apply.
  async cancelRequest(actorId: string, requestId: string): Promise<{ ok: boolean; rebroadcast?: boolean }> {
    const started = Date.now();
    const snapshot = await readTables();
    const before = arr<RideRequest>(snapshot, "requests").find((r) => r.id === requestId);
    if (!before) return { ok: false };
    if (before.requester_id !== actorId && before.acceptor_id !== actorId) return { ok: false };
    if (before.status === "cancelled") return { ok: true, rebroadcast: false };

    const result = await withDb((t) => {
      const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
      if (!req) return { ok: false };
      const isAcceptor = req.acceptor_id === actorId;
      const isRequester = req.requester_id === actorId;
      if (!isAcceptor && !isRequester) return { ok: false };
      if (req.status === "cancelled") return { ok: true, rebroadcast: false };
      this.stopTripSimulation(req.id);
      if (isAcceptor && (req.status === "taken" || req.status === "on_the_way")) {
        // Acceptor cancels → return to open and rebroadcast to everyone.
        req.status = "open";
        req.acceptor_id = null;
        req.acceptor_location = null;
        req.taken_at = null;
        req.expires_at = minutesFromNow(APP_CONFIG.requestExpiryMinutes);
        const actor = arr<Profile>(t, "profiles").find((p) => p.id === req.requester_id);
        const name = actor ? `${actor.first_name} ${actor.last_name}`.trim() : "A member";
        const cat: NotificationCategory = req.service === "parcel" ? "parcel" : "ride";
        fanOut(t, req.requester_id, cat, () => ({
          actor_id: req.requester_id, category: cat,
          text: `${name}'s request is available again · ${req.pickup_label} → ${req.destination_label}`,
          target_type: "request", target_id: req.id,
        }));
        return { ok: true, rebroadcast: true };
      }
      if (!["open", "taken", "on_the_way", "in_progress", "picked_up"].includes(req.status)) return { ok: false };
      req.status = "cancelled";
      this.clearLiveData(t, req.id);
      return { ok: true };
    }, "requests", requestId);
    if (DB_TRACE) {
      // eslint-disable-next-line no-console
      console.log(`[ugo:cancel] total=${Date.now() - started}ms`);
    }
    return result;
  }

  async advanceRequest(actorId: string, requestId: string, status: "on_the_way" | "picked_up" | "completed"): Promise<{ ok: boolean }> {
    return withDb((t) => {
      const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
      if (!req || req.acceptor_id !== actorId) return { ok: false };
      const alreadyCompleted = req.status === "completed";
      req.status = status;
      let addedCharge: number | null = null;
      let unpaidCount = 0;
      if (status === "completed") {
        req.completed_at = now();
        req.ended_early = false;
        req.end_reason = null;
        this.stopTripSimulation(req.id);
        if (!alreadyCompleted) ({ addedCharge, unpaidCount } = this.billCompletedRide(t, req));
        this.recordArrivalPings(t, req);
        // Location sharing stops the moment the ride finishes.
        this.clearLiveData(t, req.id);
      }
      const acceptor = arr<Profile>(t, "profiles").find((p) => p.id === actorId);
      const name = acceptor ? acceptor.first_name : "Your driver";
      const msg = status === "on_the_way" ? `${name} is on the way` : status === "picked_up" ? `${name} picked up your ${req.service === "parcel" ? "parcel" : "ride"}` : `Trip completed — thanks for riding with ULAB GO!`;
      (t.notifications ??= []).push({ id: uid("ntf"), user_id: req.requester_id, actor_id: actorId, category: "request_taken", text: msg, target_type: "request", target_id: req.id, read: false, created_at: now() } as Row);
      if (addedCharge !== null) this.notifyRiderCharge(t, req, addedCharge, unpaidCount);
      return { ok: true };
    }, "requests", requestId);
  }

  // Either party can end a live trip. Until the driver marks the parcel/ride picked up,
  // stopping is an early end and the reason is kept for the admin team.
  async endRide(actorId: string, requestId: string, reason?: string | null): Promise<{ ok: boolean; endedEarly?: boolean }> {
    return withDb((t) => {
      const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
      if (!req) return { ok: false };
      const isRequester = req.requester_id === actorId;
      const isAcceptor = req.acceptor_id === actorId;
      if (!isRequester && !isAcceptor) return { ok: false };
      if (!["taken", "on_the_way", "picked_up"].includes(req.status)) return { ok: false };

      const clean = (reason ?? "").trim() || null;
      this.logSafety(t, req, "completed", actorId, isAcceptor ? "acceptor" : "requester", clean);
      const endedEarly = isRequester || req.status !== "picked_up" || !!clean;
      req.status = "completed";
      req.completed_at = now();
      req.ended_early = endedEarly;
      req.end_reason = endedEarly ? clean : null;
      this.stopTripSimulation(req.id);
      const { addedCharge, unpaidCount } = this.billCompletedRide(t, req);
      this.recordArrivalPings(t, req);
      this.clearLiveData(t, req.id);

      const actor = arr<Profile>(t, "profiles").find((p) => p.id === actorId);
      const who = actor ? `${actor.first_name} ${actor.last_name}`.trim() : "The other person";
      const label = req.service === "parcel" ? "parcel" : "ride";
      const base = endedEarly
        ? `${who} ended the ${label} early${clean ? ` — ${clean}` : ""}.`
        : `${who} completed the ${label}.`;
      const prompt = `${base} How was the ${label}? Tap to rate.`;
      (t.notifications ??= []).push({
        id: uid("ntf"), user_id: req.acceptor_id ?? actorId, actor_id: actorId, category: "request_taken",
        text: prompt, target_type: "request", target_id: req.id, read: false, created_at: now(),
      } as Row);
      (t.notifications ??= []).push({
        id: uid("ntf"), user_id: req.requester_id, actor_id: actorId, category: "request_taken",
        text: prompt, target_type: "request", target_id: req.id, read: false, created_at: now(),
      } as Row);
      if (addedCharge !== null) this.notifyRiderCharge(t, req, addedCharge, unpaidCount);
      return { ok: true, endedEarly };
    }, "requests", requestId);
  }

  // ---- Ratings & feedback ----
  async rateRide(actorId: string, requestId: string, stars: number, feedback?: string | null): Promise<RatingResult> {
    return withDb((t) => {
      const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
      if (!req) return { ok: false, reason: "missing" };
      if (req.status !== "completed") return { ok: false, reason: "not_completed" };
      const isRequester = req.requester_id === actorId;
      const isAcceptor = req.acceptor_id === actorId;
      if (!isRequester && !isAcceptor) return { ok: false, reason: "not_participant" };
      const rateeId = isRequester ? req.acceptor_id : req.requester_id;
      if (!rateeId) return { ok: false, reason: "not_participant" };

      const ratings = (t.ride_ratings ??= []) as unknown as RideRating[];
      if (ratings.some((r) => r.request_id === requestId && r.rater_id === actorId)) return { ok: false, reason: "rated" };

      const rating: RideRating = {
        id: uid("rate"),
        request_id: requestId,
        rater_id: actorId,
        ratee_id: rateeId,
        role: isRequester ? "requester" : "acceptor",
        stars: Math.max(1, Math.min(5, Math.round(stars))),
        feedback: (feedback ?? "").trim() || null,
        created_at: now(),
      };
      ratings.push(rating);

      // The public profile rating is the running average of real ratings received.
      const received = ratings.filter((r) => r.ratee_id === rateeId);
      const average = received.reduce((sum, r) => sum + r.stars, 0) / received.length;
      const ratee = arr<Profile>(t, "profiles").find((p) => p.id === rateeId);
      if (ratee) ratee.rating = Math.round(average * 10) / 10;

      const rater = arr<Profile>(t, "profiles").find((p) => p.id === actorId);
      const raterName = rater ? rater.first_name : "Someone";
      (t.notifications ??= []).push({
        id: uid("ntf"), user_id: rateeId, actor_id: actorId, category: "system",
        text: `${raterName} rated your ride ${rating.stars}/5.${rating.feedback ? " Feedback was shared with the ULAB GO! admin team." : ""}`,
        target_type: "request", target_id: requestId, read: false, created_at: now(),
      } as Row);
      return { ok: true, rating };
    }, "ratings");
  }

  // Demo drivers are ID-approved, so the "only an approved driver can accept"
  // rule can be tried without uploading documents. Idempotent.
  private async ensureDemoVerifications(): Promise<void> {
    await withDb((t) => {
      const rows = (t.verifications ??= []) as unknown as Verification[];
      for (const m of DEMO_MEMBERS) {
        if (rows.some((v) => v.user_id === m.id)) continue;
        rows.push({
          id: uid("ver"),
          user_id: m.id,
          id_card_front_path: "demo/front.jpg",
          id_card_back_path: "demo/back.jpg",
          status: "approved",
          reviewer_notes: "Demo driver",
          reviewed_at: now(),
          created_at: now(),
        } as unknown as Verification);
      }
    }, "verifications");
  }

  async listRideRatings(actorId: string, requestId: string): Promise<RideRating[]> {
    const t = await readTables();
    const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
    if (!req) return [];
    const isAdmin = this.isAdmin(t, actorId);
    if (!isAdmin && req.requester_id !== actorId && req.acceptor_id !== actorId) return [];
    return arr<RideRating>(t, "ride_ratings")
      .filter((r) => r.request_id === requestId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      // Feedback text goes to the rater and the admin only; the other party sees stars.
      .map((r) => (isAdmin || r.rater_id === actorId ? r : { ...r, feedback: null }));
  }

  async listAllRatings(adminId: string): Promise<RideRating[]> {
    const t = await readTables();
    if (!this.isAdmin(t, adminId)) return [];
    return [...arr<RideRating>(t, "ride_ratings")].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async listUserRatings(viewerId: string, userId: string): Promise<RideRating[]> {
    const t = await readTables();
    return arr<RideRating>(t, "ride_ratings")
      .filter((r) => r.ratee_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((r) => (viewerId === userId || r.rater_id === viewerId ? r : { ...r, feedback: null }));
  }

  // Payment history is private to its owner.
  async listMyCharges(actorId: string): Promise<PlatformCharge[]> {
    const t = await readTables();
    return arr<PlatformCharge>(t, "platform_charges")
      .filter((c) => c.user_id === actorId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  // ---- Live location & history ----
  async reportLocation(actorId: string, requestId: string, location: LatLng): Promise<boolean> {
    return withDb((t) => {
      const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
      if (!req || !["taken", "on_the_way", "in_progress", "picked_up"].includes(req.status)) return false;
      const role: RideRole | null = req.requester_id === actorId ? "requester" : req.acceptor_id === actorId ? "acceptor" : null;
      if (!role) return false;
      if (role === "acceptor") req.acceptor_location = location;
      this.appendPing(t, req, actorId, role, location);
      return true;
    }, "location");
  }

  // ---- Live ride tracking, ride start, route deviation and safety ----
  //
  // One row per party holds the latest position (`ride_live_positions`) and a
  // short trail per party (`ride_location_trail`). Both are deleted when the ride
  // completes or is cancelled. The SQL migration mirrors all of this with RLS.

  /** Only a driver whose student ID was approved by an admin. */
  private isApprovedDriver(t: Tables, userId: string): boolean {
    const row = arr<Verification>(t, "verifications").find((v) => v.user_id === userId);
    return !!row && row.status === "approved";
  }

  private logSafety(
    t: Tables,
    req: RideRequest,
    kind: RideSafetyKind,
    actorId: string | null,
    role: RideRole | null,
    note: string | null,
  ): RideSafetyEvent {
    const events = (t.ride_safety_events ??= []) as unknown as RideSafetyEvent[];
    const event: RideSafetyEvent = {
      id: uid("safe"), request_id: req.id, kind, actor_id: actorId, role, note,
      created_at: now(),
    };
    events.push(event);
    return event;
  }

  private notifyBoth(t: Tables, req: RideRequest, text: string) {
    const targets = [req.requester_id, req.acceptor_id].filter((id): id is string => !!id);
    for (const user_id of targets) {
      (t.notifications ??= []).push({
        id: uid("ntf"), user_id, actor_id: user_id, category: "ride", text,
        target_type: "request", target_id: req.id, read: false, created_at: now(),
      } as Row);
    }
  }

  /** Driver starts the ride: status in_progress, planned route kept on the ride. */
  async startRide(
    actorId: string,
    requestId: string,
    route?: LatLng[] | null,
  ): Promise<{ ok: boolean; reason?: "missing" | "forbidden" | "state" | "not_verified"; request?: RideRequest }> {
    return withDb((t) => {
      const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
      if (!req) return { ok: false, reason: "missing" as const };
      if (req.acceptor_id !== actorId) return { ok: false, reason: "forbidden" as const };
      if (!this.isApprovedDriver(t, actorId)) return { ok: false, reason: "not_verified" as const };
      if (!["taken", "on_the_way", "picked_up"].includes(req.status)) return { ok: false, reason: "state" as const };
      req.status = "in_progress";
      req.started_at = now();
      req.started_by = actorId;
      if (route && route.length >= 2) req.route_polyline = route;
      this.logSafety(t, req, "started", actorId, "acceptor", null);
      this.notifyBoth(t, req, "The ride has started.");
      return { ok: true, request: req };
    }, "requests+location", requestId);
  }

  /** Rider or driver confirms arrival: completes the ride and bills it as usual. */
  async completeRide(actorId: string, requestId: string): Promise<{ ok: boolean; reason?: "missing" | "forbidden" | "state" }> {
    return withDb((t) => {
      const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
      if (!req) return { ok: false, reason: "missing" as const };
      if (req.requester_id !== actorId && req.acceptor_id !== actorId) return { ok: false, reason: "forbidden" as const };
      if (!["in_progress", "picked_up"].includes(req.status)) return { ok: false, reason: "state" as const };
      req.status = "completed";
      req.completed_at = now();
      req.ended_early = false;
      req.end_reason = null;
      this.stopTripSimulation(req.id);
      this.logSafety(t, req, "completed", actorId, req.requester_id === actorId ? "requester" : "acceptor", "Arrived at destination");
      const { addedCharge, unpaidCount } = this.billCompletedRide(t, req);
      this.recordArrivalPings(t, req);
      this.clearLiveData(t, req.id);
      this.notifyBoth(t, req, "Trip completed — thanks for riding with ULAB GO!");
      if (addedCharge !== null) this.notifyRiderCharge(t, req, addedCharge, unpaidCount);
      return { ok: true };
    }, "requests", requestId);
  }

  /** Re-route after an "I'm OK" response: planned route from now to the destination. */
  async updatePlannedRoute(actorId: string, requestId: string, route: LatLng[]): Promise<boolean> {
    if (route.length < 2) return false;
    return withDb((t) => {
      const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
      if (!req || (req.requester_id !== actorId && req.acceptor_id !== actorId)) return false;
      if (req.status !== "in_progress") return false;
      req.route_polyline = route;
      req.deviation_streak = 0;
      req.deviation_alert_at = null;
      this.logSafety(t, req, "reroute", actorId, req.requester_id === actorId ? "requester" : "acceptor", "New route shown");
      this.notifyBoth(t, req, "A new route to the destination was set.");
      return true;
    }, "requests", requestId);
  }

  /** Both parties publish their position while the ride is active. */
  async publishLiveLocation(
    actorId: string,
    requestId: string,
    input: { location: LatLng; accuracy?: number | null; speed?: number | null; heading?: number | null },
  ): Promise<{ ok: boolean; reason?: "missing" | "forbidden" | "inactive" | "accuracy" | "rate_limited"; alerted?: boolean }> {
    return withDb((t) => {
      const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
      if (!req) return { ok: false, reason: "missing" as const };
      if (!isSharingStatus(req.status)) return { ok: false, reason: "inactive" as const };
      const role: RideRole | null = req.requester_id === actorId ? "requester" : req.acceptor_id === actorId ? "acceptor" : null;
      if (!role) return { ok: false, reason: "forbidden" as const };
      const accuracy = input.accuracy ?? null;
      if (!accuracyOk(accuracy)) return { ok: false, reason: "accuracy" as const };

      // Rate limit: at most N writes per user per ride per minute.
      const trail = (t.ride_location_trail ??= []) as unknown as RideLocationTrail[];
      const minuteAgo = Date.now() - 60_000;
      const recent = trail.filter(
        (r) => r.request_id === requestId && r.user_id === actorId && new Date(r.recorded_at).getTime() > minuteAgo,
      ).length;
      if (recent >= RIDE_SAFETY.share.writesPerMinute) return { ok: false, reason: "rate_limited" as const };

      const live = (t.ride_live_positions ??= []) as unknown as RideLivePosition[];
      const existing = live.find((p) => p.request_id === requestId && p.user_id === actorId);
      const position: RideLivePosition = {
        request_id: requestId, user_id: actorId, role,
        location: input.location, accuracy, speed: input.speed ?? null, heading: input.heading ?? null,
        sharing: true, recorded_at: now(),
      };
      if (existing) Object.assign(existing, position);
      else live.push(position);

      trail.push({
        id: uid("trl"), request_id: requestId, user_id: actorId, role,
        location: input.location, accuracy, recorded_at: now(),
      });

      // Keep the ride row (map, admin view) in step with the live position.
      if (role === "acceptor") req.acceptor_location = input.location;

      // Route deviation, judged only while the ride is in progress.
      let alerted = false;
      if (req.status === "in_progress" && req.route_polyline?.length && role === "acceptor") {
        const alertsSoFar = arr<RideSafetyEvent>(t, "ride_safety_events")
          .filter((e) => e.request_id === req.id && e.kind === "deviation").length;
        const decision = evaluateDeviation({
          point: input.location, route: req.route_polyline, accuracy,
          startedAt: req.started_at ?? null, streak: req.deviation_streak,
          lastAlertAt: req.deviation_alert_at ?? null, alertsSoFar, now: Date.now(),
        });
        req.deviation_streak = decision.streak;
        if (decision.fire) {
          req.deviation_alert_at = now();
          this.logSafety(t, req, "deviation", actorId, role, `${Math.round(decision.distanceM)} m off the planned route`);
          this.notifyBoth(t, req, "The ride has left the planned route.");
          alerted = true;
        }
      }
      return { ok: true, alerted };
    }, "location", requestId);
  }

  /** Stops sharing this party's position (privacy switch, or the help button). */
  async stopSharingLocation(actorId: string, requestId: string): Promise<boolean> {
    return withDb((t) => {
      const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
      if (!req || (req.requester_id !== actorId && req.acceptor_id !== actorId)) return false;
      const role: RideRole = req.requester_id === actorId ? "requester" : "acceptor";
      const live = (t.ride_live_positions ?? []) as unknown as RideLivePosition[];
      t.ride_live_positions = live.filter((p) => !(p.request_id === requestId && p.user_id === actorId)) as unknown as Row[];
      this.logSafety(t, req, "share_stopped", actorId, role, null);
      return true;
    }, "location", requestId);
  }

  /** Everything the ride screen needs, in one read. Participants or an admin only. */
  async getRideLiveState(actorId: string, requestId: string): Promise<{
    ok: boolean;
    positions: RideLivePosition[];
    trail: RideLocationTrail[];
    alert: { at: string; respondedByMe: boolean; respondedByOther: boolean } | null;
    events: RideSafetyEvent[];
    sharing: boolean;
  }> {
    const t = await readTables();
    const empty = { ok: false, positions: [], trail: [], alert: null, events: [], sharing: false };
    const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
    if (!req) return empty;
    const isParty = req.requester_id === actorId || req.acceptor_id === actorId;
    if (!isParty && !this.isAdmin(t, actorId)) return empty;
    const sharing = isSharingStatus(req.status);
    const positions = sharing
      ? arr<RideLivePosition>(t, "ride_live_positions").filter((p) => p.request_id === requestId)
      : [];
    const trail = sharing
      ? arr<RideLocationTrail>(t, "ride_location_trail")
          .filter((r) => r.request_id === requestId)
          .slice(-120)
      : [];
    const events = arr<RideSafetyEvent>(t, "ride_safety_events")
      .filter((e) => e.request_id === requestId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    // The newest deviation event, still unanswered by both parties.
    const lastDeviation = [...events].reverse().find((e) => e.kind === "deviation") ?? null;
    let alert: { at: string; respondedByMe: boolean; respondedByOther: boolean } | null = null;
    if (lastDeviation && sharing) {
      const after = events.filter((e) => e.kind === "ok" || e.kind === "danger");
      const answered = after.some((e) => e.created_at > lastDeviation.created_at);
      if (!answered) {
        alert = {
          at: lastDeviation.created_at,
          respondedByMe: false,
          respondedByOther: false,
        };
      }
    }
    return { ok: true, positions, trail, alert, events, sharing };
  }

  /** "I'm OK, thank you" / "Danger" from either party. */
  async respondToRideSafety(
    actorId: string,
    requestId: string,
    response: RideSafetyResponse,
    note?: string | null,
  ): Promise<{ ok: boolean; flagged?: boolean }> {
    return withDb((t) => {
      const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
      if (!req) return { ok: false };
      const role: RideRole | null = req.requester_id === actorId ? "requester" : req.acceptor_id === actorId ? "acceptor" : null;
      if (!role) return { ok: false };
      this.logSafety(t, req, response === "ok" ? "ok" : "danger", actorId, role, (note ?? "").trim() || null);
      if (response === "danger") {
        req.flagged = true;
        req.flag_reason = "safety_alert";
        this.notifyBoth(t, req, "A safety alert was raised on this ride. ULAB GO! support can see the live location.");
      } else {
        this.notifyBoth(t, req, `The other person marked themselves safe.`);
      }
      return { ok: true, flagged: !!req.flagged };
    }, "requests+safety", requestId);
  }

  /** Raised by the Safety screen: support is notified, the ride stays flagged. */
  async reportRideSafety(actorId: string, requestId: string, note?: string | null): Promise<boolean> {
    const res = await this.respondToRideSafety(actorId, requestId, "danger", note ? `support: ${note}` : "support notified");
    return res.ok;
  }

  /** Nobody answered a route alert within 60 s: re-send once and log it for review. */
  async escalateSafetyIfNeeded(requestId: string): Promise<boolean> {
    return withDb((t) => {
      const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
      if (!req || req.status !== "in_progress") return false;
      const events = arr<RideSafetyEvent>(t, "ride_safety_events")
        .filter((e) => e.request_id === requestId)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
      const last = [...events].reverse().find((e) => e.kind === "deviation");
      if (!last) return false;
      const answered = events.some((e) => (e.kind === "ok" || e.kind === "danger") && e.created_at > last.created_at);
      if (answered) return false;
      if (Date.now() - new Date(last.created_at).getTime() < RIDE_SAFETY.escalation.resendAfterMs) return false;
      const alreadyEscalated = events.some((e) => e.kind === "no_response" && e.created_at > last.created_at);
      if (alreadyEscalated) return false;
      this.logSafety(t, req, "no_response", null, null, "No response within 60 s");
      this.notifyBoth(t, req, "No one answered the route alert. This ride is logged for ULAB GO! support.");
      return true;
    }, "safety", requestId);
  }

  /** Admin: rides flagged by a safety alert, newest first. */
  async listFlaggedRides(adminId: string): Promise<AdminFlaggedRide[]> {
    const t = await readTables();
    if (!this.isAdmin(t, adminId)) return [];
    const profiles = arr<Profile>(t, "profiles");
    const events = arr<RideSafetyEvent>(t, "ride_safety_events");
    const positions = arr<RideLivePosition>(t, "ride_live_positions");
    return arr<RideRequest>(t, "requests")
      .filter((r) => r.flagged)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((request) => ({
        request,
        requester: profiles.find((p) => p.id === request.requester_id) ?? null,
        acceptor: profiles.find((p) => p.id === request.acceptor_id) ?? null,
        events: events.filter((e) => e.request_id === request.id).sort((a, b) => b.created_at.localeCompare(a.created_at)),
        last_position: positions.find((p) => p.request_id === request.id)?.location ?? null,
      }));
  }

  async listAdminRides(adminId: string): Promise<AdminRideSummary[]> {
    return withDb((t) => {
      if (!this.isAdmin(t, adminId)) return [];
      const pings = arr<RideLocationPing>(t, "ride_locations");
      const profiles = arr<Profile>(t, "profiles");
      const active = ["taken", "on_the_way", "in_progress", "picked_up"];
      const rows = arr<RideRequest>(t, "requests")
        .filter((r) => active.includes(r.status) || (r.status === "completed" && pings.some((p) => p.request_id === r.id)))
        .sort((a, b) => Number(active.includes(b.status)) - Number(active.includes(a.status)) || b.created_at.localeCompare(a.created_at))
        .slice(0, 12)
        .map((request) => {
          const own = pings.filter((p) => p.request_id === request.id);
          const requesterPings = own.filter((p) => p.role === "requester");
          const acceptorPings = own.filter((p) => p.role === "acceptor");
          const lastOf = (list: RideLocationPing[]) => (list.length ? list[list.length - 1] : null);
          const lastPing = lastOf(own);
          return {
            request,
            requester: profiles.find((p) => p.id === request.requester_id) ?? null,
            acceptor: profiles.find((p) => p.id === request.acceptor_id) ?? null,
            requester_location: lastOf(requesterPings)?.location ?? request.pickup,
            acceptor_location: lastOf(acceptorPings)?.location ?? request.acceptor_location,
            ping_count: own.length,
            last_ping_at: lastPing?.recorded_at ?? null,
          };
        });
      return rows;
    }, "requests");
  }

  async listRideLocations(adminId: string, requestId: string): Promise<RideLocationPing[]> {
    const t = await readTables();
    if (!this.isAdmin(t, adminId)) return [];
    return arr<RideLocationPing>(t, "ride_locations")
      .filter((p) => p.request_id === requestId)
      .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
  }

  // ULAB GO! bills the rider (acceptor) once per finished bike/car ride. Parcels are exempt.
  private billCompletedRide(t: Tables, req: RideRequest): { addedCharge: number | null; unpaidCount: number } {
    if (req.service === "parcel" || !req.acceptor_id) return { addedCharge: null, unpaidCount: 0 };
    const charges = arr<PlatformCharge>(t, "platform_charges");
    if (charges.some((c) => c.request_id === req.id)) return { addedCharge: null, unpaidCount: 0 };
    const addedCharge = platformChargeFor(req.fare);
    (t.platform_charges ??= []).push({
      id: uid("chg"), user_id: req.acceptor_id, request_id: req.id, amount: addedCharge,
      paid: false, created_at: now(), paid_at: null,
    } as unknown as Row);
    const unpaidCount = arr<PlatformCharge>(t, "platform_charges").filter((c) => c.user_id === req.acceptor_id && !c.paid).length;
    return { addedCharge, unpaidCount };
  }

  // The service charge is deducted from the rider's earnings, so only the rider is told.
  private notifyRiderCharge(t: Tables, req: RideRequest, amount: number, unpaidCount: number) {
    if (!req.acceptor_id) return;
    (t.notifications ??= []).push({
      id: uid("ntf"), user_id: req.acceptor_id, actor_id: req.acceptor_id, category: "system",
      text: `${amount} TK service charge was deducted from your earnings for this trip.`,
      target_type: "request", target_id: req.id, read: false, created_at: now(),
    } as Row);
    if (unpaidCount >= PRICING.reminderAfterUnpaidRides && unpaidCount % PRICING.reminderAfterUnpaidRides === 0) {
      const due = arr<PlatformCharge>(t, "platform_charges").filter((c) => c.user_id === req.acceptor_id && !c.paid).reduce((sum, c) => sum + c.amount, 0);
      (t.notifications ??= []).push({
        id: uid("ntf"), user_id: req.acceptor_id, actor_id: req.acceptor_id, category: "system",
        text: `You have ${unpaidCount} unpaid service charges (${due} TK). Settle them with the ULAB GO! admin to keep accepting rides.`,
        target_type: "request", target_id: req.id, read: false, created_at: now(),
      } as Row);
    }
  }

  /** Location sharing ends with the ride: no positions, no trail. */
  private clearLiveData(t: Tables, requestId: string) {
    const live = (t.ride_live_positions ?? []) as unknown as RideLivePosition[];
    t.ride_live_positions = live.filter((p) => p.request_id !== requestId) as unknown as Row[];
    const trail = (t.ride_location_trail ?? []) as unknown as RideLocationTrail[];
    t.ride_location_trail = trail.filter((r) => r.request_id !== requestId) as unknown as Row[];
    // Belt and braces: anything older than the retention window goes too.
    const cutoff = Date.now() - RIDE_SAFETY.trailRetentionHours * 3600_000;
    t.ride_location_trail = (t.ride_location_trail as unknown as RideLocationTrail[])
      .filter((r) => new Date(r.recorded_at).getTime() > cutoff) as unknown as Row[];
  }

  private appendPing(t: Tables, req: RideRequest, userId: string, role: RideRole, location: LatLng) {
    const pings = (t.ride_locations ??= []) as unknown as RideLocationPing[];
    pings.push({ id: uid("loc"), request_id: req.id, user_id: userId, role, location, recorded_at: now() });
    if (pings.length > 400) {
      const own = pings.filter((p) => p.request_id === req.id);
      if (own.length > 300) {
        const drop = new Set(own.slice(0, own.length - 300).map((p) => p.id));
        t.ride_locations = pings.filter((p) => !drop.has(p.id)) as unknown as Row[];
      }
    }
  }

  private recordInitialPings(t: Tables, req: RideRequest) {
    this.appendPing(t, req, req.requester_id, "requester", req.pickup);
    if (req.acceptor_id) this.appendPing(t, req, req.acceptor_id, "acceptor", req.acceptor_location ?? req.pickup);
  }

  private recordArrivalPings(t: Tables, req: RideRequest) {
    this.appendPing(t, req, req.requester_id, "requester", req.destination);
    if (req.acceptor_id) this.appendPing(t, req, req.acceptor_id, "acceptor", req.destination);
  }

  // Live acceptor location, only while a trip is active (privacy).
  private startTripSimulation(requestId: string) {
    if (this.tripTimers.has(requestId)) return;
    let step = 0;
    const timer = setInterval(async () => {
      await withDb((t) => {
        const req = arr<RideRequest>(t, "requests").find((r) => r.id === requestId);
        if (!req || !["taken", "on_the_way", "in_progress", "picked_up"].includes(req.status)) {
          this.stopTripSimulation(requestId);
          return;
        }
        const started = req.status === "in_progress" || req.status === "picked_up";
        const target = started ? req.destination : req.pickup;
        const path = routePath(req.acceptor_location ?? req.pickup, target);
        step = Math.min(step + 1, path.length - 1);
        req.acceptor_location = path[step];
        if (req.acceptor_id) this.appendPing(t, req, req.acceptor_id, "acceptor", path[step]);
        // The passenger waits at the pickup point, then travels with the driver.
        const requesterPoint = started ? path[step] : req.pickup;
        this.appendPing(t, req, req.requester_id, "requester", requesterPoint);
        if (step >= path.length - 1) step = 0;
      }, "location");
    }, APP_CONFIG.locationPublishIntervalMs);
    this.tripTimers.set(requestId, timer);
  }
  private stopTripSimulation(requestId: string) {
    const timer = this.tripTimers.get(requestId);
    if (timer) clearInterval(timer);
    this.tripTimers.delete(requestId);
  }

  private ensureConversation(t: Tables, requestId: string | null, a: string, b: string): string {
    const conversations = arr<Conversation>(t, "conversations");
    const members = arr<ConversationMember>(t, "conversation_members");
    const existing = conversations.find((c) => {
      if (c.is_group) return false;
      const ms = members.filter((m) => m.conversation_id === c.id).map((m) => m.user_id);
      return ms.length === 2 && ms.includes(a) && ms.includes(b);
    });
    if (existing) return existing.id;
    const id = uid("conv");
    (t.conversations ??= []).push({ id, request_id: requestId, created_by: a, created_at: now(), is_group: false, title: null } as Row);
    (t.conversation_members ??= []).push({ conversation_id: id, user_id: a } as Row);
    (t.conversation_members ??= []).push({ conversation_id: id, user_id: b } as Row);
    return id;
  }

  // ---- Moments ----
  async listMoments(viewerId?: string): Promise<Moment[]> {
    // Read-only (see listRequests): refresh() calls this, so it must not emit.
    const t = await readTables();
    sweepExpired(t);
    const follows = arr<Follow>(t, "follows");
    return arr<Moment>(t, "moments")
      .filter((m) =>
        m.visibility !== "followers" ||
        !viewerId ||
        m.user_id === viewerId ||
        follows.some((f) => f.follower_id === viewerId && f.following_id === m.user_id),
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async createMoment(actorId: string, input: {
    media: Moment["media"];
    media_path?: string | null;
    text?: string | null;
    bg_color?: string | null;
    text_color?: string | null;
    caption?: string | null;
    visibility?: MomentVisibility;
    expiryHours?: number;
  }): Promise<Moment> {
    const hours = Math.min(
      APP_CONFIG.momentExpiryHours,
      Math.max(1, Math.round(input.expiryHours ?? APP_CONFIG.momentExpiryHours)),
    );
    return withDb((t) => {
      const moment: Moment = {
        id: uid("mom"), user_id: actorId, media: input.media, media_path: input.media_path ?? null,
        text: input.text ?? null, bg_color: input.bg_color ?? null, text_color: input.text_color ?? null,
        caption: input.caption ?? null, visibility: input.visibility ?? "public", created_at: now(),
        expires_at: new Date(Date.now() + hours * 3600000).toISOString(),
      };
      (t.moments ??= []).push(moment as unknown as Row);
      const actor = arr<Profile>(t, "profiles").find((p) => p.id === actorId);
      const name = actor ? `${actor.first_name} ${actor.last_name}`.trim() : "A member";
      fanOut(t, actorId, "moment", () => ({ actor_id: actorId, category: "moment", text: `${name} shared a moment`, target_type: "moment", target_id: moment.id }));
      return moment;
    }, "moments");
  }
  async updateMoment(actorId: string, momentId: string, input: { text?: string | null; caption?: string | null; text_color?: string | null; visibility?: MomentVisibility }): Promise<boolean> {
    const snapshot = await readTables();
    const target = arr<Moment>(snapshot, "moments").find((m) => m.id === momentId);
    if (!target || target.user_id !== actorId) return false;
    await withDb((t) => {
      const m = arr<Moment>(t, "moments").find((x) => x.id === momentId);
      if (!m || m.user_id !== actorId) return;
      if (input.text !== undefined) m.text = input.text;
      if (input.caption !== undefined) m.caption = input.caption;
      if (input.text_color !== undefined) m.text_color = input.text_color;
      if (input.visibility !== undefined) m.visibility = input.visibility;
      m.edited_at = now();
    }, "moments");
    return true;
  }
  async deleteMoment(actorId: string, momentId: string): Promise<boolean> {
    const snapshot = await readTables();
    const target = arr<Moment>(snapshot, "moments").find((m) => m.id === momentId);
    if (!target || target.user_id !== actorId) return false;
    await withDb((t) => {
      const moments = arr<Moment>(t, "moments");
      const i = moments.findIndex((m) => m.id === momentId && m.user_id === actorId);
      if (i < 0) return;
      moments.splice(i, 1);
      t.moment_views = arr<MomentView>(t, "moment_views").filter((v) => v.moment_id !== momentId) as unknown as Row[];
      t.notifications = arr<AppNotification>(t, "notifications").filter(
        (n) => !(n.target_type === "moment" && n.target_id === momentId),
      ) as unknown as Row[];
    }, "moments");
    return true;
  }
  async markMomentSeen(momentId: string, viewerId: string): Promise<void> {
    await withDb((t) => {
      const views = arr<MomentView>(t, "moment_views");
      if (!views.some((v) => v.moment_id === momentId && v.viewer_id === viewerId)) {
        (t.moment_views ??= []).push({ moment_id: momentId, viewer_id: viewerId, viewed_at: now(), reaction: null } as Row);
      }
    }, "moments");
  }
  // Reactions live on the view record so the owner's Seen-by list can pair name + emoji.
  async setMomentReaction(actorId: string, momentId: string, reaction: string | null): Promise<boolean> {
    return withDb((t) => {
      const moment = arr<Moment>(t, "moments").find((m) => m.id === momentId);
      if (!moment || moment.user_id === actorId) return false;
      const views = arr<MomentView>(t, "moment_views");
      const existing = views.find((v) => v.moment_id === momentId && v.viewer_id === actorId);
      if (existing) existing.reaction = reaction;
      else (t.moment_views ??= []).push({ moment_id: momentId, viewer_id: actorId, viewed_at: now(), reaction } as Row);
      return true;
    }, "moments");
  }
  async listMomentViews(momentId: string): Promise<MomentView[]> {
    const t = await readTables();
    return arr<MomentView>(t, "moment_views").filter((v) => v.moment_id === momentId);
  }
  async listSeenMomentIds(viewerId: string): Promise<string[]> {
    const t = await readTables();
    return arr<MomentView>(t, "moment_views").filter((v) => v.viewer_id === viewerId).map((v) => v.moment_id);
  }
  // ---- Community ----
  async listPosts(): Promise<Post[]> {
    const t = await readTables();
    return [...arr<Post>(t, "posts")].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async createPost(actorId: string, text: string, imagePaths: string[], mediaTypes?: MediaKind[]): Promise<Post> {
    return withDb((t) => {
      const post: Post = {
        id: uid("post"),
        user_id: actorId,
        text,
        image_paths: imagePaths,
        media_types: mediaTypes ?? imagePaths.map(() => "image" as MediaKind),
        created_at: now(),
      };
      (t.posts ??= []).push(post as unknown as Row);
      const actor = arr<Profile>(t, "profiles").find((p) => p.id === actorId);
      const name = actor ? `${actor.first_name} ${actor.last_name}`.trim() : "A member";
      fanOut(t, actorId, "post", () => ({ actor_id: actorId, category: "post", text: `${name} published a post`, target_type: "post", target_id: post.id }));
      return post;
    }, "posts");
  }
  async updatePost(actorId: string, postId: string, input: { text: string }): Promise<boolean> {
    const snapshot = await readTables();
    const target = arr<Post>(snapshot, "posts").find((p) => p.id === postId);
    if (!target || target.user_id !== actorId) return false;
    await withDb((t) => {
      const p = arr<Post>(t, "posts").find((x) => x.id === postId);
      if (!p || p.user_id !== actorId) return;
      p.text = input.text;
      p.edited_at = now();
    }, "posts");
    return true;
  }
  async deletePost(actorId: string, postId: string): Promise<boolean> {
    const snapshot = await readTables();
    const target = arr<Post>(snapshot, "posts").find((p) => p.id === postId);
    if (!target || target.user_id !== actorId) return false;
    await withDb((t) => {
      const posts = arr<Post>(t, "posts");
      const i = posts.findIndex((p) => p.id === postId && p.user_id === actorId);
      if (i < 0) return;
      posts.splice(i, 1);
      const removedCommentIds = new Set(arr<PostComment>(t, "post_comments").filter((c) => c.post_id === postId).map((c) => c.id));
      t.post_comments = arr<PostComment>(t, "post_comments").filter((c) => c.post_id !== postId) as unknown as Row[];
      t.post_likes = arr<PostLike>(t, "post_likes").filter((l) => l.post_id !== postId) as unknown as Row[];
      t.comment_likes = arr<CommentLike>(t, "comment_likes").filter((l) => !removedCommentIds.has(l.comment_id)) as unknown as Row[];
      t.notifications = arr<AppNotification>(t, "notifications").filter(
        (n) => !(n.target_type === "post" && n.target_id === postId),
      ) as unknown as Row[];
    }, "posts");
    return true;
  }
  async listLikes(): Promise<PostLike[]> {
    const t = await readTables();
    return arr<PostLike>(t, "post_likes");
  }
  async setReaction(actorId: string, postId: string, type: ReactionType | null): Promise<void> {
    await withDb((t) => {
      const likes = arr<PostLike>(t, "post_likes");
      const i = likes.findIndex((l) => l.post_id === postId && l.user_id === actorId);
      if (type === null) {
        if (i >= 0) likes.splice(i, 1);
      } else if (i >= 0) {
        likes[i].type = type;
      } else {
        (t.post_likes ??= []).push({ post_id: postId, user_id: actorId, type } as Row);
      }
    }, "posts");
  }
  async listComments(): Promise<PostComment[]> {
    const t = await readTables();
    return [...arr<PostComment>(t, "post_comments")].sort((a, b) => a.created_at.localeCompare(b.created_at));
  }
  async addComment(actorId: string, postId: string, text: string, parentId: string | null = null): Promise<void> {
    await withDb((t) => {
      const comments = arr<PostComment>(t, "post_comments");
      const parent = parentId ? comments.find((c) => c.id === parentId && c.post_id === postId) : null;
      (t.post_comments ??= []).push({
        id: uid("cmt"),
        post_id: postId,
        user_id: actorId,
        text,
        parent_id: parent ? parent.id : null,
        created_at: now(),
      } as Row);
    }, "posts");
  }
  async listCommentLikes(): Promise<CommentLike[]> {
    const t = await readTables();
    return arr<CommentLike>(t, "comment_likes");
  }
  async setCommentReaction(actorId: string, commentId: string, type: ReactionType | null): Promise<void> {
    await withDb((t) => {
      const likes = arr<CommentLike>(t, "comment_likes");
      const i = likes.findIndex((l) => l.comment_id === commentId && l.user_id === actorId);
      if (type === null) {
        if (i >= 0) likes.splice(i, 1);
      } else if (i >= 0) {
        likes[i].type = type;
      } else {
        (t.comment_likes ??= []).push({ comment_id: commentId, user_id: actorId, type } as Row);
      }
    }, "posts");
  }

  // ---- Notifications ----
  async listNotifications(userId: string): Promise<AppNotification[]> {
    const t = await readTables();
    return arr<AppNotification>(t, "notifications").filter((n) => n.user_id === userId).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async markNotificationRead(id: string): Promise<void> {
    await withDb((t) => {
      const n = arr<AppNotification>(t, "notifications").find((x) => x.id === id);
      if (n) n.read = true;
    }, "notifications");
  }
  async markAllNotificationsRead(userId: string): Promise<void> {
    await withDb((t) => {
      for (const n of arr<AppNotification>(t, "notifications")) if (n.user_id === userId) n.read = true;
    }, "notifications");
  }

  // ---- Platform charges & admin ----
  private isAdmin(t: Tables, userId: string): boolean {
    return !!arr<Profile>(t, "profiles").find((p) => p.id === userId)?.is_admin;
  }

  async getPlatformSummary(userId: string): Promise<PlatformSummary> {
    const t = await readTables();
    const profile = arr<Profile>(t, "profiles").find((p) => p.id === userId);
    const unpaid = arr<PlatformCharge>(t, "platform_charges").filter((c) => c.user_id === userId && !c.paid);
    return { due: unpaid.reduce((sum, c) => sum + c.amount, 0), unpaidCount: unpaid.length, suspended: !!profile?.suspended };
  }

  async listAdminSummaries(adminId: string): Promise<AdminUserSummary[]> {
    const t = await readTables();
    if (!this.isAdmin(t, adminId)) return [];
    const requests = arr<RideRequest>(t, "requests");
    const charges = arr<PlatformCharge>(t, "platform_charges");
    return arr<Profile>(t, "profiles")
      .filter((p) => !p.is_admin)
      .map((profile) => {
        const taken = requests.filter((r) => r.requester_id === profile.id && r.status === "completed");
        const given = requests.filter((r) => r.acceptor_id === profile.id && r.status === "completed");
        const unpaid = charges.filter((c) => c.user_id === profile.id && !c.paid);
        return {
          profile,
          ridesTaken: taken.length,
          ridesGiven: given.length,
          earnings: given.reduce((sum, r) => sum + r.fare, 0),
          chargesDue: unpaid.reduce((sum, c) => sum + c.amount, 0),
          unpaidCount: unpaid.length,
        };
      })
      .sort((a, b) => Number(b.profile.suspended) - Number(a.profile.suspended) || b.unpaidCount - a.unpaidCount || a.profile.first_name.localeCompare(b.profile.first_name));
  }

  async markChargesPaid(adminId: string, userId: string): Promise<boolean> {
    const snapshot = await readTables();
    if (!this.isAdmin(snapshot, adminId)) return false;
    const hasUnpaid = arr<PlatformCharge>(snapshot, "platform_charges").some((c) => c.user_id === userId && !c.paid);
    if (!hasUnpaid) return false;
    await withDb((t) => {
      for (const c of arr<PlatformCharge>(t, "platform_charges")) {
        if (c.user_id === userId && !c.paid) {
          c.paid = true;
          c.paid_at = now();
        }
      }
    }, "charges");
    return true;
  }

  async setUserSuspended(adminId: string, userId: string, suspended: boolean, reason?: string | null): Promise<boolean> {
    const snapshot = await readTables();
    if (!this.isAdmin(snapshot, adminId)) return false;
    const target = arr<Profile>(snapshot, "profiles").find((p) => p.id === userId);
    if (!target || target.is_admin) return false;
    const note = reason?.trim() || "Unpaid ULAB GO! platform charges";
    await withDb((t) => {
      const p = arr<Profile>(t, "profiles").find((x) => x.id === userId);
      if (!p) return;
      p.suspended = suspended;
      p.suspended_at = suspended ? now() : null;
      p.suspended_reason = suspended ? note : null;
      const convId = this.ensureConversation(t, null, adminId, userId);
      const text = suspended ? `Your ULAB GO! account is temporarily blocked: ${note}. Clear your dues with the admin to get it back.` : "Good news — your ULAB GO! account is active again.";
      (t.messages ??= []).push({ id: uid("msg"), conversation_id: convId, sender_id: adminId, text, image_path: null, created_at: now(), read_by: [adminId] } as Row);
      (t.notifications ??= []).push({
        id: uid("ntf"), user_id: userId, actor_id: adminId, category: "system", text,
        target_type: "chat", target_id: convId, read: false, created_at: now(),
      } as Row);
    }, "profiles");
    return true;
  }

  async adminMessage(adminId: string, userId: string, text: string): Promise<string | null> {
    const snapshot = await readTables();
    if (!this.isAdmin(snapshot, adminId)) return null;
    if (!text.trim()) return null;
    return withDb((t) => {
      const convId = this.ensureConversation(t, null, adminId, userId);
      (t.messages ??= []).push({ id: uid("msg"), conversation_id: convId, sender_id: adminId, text: text.trim(), image_path: null, created_at: now(), read_by: [adminId] } as Row);
      (t.notifications ??= []).push({
        id: uid("ntf"), user_id: userId, actor_id: adminId, category: "system", text: `ULAB GO! admin: ${text.trim()}`,
        target_type: "chat", target_id: convId, read: false, created_at: now(),
      } as Row);
      return convId;
    }, "chats");
  }

  // ---- Chat ----
  async listBlocks(userId: string): Promise<Block[]> {
    const t = await readTables();
    return arr<Block>(t, "blocks").filter((b) => b.blocker_id === userId || b.blocked_id === userId);
  }
  async blockUser(actorId: string, targetId: string): Promise<void> {
    if (actorId === targetId) return;
    await withDb((t) => {
      const blocks = arr<Block>(t, "blocks");
      if (!blocks.some((b) => b.blocker_id === actorId && b.blocked_id === targetId)) {
        (t.blocks ??= []).push({ blocker_id: actorId, blocked_id: targetId, created_at: now() });
      }
    }, "blocks");
  }
  async unblockUser(actorId: string, targetId: string): Promise<void> {
    await withDb((t) => {
      const blocks = arr<Block>(t, "blocks");
      const i = blocks.findIndex((b) => b.blocker_id === actorId && b.blocked_id === targetId);
      if (i >= 0) blocks.splice(i, 1);
    }, "blocks");
  }
  async startConversation(actorId: string, otherId: string): Promise<string> {
    const snapshot = await readTables();
    if (pairBlocked(snapshot, actorId, otherId)) throw new Error("blocked");
    return withDb((t) => this.ensureConversation(t, null, actorId, otherId), "chats");
  }
  async listConversations(userId: string): Promise<{ conversation: Conversation; members: Profile[]; lastMessage: Message | null; unread: number }[]> {
    const t = await readTables();
    const members = arr<ConversationMember>(t, "conversation_members");
    const profiles = arr<Profile>(t, "profiles");
    const messages = arr<Message>(t, "messages");
    const mine = members.filter((m) => m.user_id === userId).map((m) => m.conversation_id);
    const result = arr<Conversation>(t, "conversations")
      .filter((c) => mine.includes(c.id))
      .map((c) => {
        const memberIds = members.filter((m) => m.conversation_id === c.id).map((m) => m.user_id);
        const memberProfiles = memberIds.map((id) => profiles.find((p) => p.id === id)).filter(Boolean) as Profile[];
        const msgs = messages.filter((m) => m.conversation_id === c.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
        const lastMessage = msgs[msgs.length - 1] ?? null;
        const unread = msgs.filter((m) => m.sender_id !== userId && !m.read_by.includes(userId)).length;
        return { conversation: c, members: memberProfiles, lastMessage, unread };
      })
      .sort((a, b) => (b.lastMessage?.created_at ?? b.conversation.created_at).localeCompare(a.lastMessage?.created_at ?? a.conversation.created_at));
    return result;
  }
  async listMessages(conversationId: string): Promise<Message[]> {
    const t = await readTables();
    return arr<Message>(t, "messages").filter((m) => m.conversation_id === conversationId).sort((a, b) => a.created_at.localeCompare(b.created_at));
  }
  async sendMessage(
    actorId: string,
    conversationId: string,
    text: string | null,
    imagePath: string | null,
    attachment?: { kind: MessageAttachmentKind; name?: string | null; duration?: number | null; thumbPath?: string | null },
    context?: MessageReplyContext,
  ): Promise<Message> {
    return withDb((t) => {
      const memberIds = arr<ConversationMember>(t, "conversation_members")
        .filter((m) => m.conversation_id === conversationId)
        .map((m) => m.user_id);
      if (memberIds.some((id) => id !== actorId && pairBlocked(t, actorId, id))) {
        throw new Error("blocked");
      }
      const msg: Message = {
        id: uid("msg"),
        conversation_id: conversationId,
        sender_id: actorId,
        text,
        image_path: imagePath,
        attachment_kind: attachment?.kind ?? (imagePath ? "image" : null),
        attachment_name: attachment?.name ?? null,
        duration_sec: attachment?.duration ?? null,
        video_thumb_path: attachment?.thumbPath ?? null,
        reply_to_type: context?.type ?? null,
        reply_to_id: context?.id ?? null,
        reply_excerpt: context?.excerpt ?? null,
        reply_thumb: context?.thumb ?? null,
        created_at: now(),
        read_by: [actorId],
      };
      (t.messages ??= []).push(msg as unknown as Row);
      return msg;
    }, "messages");
  }
  async editMessage(actorId: string, messageId: string, text: string): Promise<boolean> {
    const snapshot = await readTables();
    const target = arr<Message>(snapshot, "messages").find((m) => m.id === messageId);
    if (!target || target.sender_id !== actorId) return false;
    await withDb((t) => {
      const m = arr<Message>(t, "messages").find((x) => x.id === messageId);
      if (!m || m.sender_id !== actorId) return;
      m.text = text;
      m.edited_at = now();
    }, "messages");
    return true;
  }
  async deleteMessage(actorId: string, messageId: string): Promise<boolean> {
    const snapshot = await readTables();
    const target = arr<Message>(snapshot, "messages").find((m) => m.id === messageId);
    if (!target || target.sender_id !== actorId) return false;
    await withDb((t) => {
      const msgs = arr<Message>(t, "messages");
      const i = msgs.findIndex((m) => m.id === messageId && m.sender_id === actorId);
      if (i >= 0) msgs.splice(i, 1);
    }, "messages");
    return true;
  }
  async markConversationRead(conversationId: string, userId: string): Promise<void> {
    // Idempotent: only write/emit when there is actually something unread, otherwise
    // subscribers that re-mark on every "messages" event would feedback-loop.
    const snapshot = await readTables();
    const hasUnread = arr<Message>(snapshot, "messages").some(
      (m) => m.conversation_id === conversationId && !m.read_by.includes(userId),
    );
    if (!hasUnread) return;
    await withDb((t) => {
      for (const m of arr<Message>(t, "messages")) {
        if (m.conversation_id === conversationId && !m.read_by.includes(userId)) m.read_by.push(userId);
      }
    }, "messages");
  }
  emitTyping(conversationId: string, userId: string) {
    listeners.forEach((l) => l({ scope: `typing:${conversationId}:${userId}` }));
  }

  // ---- Settings ----
  async getSettings(userId: string): Promise<UserSettings> {
    // Read-only: defaults exist in memory and are persisted on the first write.
    const t = await readTables();
    return settingsFor(t, userId);
  }
  async setMuted(userId: string, category: string, muted: boolean): Promise<void> {
    await withDb((t) => {
      const s = settingsFor(t, userId);
      s.muted[category] = muted;
    }, "settings");
  }
}

export const demoBackend = new DemoBackend();