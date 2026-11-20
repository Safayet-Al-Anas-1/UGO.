import { bikeFare, carFare, fullCarFare, parcelFare, platformChargeFor, clampSeats, floorTo, quote } from "@/config/pricing";
import { PRICING } from "@/config/pricing.config";

describe("floorTo", () => {
  it("rounds fares down to a friendly note", () => {
    expect(floorTo(76.5, 5)).toBe(75);
    expect(floorTo(90.5, 5)).toBe(90);
    expect(floorTo(81.5, 5)).toBe(80);
    expect(floorTo(90, 5)).toBe(90);
  });
  it("never rounds up", () => {
    expect(floorTo(84.99, 5)).toBe(80);
    expect(floorTo(0.4, 5)).toBe(0);
  });
});

describe("config", () => {
  it("uses the published rates", () => {
    expect(PRICING.bikePerKm).toBe(19);
    expect(PRICING.carPerKmPerSeat).toBe(20);
    expect(PRICING.fullCarSeats).toBe(4);
    expect(PRICING.parcelPerKm).toBe(14);
    expect(PRICING.roundTo).toBe(5);
  });
});

describe("bike fare", () => {
  it("is distance × 19 TK per km, floored", () => {
    // ULAB Permanent → Shimanto (4.5 km): 4.5 × 19 = 85.5 → 85.
    expect(bikeFare(4.5)).toBe(85);
    expect(bikeFare(10)).toBe(190);
    expect(bikeFare(0)).toBe(0);
  });
});

describe("car fare", () => {
  it("is 20 TK per seat per km, floored", () => {
    expect(carFare(4.5, 1)).toBe(90);
    expect(carFare(4.5, 2)).toBe(180);
    expect(carFare(4.5, 3)).toBe(270);
  });
  it("full car is all four seats", () => {
    expect(fullCarFare(4.5)).toBe(360);
    expect(fullCarFare(4.5)).toBe(carFare(4.5, 4));
  });
});

describe("seat clamping", () => {
  it("keeps seat counts between 1 and 4", () => {
    expect(clampSeats(0)).toBe(1);
    expect(clampSeats(1)).toBe(1);
    expect(clampSeats(4)).toBe(4);
    expect(clampSeats(9)).toBe(4);
    expect(clampSeats(2.4)).toBe(2);
  });
});

describe("parcel fare", () => {
  it("is distance × 14 TK per km, floored", () => {
    expect(parcelFare(4.5)).toBe(60); // 4.5 × 14 = 63 → 60
    expect(parcelFare(10)).toBe(140);
  });
});

describe("platform charge", () => {
  it("bills 2 / 4 / 5 TK by fare tier", () => {
    expect(platformChargeFor(0)).toBe(2);
    expect(platformChargeFor(49)).toBe(2);
    expect(platformChargeFor(50)).toBe(4);
    expect(platformChargeFor(99)).toBe(4);
    expect(platformChargeFor(100)).toBe(5);
    expect(platformChargeFor(250)).toBe(5);
  });
});

describe("quote()", () => {
  it("returns consistent options", () => {
    const q = quote(5);
    expect(q.fullCar).toBe(q.carSeat * 4);
    expect(q.bike).toBeLessThan(q.carSeat);
    expect(q.parcel).toBeLessThan(q.carSeat);
  });
});
