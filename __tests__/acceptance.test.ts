import AsyncStorage from "@react-native-async-storage/async-storage";
import { demoBackend, DEMO_MEMBERS, type CreateRequestInput } from "@/lib/demoBackend";
import { APP_CONFIG } from "@/config/app.config";
import { carFare, parcelFare } from "@/config/pricing";
import { estimateRoute } from "@/lib/dhaka";
import type { ServiceType } from "@/lib/types";

const A = DEMO_MEMBERS[0].id; // Ayesha — requester
const B = DEMO_MEMBERS[1].id; // Rafi — first acceptor
const C = DEMO_MEMBERS[2].id; // Nusrat — second acceptor
const D = DEMO_MEMBERS[3].id; // Tanvir — bystander

const rideInput = (service: ServiceType = "car"): CreateRequestInput => ({
  service,
  pickup: { lat: 23.7806, lng: 90.4142 },
  pickup_label: "Gulshan 1",
  destination: { lat: 23.7646, lng: 90.359 },
  destination_label: "ULAB Campus",
  parcel:
    service === "parcel"
      ? { receiver_name: "Imran Khan", receiver_phone: "+8801700000000", size: "small", weight_kg: 1.2, note: "Fragile", photo_path: null }
      : null,
});

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  await demoBackend.ensureSeeded();
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe("seeding", () => {
  it("seeds four members plus the operator account, three open requests, moments and posts", async () => {
    const profiles = await demoBackend.listProfiles();
    expect(profiles.filter((p) => !p.is_admin)).toHaveLength(4);
    expect(profiles.some((p) => p.is_admin)).toBe(true);
    const requests = await demoBackend.listRequests();
    expect(requests.filter((r) => r.status === "open")).toHaveLength(3);
    expect(requests.map((r) => r.service).sort()).toEqual(["bike", "car", "parcel"]);
    expect((await demoBackend.listMoments()).length).toBeGreaterThanOrEqual(4);
    expect((await demoBackend.listPosts()).length).toBeGreaterThanOrEqual(4);
  });
});

describe("backend fan-out (never client-side, never the actor)", () => {
  it("notifies every other member when a ride is created, but not the actor", async () => {
    const req = await demoBackend.createRequest(A, rideInput("car"));
    for (const other of [B, C, D]) {
      const notes = await demoBackend.listNotifications(other);
      const ride = notes.filter((n) => n.category === "ride" && n.target_id === req.id);
      expect(ride).toHaveLength(1);
      expect(ride[0].actor_id).toBe(A);
      expect(ride[0].target_type).toBe("request");
    }
    const actorNotes = await demoBackend.listNotifications(A);
    expect(actorNotes.some((n) => n.category === "ride" && n.target_id === req.id)).toBe(false);
  });

  it("uses the parcel category for parcel requests", async () => {
    const req = await demoBackend.createRequest(A, rideInput("parcel"));
    const notes = await demoBackend.listNotifications(B);
    expect(notes.some((n) => n.category === "parcel" && n.target_id === req.id)).toBe(true);
  });

  it("respects per-category mute settings", async () => {
    await demoBackend.setMuted(B, "ride", true);
    const req = await demoBackend.createRequest(A, rideInput("car"));
    const bNotes = await demoBackend.listNotifications(B);
    expect(bNotes.some((n) => n.category === "ride" && n.target_id === req.id)).toBe(false);
    const cNotes = await demoBackend.listNotifications(C);
    expect(cNotes.some((n) => n.category === "ride" && n.target_id === req.id)).toBe(true);
  });

  it("emits a realtime event subscribers can react to", async () => {
    const scopes: string[] = [];
    const unsub = demoBackend.subscribe((e) => scopes.push(e.scope));
    await demoBackend.createRequest(A, rideInput("car"));
    unsub();
    expect(scopes).toContain("requests");
  });
});

