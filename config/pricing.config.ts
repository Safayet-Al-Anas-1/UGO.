export interface PricingConfig {
  bikePerKm: number;
  carPerKmPerSeat: number;
  fullCarSeats: number;
  parcelPerKm: number;
  roundTo: number;
  platformFee: {
    under50: number;
    under100: number;
    from100: number;
    from1000: number;
  };
  reminderAfterUnpaidRides: number;
}

export const PRICING: PricingConfig = {
  bikePerKm: 19,
  carPerKmPerSeat: 20,
  fullCarSeats: 4,
  parcelPerKm: 14,
  roundTo: 5,
  platformFee: { under50: 2, under100: 4, from100: 5, from1000: 8 },
  reminderAfterUnpaidRides: 10,
};
