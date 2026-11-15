import { carSeatFare, bikeSeatFare, fullCarFare, roundToNearest, quote } from "@/config/pricing";
import { PRICING } from "@/config/pricing.config";

describe("rounding", () => {
  it("rounds to nearest 5", () => {
    expect(roundToNearest(127, 5)).toBe(125);
    expect(roundToNearest(128, 5)).toBe(130);
    expect(roundToNearest(130, 5)).toBe(130);
  });
});

describe("car seat fare", () => {
  it("applies base + per_km + per_min", () => {
    expect(carSeatFare(4, 10)).toBe(170);
  });
  it("enforces min fare", () => {
    expect(carSeatFare(0, 0)).toBe(60);
  });
});

describe("bike vs car relationship", () => {
  it("bike = 85% of car seat (within rounding)", () => {
    const km = 6, min = 15;
    const car = carSeatFare(km, min);
    const bike = bikeSeatFare(km, min);
    expect(bike).toBe(roundToNearest(car * PRICING.bikeDiscountFactor, PRICING.roundTo));
    expect(Math.abs(bike - car * 0.85)).toBeLessThanOrEqual(PRICING.roundTo / 2);
  });
});

describe("full car", () => {
  it("full car = 4× car seat", () => {
    const km = 7, min = 20;
    expect(fullCarFare(km, min)).toBe(carSeatFare(km, min) * 4);
  });
});

describe("quote()", () => {
  it("returns consistent options", () => {
    const q = quote(5, 12);
    expect(q.fullCar).toBe(q.carSeat * 4);
    expect(q.bike).toBeLessThan(q.carSeat);
  });
});