describe("first accept wins (atomic compare-and-set)", () => {
  it("lets the first acceptor win and tells the second it is already taken", async () => {
    const req = await demoBackend.createRequest(A, rideInput("car"));
    const first = await demoBackend.acceptRequest(B, req.id);
    expect(first.ok).toBe(true);
    expect(first.request?.status).toBe("taken");
    expect(first.request?.acceptor_id).toBe(B);

    const second = await demoBackend.acceptRequest(C, req.id);
    expect(second.ok).toBe(false);
    expect(second.reason).toBe("taken");
    expect(second.request?.acceptor_id).toBe(B);

    // Requester sees the acceptor's live location after acceptance.
    const live = await demoBackend.getRequest(req.id);
    expect(live?.acceptor_location).not.toBeNull();
    await demoBackend.advanceRequest(B, req.id, "completed");
  });

  it("notifies only the requester that the request was taken", async () => {
    const req = await demoBackend.createRequest(A, rideInput("car"));
    await demoBackend.acceptRequest(B, req.id);
    const aNotes = await demoBackend.listNotifications(A);
    const taken = aNotes.filter((n) => n.category === "request_taken" && n.target_id === req.id);
    expect(taken).toHaveLength(1);
    expect(taken[0].actor_id).toBe(B);
    expect(taken[0].text).toContain("Rafi Hasan");
    for (const other of [B, C, D]) {
      const notes = await demoBackend.listNotifications(other);
      expect(notes.some((n) => n.category === "request_taken" && n.target_id === req.id)).toBe(false);
    }
    await demoBackend.advanceRequest(B, req.id, "completed");
  });

  it("auto-creates a 1:1 conversation between requester and acceptor", async () => {
    const req = await demoBackend.createRequest(A, rideInput("car"));
    const res = await demoBackend.acceptRequest(B, req.id);
    expect(res.conversationId).toBeTruthy();
    const convs = await demoBackend.listConversations(A);
    const conv = convs.find((c) => c.conversation.id === res.conversationId);
    expect(conv).toBeTruthy();
    expect(conv?.members.map((m) => m.id).sort()).toEqual([A, B].sort());
    const msgs = await demoBackend.listMessages(res.conversationId!);
    expect(msgs.some((m) => m.sender_id === B && /accepted your/.test(m.text ?? ""))).toBe(true);
    await demoBackend.advanceRequest(B, req.id, "completed");
  });

  it("rejects accepting your own request", async () => {
    const req = await demoBackend.createRequest(A, rideInput("car"));
    const res = await demoBackend.acceptRequest(A, req.id);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("own");
  });

  it("returns to open and rebroadcasts when the acceptor cancels", async () => {
    const req = await demoBackend.createRequest(A, rideInput("car"));
    await demoBackend.acceptRequest(B, req.id);
    const cancel = await demoBackend.cancelRequest(B, req.id);
    expect(cancel.ok).toBe(true);
    expect(cancel.rebroadcast).toBe(true);
    const reopened = await demoBackend.getRequest(req.id);
    expect(reopened?.status).toBe("open");
    expect(reopened?.acceptor_id).toBeNull();
    const cNotes = await demoBackend.listNotifications(C);
    expect(cNotes.some((n) => n.category === "ride" && n.target_id === req.id && /available again/.test(n.text))).toBe(true);
  });

  it("supports the full parcel lifecycle", async () => {
    const req = await demoBackend.createRequest(A, rideInput("parcel"));
    expect(req.parcel?.receiver_name).toBe("Imran Khan");
    const accept = await demoBackend.acceptRequest(B, req.id);
    expect(accept.ok).toBe(true);
    expect((await demoBackend.advanceRequest(B, req.id, "on_the_way")).ok).toBe(true);
    expect((await demoBackend.advanceRequest(B, req.id, "picked_up")).ok).toBe(true);
    expect((await demoBackend.advanceRequest(B, req.id, "completed")).ok).toBe(true);
    const done = await demoBackend.getRequest(req.id);
    expect(done?.status).toBe("completed");
    expect(done?.completed_at).not.toBeNull();
  });
});

