import { PRICING, type PricingConfig } from "./pricing.config";

export { PRICING, type PricingConfig };

export type VehicleOption = "bike" | "car_seat" | "full_car" | "parcel";

/** Fares are always rounded down to a friendly note (76.5 → 75, 90.5 → 90). */
export const floorTo = (value: number, unit: number): number => Math.floor(value / unit + 1e-9) * unit;

export const clampSeats = (seats: number, cfg: PricingConfig = PRICING): number =>
  Math.min(cfg.fullCarSeats, Math.max(1, Math.round(seats || 1)));

export function bikeFare(distanceKm: number, cfg: PricingConfig = PRICING): number {
  return floorTo(distanceKm * cfg.bikePerKm, cfg.roundTo);
}

/** One car seat (per kilometre). */
export function carSeatFare(distanceKm: number, cfg: PricingConfig = PRICING): number {
  return floorTo(distanceKm * cfg.carPerKmPerSeat, cfg.roundTo);
}

export function carFare(distanceKm: number, seats: number, cfg: PricingConfig = PRICING): number {
  return floorTo(distanceKm * cfg.carPerKmPerSeat * clampSeats(seats, cfg), cfg.roundTo);
}

export function fullCarFare(distanceKm: number, cfg: PricingConfig = PRICING): number {
  return carFare(distanceKm, cfg.fullCarSeats, cfg);
}

export function parcelFare(distanceKm: number, cfg: PricingConfig = PRICING): number {
  return floorTo(distanceKm * cfg.parcelPerKm, cfg.roundTo);
}

/** ULAB GO!'s own charge on a completed ride, billed to the passenger (the rider/acceptor). */
export function platformChargeFor(fare: number, cfg: PricingConfig = PRICING): number {
  if (fare < 50) return cfg.platformFee.under50;
  if (fare < 100) return cfg.platformFee.under100;
  if (fare < 1000) return cfg.platformFee.from100;
  return cfg.platformFee.from1000;
}

export function quote(distanceKm: number, cfg: PricingConfig = PRICING) {
  return {
    bike: bikeFare(distanceKm, cfg),
    carSeat: carSeatFare(distanceKm, cfg),
    fullCar: fullCarFare(distanceKm, cfg),
    parcel: parcelFare(distanceKm, cfg),
  };
}
