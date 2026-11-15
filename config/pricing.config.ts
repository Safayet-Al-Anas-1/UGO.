export interface PricingConfig {
  car: { baseFare: number; perKm: number; perMin: number; minFare: number };
  bikeDiscountFactor: number;
  fullCarSeats: number;
  commissionRate: number;
  roundTo: number;
}

export const PRICING: PricingConfig = {
  car: { baseFare: 50, perKm: 25, perMin: 2, minFare: 60 },
  bikeDiscountFactor: 0.85,
  fullCarSeats: 4,
  commissionRate: 0,
  roundTo: 5,
};