describe("request expiry", () => {
  it("expires open requests after the configured window and blocks acceptance", async () => {
    const req = await demoBackend.createRequest(A, rideInput("car"));
    jest.advanceTimersByTime((APP_CONFIG.requestExpiryMinutes + 1) * 60000);
    const listed = await demoBackend.listRequests();
    expect(listed.find((r) => r.id === req.id)?.status).toBe("expired");
    const res = await demoBackend.acceptRequest(B, req.id);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("expired");
  });
});

describe("fares follow config (per-km and per-seat, BDT)", () => {
  it("computes car, bike and parcel fares from the route", async () => {
    const car = await demoBackend.createRequest(A, rideInput("car"));
    const bike = await demoBackend.createRequest(A, rideInput("bike"));
    const parcel = await demoBackend.createRequest(A, rideInput("parcel"));
    const { distanceKm } = estimateRoute(rideInput().pickup, rideInput().destination);
    expect(car.fare).toBe(carFare(distanceKm, 1));
    expect(car.seats).toBe(1);
    expect(bike.fare).toBeLessThan(car.fare);
    expect(parcel.fare).toBe(parcelFare(distanceKm));
    expect(car.distance_km).toBeCloseTo(distanceKm, 5);
  });

  it("bills all four seats for a full car", async () => {
    const full = await demoBackend.createRequest(A, { ...rideInput("car"), seats: 4 });
    const { distanceKm } = estimateRoute(rideInput().pickup, rideInput().destination);
    expect(full.seats).toBe(4);
    expect(full.fare).toBe(carFare(distanceKm, 4));
  });
});

describe("moments", () => {
  it("notifies others and opens the correct moment via target id", async () => {
    const moment = await demoBackend.createMoment(A, { media: "text", text: "Hello campus", bg_color: "#1E56C8" });
    const notes = await demoBackend.listNotifications(B);
    const n = notes.find((x) => x.category === "moment" && x.target_id === moment.id);
    expect(n).toBeTruthy();
    expect(n?.target_type).toBe("moment");
    expect(n?.actor_id).toBe(A);
  });

  it("tracks per-viewer seen state and the owner viewer list", async () => {
    const moment = await demoBackend.createMoment(A, { media: "text", text: "Seen test" });
    await demoBackend.markMomentSeen(moment.id, B);
    await demoBackend.markMomentSeen(moment.id, B); // idempotent
    const views = await demoBackend.listMomentViews(moment.id);
    expect(views.filter((v) => v.viewer_id === B)).toHaveLength(1);
    expect(await demoBackend.listSeenMomentIds(B)).toContain(moment.id);
    expect(await demoBackend.listSeenMomentIds(C)).not.toContain(moment.id);
  });

  it("expires moments after 24 hours", async () => {
    const moment = await demoBackend.createMoment(A, { media: "text", text: "Ephemeral" });
    jest.advanceTimersByTime((APP_CONFIG.momentExpiryHours + 1) * 3600000);
    const moments = await demoBackend.listMoments();
    expect(moments.some((m) => m.id === moment.id)).toBe(false);
  });

  it("lets the creator shorten the lifetime and clamps it to 1-24 hours", async () => {
    const short = await demoBackend.createMoment(A, { media: "text", text: "Short", expiryHours: 2 });
    jest.advanceTimersByTime(3 * 3600000);
    expect((await demoBackend.listMoments()).some((m) => m.id === short.id)).toBe(false);

    const floor = await demoBackend.createMoment(A, { media: "text", text: "Floor", expiryHours: 0 });
    expect((new Date(floor.expires_at).getTime() - new Date(floor.created_at).getTime()) / 3600000).toBeCloseTo(1, 5);
    const ceiling = await demoBackend.createMoment(A, { media: "text", text: "Ceiling", expiryHours: 99 });
    expect((new Date(ceiling.expires_at).getTime() - new Date(ceiling.created_at).getTime()) / 3600000).toBeCloseTo(24, 5);
  });

  it("keeps moment comments, deletes only the author's", async () => {
    const moment = await demoBackend.createMoment(A, { media: "text", text: "Comments" });
    await demoBackend.addMomentComment(B, moment.id, "Nice one");
    await demoBackend.addMomentComment(C, moment.id, "Agreed");
    const list = await demoBackend.listMomentComments(moment.id);
    expect(list.map((c) => c.text)).toEqual(["Nice one", "Agreed"]);
    expect(await demoBackend.deleteMomentComment(C, list[0].id)).toBe(false);
    expect(await demoBackend.deleteMomentComment(B, list[0].id)).toBe(true);
    expect(await demoBackend.listMomentComments(moment.id)).toHaveLength(1);
    await demoBackend.deleteMoment(A, moment.id);
    expect(await demoBackend.listMomentComments(moment.id)).toEqual([]);
  });

  it("removes comments when the moment expires", async () => {
    const moment = await demoBackend.createMoment(A, { media: "text", text: "Fades", expiryHours: 1 });
    await demoBackend.addMomentComment(B, moment.id, "Too late soon");
    jest.advanceTimersByTime(2 * 3600000);
    expect(await demoBackend.listMomentComments(moment.id)).toEqual([]);
  });

  it("stores and edits the caption colour", async () => {
    const moment = await demoBackend.createMoment(A, { media: "text", text: "Colored", text_color: "#F5B921" });
    expect(moment.text_color).toBe("#F5B921");
    await demoBackend.updateMoment(A, moment.id, { text_color: "#FF5A5F" });
    const updated = (await demoBackend.listMoments()).find((m) => m.id === moment.id);
    expect(updated?.text_color).toBe("#FF5A5F");
  });
});

