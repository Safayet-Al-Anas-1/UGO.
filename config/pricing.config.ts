export interface PricingConfig {
  bikePerKm: number;
  carPerKmPerSeat: number;
  fullCarSeats: number;
  parcelFactor: number;
  roundTo: number;
  platformFee: {
    under50: number;
    under100: number;
    from100: number;
  };
  reminderAfterUnpaidRides: number;
}

export const PRICING: PricingConfig = {
  bikePerKm: 19,
  carPerKmPerSeat: 20,
  fullCarSeats: 4,
  parcelFactor: 0.6,
  roundTo: 5,
  platformFee: { under50: 2, under100: 4, from100: 5 },
  reminderAfterUnpaidRides: 10,
};
