import AsyncStorage from "@react-native-async-storage/async-storage";
import { demoBackend, DEMO_MEMBERS, DEMO_ADMIN, type CreateRequestInput } from "@/lib/demoBackend";
import type { ServiceType } from "@/lib/types";

const ADMIN = DEMO_ADMIN.id;
const A = DEMO_MEMBERS[0].id; // passenger
const B = DEMO_MEMBERS[1].id; // driver
const C = DEMO_MEMBERS[2].id; // bystander

const rideInput = (service: ServiceType = "bike", office: string | null = null): CreateRequestInput => ({
  service,
  pickup: { lat: 23.7806, lng: 90.4142 },
  pickup_label: "Gulshan 1",
  destination: { lat: 23.7646, lng: 90.359 },
  destination_label: "ULAB Campus",
  parcel:
    service === "parcel"
      ? { receiver_name: "Prof. Rahman", receiver_phone: "+8801700000000", receiver_office: office, size: "small", weight_kg: 0.8, note: null, photo_path: null }
      : null,
});

async function liveRide(passenger = A, driver = B, service: ServiceType = "bike") {
  const req = await demoBackend.createRequest(passenger, rideInput(service));
  const res = await demoBackend.acceptRequest(driver, req.id);
  expect(res.ok).toBe(true);
  return req;
}

async function droveToDestination(driver = B, requestId: string) {
  await demoBackend.advanceRequest(driver, requestId, "on_the_way");
  await demoBackend.advanceRequest(driver, requestId, "picked_up");
}

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  await demoBackend.ensureSeeded();
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe("ending a ride", () => {
  it("driver ending at the destination is a normal completion", async () => {
    const req = await liveRide();
    await droveToDestination(B, req.id);
    const res = await demoBackend.endRide(B, req.id);
    expect(res).toEqual({ ok: true, endedEarly: false });

    const saved = await demoBackend.getRequest(req.id);
    expect(saved?.status).toBe("completed");
    expect(saved?.ended_early).toBe(false);
    expect(saved?.end_reason).toBeNull();
  });

  it("ending mid-ride keeps the reason for the admin", async () => {
    const req = await liveRide();
    await demoBackend.advanceRequest(B, req.id, "on_the_way");
    const res = await demoBackend.endRide(B, req.id, "Bike broke down");
    expect(res).toEqual({ ok: true, endedEarly: true });

    const saved = await demoBackend.getRequest(req.id);
    expect(saved?.status).toBe("completed");
    expect(saved?.ended_early).toBe(true);
    expect(saved?.end_reason).toBe("Bike broke down");
  });

  it("the passenger can end a ride and it is flagged early", async () => {
    const req = await liveRide();
    await droveToDestination(B, req.id);
    const res = await demoBackend.endRide(A, req.id, "Driver took a wrong turn");
    expect(res.ok).toBe(true);
    expect(res.endedEarly).toBe(true);
    expect((await demoBackend.getRequest(req.id))?.ended_early).toBe(true);
  });

  it("outsiders cannot end a ride", async () => {
    const req = await liveRide();
    const res = await demoBackend.endRide(C, req.id, "Not mine");
    expect(res.ok).toBe(false);
    expect((await demoBackend.getRequest(req.id))?.status).not.toBe("completed");
  });

  it("prompts both phones to rate when the ride ends", async () => {
    const req = await liveRide();
    await droveToDestination(B, req.id);
    await demoBackend.endRide(B, req.id);
    const passengerNotes = await demoBackend.listNotifications(A);
    const driverNotes = await demoBackend.listNotifications(B);
    expect(passengerNotes.some((n) => /Tap to rate/.test(n.text))).toBe(true);
    expect(driverNotes.some((n) => /Tap to rate/.test(n.text))).toBe(true);
  });
});

