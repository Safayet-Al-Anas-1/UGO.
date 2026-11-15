import { PRICING, type PricingConfig } from "./pricing.config";

export type VehicleOption = "bike" | "car_seat" | "full_car";

export const roundToNearest = (value: number, unit: number): number =>
  Math.round(value / unit) * unit;

export function carSeatFare(distanceKm: number, durationMin: number, cfg: PricingConfig = PRICING): number {
  const raw = cfg.car.baseFare + cfg.car.perKm * distanceKm + cfg.car.perMin * durationMin;
  return roundToNearest(Math.max(cfg.car.minFare, raw), cfg.roundTo);
}

export function bikeSeatFare(distanceKm: number, durationMin: number, cfg: PricingConfig = PRICING): number {
  return roundToNearest(carSeatFare(distanceKm, durationMin, cfg) * cfg.bikeDiscountFactor, cfg.roundTo);
}

export function fullCarFare(distanceKm: number, durationMin: number, cfg: PricingConfig = PRICING): number {
  return carSeatFare(distanceKm, durationMin, cfg) * cfg.fullCarSeats;
}

export function providerEarnings(fare: number, cfg: PricingConfig = PRICING): number {
  return Math.round(fare * (1 - cfg.commissionRate));
}

export function quote(distanceKm: number, durationMin: number, cfg: PricingConfig = PRICING) {
  return {
    bike: bikeSeatFare(distanceKm, durationMin, cfg),
    carSeat: carSeatFare(distanceKm, durationMin, cfg),
    fullCar: fullCarFare(distanceKm, durationMin, cfg),
  };
}