describe("community posts", () => {
  it("notifies others with a deep-link to the post", async () => {
    const post = await demoBackend.createPost(A, "Study group tonight!", []);
    const notes = await demoBackend.listNotifications(C);
    const n = notes.find((x) => x.category === "post" && x.target_id === post.id);
    expect(n).toBeTruthy();
    expect(n?.target_type).toBe("post");
  });

  it("sets, changes and clears reactions and stores comments", async () => {
    const post = await demoBackend.createPost(A, "Like me", []);
    await demoBackend.setReaction(B, post.id, "love");
    let likes = (await demoBackend.listLikes()).filter((l) => l.post_id === post.id && l.user_id === B);
    expect(likes).toHaveLength(1);
    expect(likes[0].type).toBe("love");
    await demoBackend.setReaction(B, post.id, "haha");
    likes = (await demoBackend.listLikes()).filter((l) => l.post_id === post.id && l.user_id === B);
    expect(likes).toHaveLength(1);
    expect(likes[0].type).toBe("haha");
    await demoBackend.setReaction(B, post.id, null);
    expect((await demoBackend.listLikes()).some((l) => l.post_id === post.id && l.user_id === B)).toBe(false);
    await demoBackend.addComment(C, post.id, "Count me in");
    expect((await demoBackend.listComments()).some((c) => c.post_id === post.id && c.text === "Count me in")).toBe(true);
  });

  it("threads comment replies and reacts to comments", async () => {
    const post = await demoBackend.createPost(A, "Reply to me", []);
    await demoBackend.addComment(C, post.id, "First!");
    const root = (await demoBackend.listComments()).find((c) => c.post_id === post.id && c.text === "First!");
    expect(root).toBeTruthy();

    await demoBackend.addComment(B, post.id, "Replying now", root!.id);
    const reply = (await demoBackend.listComments()).find((c) => c.text === "Replying now");
    expect(reply?.parent_id).toBe(root!.id);

    await demoBackend.addComment(B, post.id, "Broken parent", "cmt-does-not-exist");
    const broken = (await demoBackend.listComments()).find((c) => c.text === "Broken parent");
    expect(broken?.parent_id).toBeNull();

    await demoBackend.setCommentReaction(B, root!.id, "love");
    let likes = (await demoBackend.listCommentLikes()).filter((l) => l.comment_id === root!.id && l.user_id === B);
    expect(likes).toHaveLength(1);
    expect(likes[0].type).toBe("love");
    await demoBackend.setCommentReaction(B, root!.id, "smile");
    likes = (await demoBackend.listCommentLikes()).filter((l) => l.comment_id === root!.id && l.user_id === B);
    expect(likes[0].type).toBe("smile");
    await demoBackend.setCommentReaction(B, root!.id, null);
    expect((await demoBackend.listCommentLikes()).some((l) => l.comment_id === root!.id && l.user_id === B)).toBe(false);
  });
});