describe("ratings & feedback", () => {
  it("lets each participant rate once", async () => {
    const req = await liveRide();
    await droveToDestination(B, req.id);
    await demoBackend.endRide(B, req.id);

    const first = await demoBackend.rateRide(A, req.id, 5, "Great driver");
    expect(first.ok).toBe(true);
    expect(first.rating?.ratee_id).toBe(B);
    expect(first.rating?.feedback).toBe("Great driver");

    const duplicate = await demoBackend.rateRide(A, req.id, 3);
    expect(duplicate).toMatchObject({ ok: false, reason: "rated" });

    const reply = await demoBackend.rateRide(B, req.id, 4);
    expect(reply.ok).toBe(true);
    expect(reply.rating?.ratee_id).toBe(A);

    const myself = await demoBackend.listRideRatings(A, req.id);
    expect(myself).toHaveLength(2);
    expect(myself.find((r) => r.rater_id === A)?.feedback).toBe("Great driver");
    expect(myself.find((r) => r.rater_id === B)).toMatchObject({ stars: 4, feedback: null });

    const admin = await demoBackend.listRideRatings(ADMIN, req.id);
    expect(admin.find((r) => r.rater_id === A)?.feedback).toBe("Great driver");

    expect(await demoBackend.listRideRatings(C, req.id)).toHaveLength(0);
  });

  it("updates the profile rating as a running average", async () => {
    const one = await liveRide(A, B);
    await droveToDestination(B, one.id);
    await demoBackend.endRide(B, one.id);
    await demoBackend.rateRide(A, one.id, 5);
    expect((await demoBackend.getProfile(B))?.rating).toBe(5);

    const two = await liveRide(C, B);
    await droveToDestination(B, two.id);
    await demoBackend.endRide(B, two.id);
    await demoBackend.rateRide(C, two.id, 2);
    expect((await demoBackend.getProfile(B))?.rating).toBe(3.5);
  });

  it("rejects ratings on unfinished rides and from outsiders", async () => {
    const req = await liveRide();
    expect(await demoBackend.rateRide(A, req.id, 5)).toMatchObject({ ok: false, reason: "not_completed" });

    await droveToDestination(B, req.id);
    await demoBackend.endRide(B, req.id);
    expect(await demoBackend.rateRide(C, req.id, 5)).toMatchObject({ ok: false, reason: "not_participant" });
  });

  it("only the admin sees the full ratings feed", async () => {
    const req = await liveRide();
    await droveToDestination(B, req.id);
    await demoBackend.endRide(B, req.id);
    await demoBackend.rateRide(A, req.id, 4, "Smooth ride");

    const feed = await demoBackend.listAllRatings(ADMIN);
    expect(feed.some((r) => r.request_id === req.id && r.feedback === "Smooth ride")).toBe(true);
    expect(await demoBackend.listAllRatings(A)).toHaveLength(0);
    expect(await demoBackend.listAllRatings(C)).toHaveLength(0);
  });
});

describe("live location history", () => {
  it("records both parties and saves the trail for the admin", async () => {
    const req = await liveRide();
    await droveToDestination(B, req.id);

    const trail = await demoBackend.listRideLocations(ADMIN, req.id);
    expect(trail.some((p) => p.role === "requester")).toBe(true);
    expect(trail.some((p) => p.role === "acceptor")).toBe(true);

    const rides = await demoBackend.listAdminRides(ADMIN);
    const summary = rides.find((r) => r.request.id === req.id);
    expect(summary).toBeTruthy();
    expect(summary?.requester_location).toBeTruthy();
    expect(summary?.acceptor_location).toBeTruthy();
    expect(summary?.ping_count).toBeGreaterThanOrEqual(2);
  });

  it("stores reported fixes and never moves the driver pin for a passenger report", async () => {
    const req = await liveRide();
    const before = await demoBackend.getRequest(req.id);
    await demoBackend.reportLocation(A, req.id, { lat: 23.75, lng: 90.38 });
    const afterPassenger = await demoBackend.getRequest(req.id);
    expect(afterPassenger?.acceptor_location).toEqual(before?.acceptor_location);

    const moved = { lat: 23.77, lng: 90.4 };
    expect(await demoBackend.reportLocation(B, req.id, moved)).toBe(true);
    expect((await demoBackend.getRequest(req.id))?.acceptor_location).toEqual(moved);

    const trail = await demoBackend.listRideLocations(ADMIN, req.id);
    expect(trail.some((p) => p.location.lat === moved.lat && p.location.lng === moved.lng)).toBe(true);
  });

  it("keeps location history admin-only and stops after the ride ends", async () => {
    const req = await liveRide();
    expect(await demoBackend.listRideLocations(C, req.id)).toHaveLength(0);

    await droveToDestination(B, req.id);
    await demoBackend.endRide(B, req.id);
    expect(await demoBackend.reportLocation(B, req.id, { lat: 23.7, lng: 90.3 })).toBe(false);
  });
});

describe("parcel details", () => {
  it("stores the receiver office and keeps parcels charge-free", async () => {
    const req = await demoBackend.createRequest(A, rideInput("parcel", "Room 402, CSE Dept"));
    expect(req.parcel?.receiver_office).toBe("Room 402, CSE Dept");
    expect(req.parcel?.receiver_name).toBe("Prof. Rahman");

    await demoBackend.acceptRequest(B, req.id);
    await droveToDestination(B, req.id);
    await demoBackend.endRide(B, req.id);
    expect(await demoBackend.listMyCharges(A)).toHaveLength(0);
  });
});
