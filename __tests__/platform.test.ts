import AsyncStorage from "@react-native-async-storage/async-storage";
import { demoBackend, DEMO_MEMBERS, DEMO_ADMIN, type CreateRequestInput } from "@/lib/demoBackend";
import { platformChargeFor, PRICING } from "@/config/pricing";
import type { ServiceType } from "@/lib/types";

const ADMIN = DEMO_ADMIN.id;
const A = DEMO_MEMBERS[0].id; // passenger
const B = DEMO_MEMBERS[1].id; // driver
const C = DEMO_MEMBERS[2].id; // bystander

const rideInput = (service: ServiceType = "car"): CreateRequestInput => ({
  service,
  pickup: { lat: 23.7806, lng: 90.4142 },
  pickup_label: "Gulshan 1",
  destination: { lat: 23.7646, lng: 90.359 },
  destination_label: "ULAB Campus",
  parcel:
    service === "parcel"
      ? { receiver_name: "Imran Khan", receiver_phone: "+8801700000000", size: "small", weight_kg: 1.2, note: null, photo_path: null }
      : null,
});

async function completeRide(passenger: string, driver: string, service: ServiceType = "bike") {
  const req = await demoBackend.createRequest(passenger, rideInput(service));
  const accepted = await demoBackend.acceptRequest(driver, req.id);
  expect(accepted.ok).toBe(true);
  await demoBackend.advanceRequest(driver, req.id, "completed");
  return req;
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

describe("platform charges", () => {
  it("bills the passenger once when a ride completes", async () => {
    const req = await completeRide(A, B);
    const charges = await demoBackend.listMyCharges(A);
    expect(charges).toHaveLength(1);
    expect(charges[0].request_id).toBe(req.id);
    expect(charges[0].amount).toBe(platformChargeFor(req.fare));
    expect(charges[0].paid).toBe(false);

    // Completing again must not double-bill.
    await demoBackend.advanceRequest(B, req.id, "completed");
    expect(await demoBackend.listMyCharges(A)).toHaveLength(1);
  });

  it("does not charge for parcels", async () => {
    await completeRide(A, B, "parcel");
    expect(await demoBackend.listMyCharges(A)).toHaveLength(0);
  });

  it("reminds the passenger after the configured number of unpaid rides", async () => {
    for (let i = 0; i < PRICING.reminderAfterUnpaidRides; i++) {
      await completeRide(A, B);
    }
    const summary = await demoBackend.getPlatformSummary(A);
    expect(summary.unpaidCount).toBe(PRICING.reminderAfterUnpaidRides);
    expect(summary.due).toBeGreaterThan(0);
    const notes = await demoBackend.listNotifications(A);
    expect(notes.some((n) => n.category === "system" && /unpaid Ugo charges/.test(n.text))).toBe(true);
  });
});

describe("suspension", () => {
  it("blocks creating and accepting rides while suspended", async () => {
    expect(await demoBackend.setUserSuspended(ADMIN, A, true, "Unpaid charges")).toBe(true);
    expect((await demoBackend.getPlatformSummary(A)).suspended).toBe(true);

    await expect(demoBackend.createRequest(A, rideInput("car"))).rejects.toThrow("suspended");

    const open = await demoBackend.createRequest(B, rideInput("car"));
    const res = await demoBackend.acceptRequest(A, open.id);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("suspended");

    expect(await demoBackend.setUserSuspended(ADMIN, A, false)).toBe(true);
    expect((await demoBackend.getPlatformSummary(A)).suspended).toBe(false);
    await expect(demoBackend.createRequest(A, rideInput("car"))).resolves.toBeTruthy();
  });

  it("only the admin can suspend or mark charges paid", async () => {
    await completeRide(A, B);
    expect(await demoBackend.setUserSuspended(B, A, true)).toBe(false);
    expect(await demoBackend.markChargesPaid(B, A)).toBe(false);
    expect((await demoBackend.listAdminSummaries(B))).toHaveLength(0);
    expect((await demoBackend.getPlatformSummary(A)).unpaidCount).toBe(1);

    expect(await demoBackend.markChargesPaid(ADMIN, A)).toBe(true);
    expect((await demoBackend.getPlatformSummary(A)).unpaidCount).toBe(0);
  });
});

describe("admin console data", () => {
  it("summarises rides, earnings and dues per member", async () => {
    await completeRide(A, B);
    await completeRide(C, B);
    const rows = await demoBackend.listAdminSummaries(ADMIN);
    const a = rows.find((r) => r.profile.id === A);
    const b = rows.find((r) => r.profile.id === B);
    expect(a?.ridesTaken).toBe(1);
    expect(a?.unpaidCount).toBe(1);
    expect(b?.ridesGiven).toBe(2);
    expect(b?.earnings).toBeGreaterThan(0);
    expect(rows.some((r) => r.profile.is_admin)).toBe(false);
  });

  it("lets the admin message a member in a real chat", async () => {
    const convId = await demoBackend.adminMessage(ADMIN, A, "Please clear your Ugo charges.");
    expect(convId).toBeTruthy();
    const messages = await demoBackend.listMessages(convId!);
    expect(messages.some((m) => m.sender_id === ADMIN && /clear your Ugo charges/.test(m.text ?? ""))).toBe(true);
    const notes = await demoBackend.listNotifications(A);
    expect(notes.some((n) => n.target_type === "chat" && n.target_id === convId)).toBe(true);
  });

  it("keeps the admin out of member notification fan-out", async () => {
    await demoBackend.createRequest(A, rideInput("car"));
    expect(await demoBackend.listNotifications(ADMIN)).toHaveLength(0);
  });
});
