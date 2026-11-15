import { create } from "zustand";
import type { LatLng } from "@/lib/dhaka";

export type BookingIntent = {
  point: LatLng;
  label: string;
  at: number;
};

interface BookingIntentState {
  destination: BookingIntent | null;
  request: (point: LatLng, label: string) => void;
  clear: () => void;
}

// Global search picks a place, home opens the booking sheet prefilled with it.
export const useBookingIntent = create<BookingIntentState>((set) => ({
  destination: null,
  request: (point, label) => set({ destination: { point, label, at: Date.now() } }),
  clear: () => set({ destination: null }),
}));