describe("chat", () => {
  it("sends messages and tracks unread + read receipts", async () => {
    const conv = await demoBackend.startConversation(A, B);
    await demoBackend.sendMessage(A, conv, "Hi Rafi!", null);
    const before = await demoBackend.listConversations(B);
    expect(before.find((c) => c.conversation.id === conv)?.unread).toBe(1);
    await demoBackend.markConversationRead(conv, B);
    const after = await demoBackend.listConversations(B);
    expect(after.find((c) => c.conversation.id === conv)?.unread).toBe(0);
    const msgs = await demoBackend.listMessages(conv);
    expect(msgs[msgs.length - 1].read_by).toContain(B);
  });

  it("does not emit when marking read changes nothing (prevents subscriber feedback loops)", async () => {
    const conv = await demoBackend.startConversation(A, B);
    await demoBackend.sendMessage(A, conv, "hello", null);
    await demoBackend.markConversationRead(conv, B);
    const scopes: string[] = [];
    const unsub = demoBackend.subscribe((e) => scopes.push(e.scope));
    await demoBackend.markConversationRead(conv, B);
    await demoBackend.markConversationRead(conv, B);
    unsub();
    expect(scopes).not.toContain("messages");
  });

  it("stores media attachments (image, video, file, voice) with metadata", async () => {
    const conv = await demoBackend.startConversation(A, B);
    const image = await demoBackend.sendMessage(A, conv, null, "file:///cropped.jpg", { kind: "image", name: "photo.jpg" });
    expect(image.attachment_kind).toBe("image");
    expect(image.image_path).toBe("file:///cropped.jpg");

    const video = await demoBackend.sendMessage(A, conv, "Watch this", "file:///clip.mp4", { kind: "video", name: "clip.mp4" });
    expect(video.attachment_kind).toBe("video");
    expect(video.text).toBe("Watch this");

    const file = await demoBackend.sendMessage(A, conv, null, "file:///notes.pdf", { kind: "file", name: "notes.pdf" });
    expect(file.attachment_name).toBe("notes.pdf");

    const voice = await demoBackend.sendMessage(A, conv, null, "file:///voice.m4a", { kind: "voice", duration: 7 });
    expect(voice.attachment_kind).toBe("voice");
    expect(voice.duration_sec).toBe(7);

    const legacy = await demoBackend.sendMessage(A, conv, null, "file:///plain.png");
    expect(legacy.attachment_kind).toBe("image");

    const msgs = await demoBackend.listMessages(conv);
    expect(msgs.filter((m) => m.attachment_kind).every((m) => !!m.image_path)).toBe(true);
  });

  it("edits and deletes only the sender's own messages", async () => {
    const conv = await demoBackend.startConversation(A, B);
    const msg = await demoBackend.sendMessage(A, conv, "original", null);
    expect(await demoBackend.editMessage(B, msg.id, "hacked")).toBe(false);
    expect(await demoBackend.deleteMessage(B, msg.id)).toBe(false);
    expect(await demoBackend.editMessage(A, msg.id, "edited")).toBe(true);
    let msgs = await demoBackend.listMessages(conv);
    const edited = msgs.find((m) => m.id === msg.id);
    expect(edited?.text).toBe("edited");
    expect(edited?.edited_at).toBeTruthy();
    expect(await demoBackend.deleteMessage(A, msg.id)).toBe(true);
    msgs = await demoBackend.listMessages(conv);
    expect(msgs.some((m) => m.id === msg.id)).toBe(false);
  });
});