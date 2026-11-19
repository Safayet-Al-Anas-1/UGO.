# ASSUMPTIONS

## Geo
- ULAB_CAMPUS = { lat: 23.7465, lng: 90.3762 }. TODO: confirm exact lat/lng.
- DHAKA_BOUNDS = lat 23.60–23.92, lng 90.30–90.52. Out-of-bounds → warn & reject.

## Identity / eKYC
- Face verification ships as `MockFaceVerificationProvider` → always returns
  `pending`, routed to manual admin review. Real provider (AWS Rekognition, etc.)
  plugs into `FaceVerificationProvider`.
- ID card + selfies live in PRIVATE buckets `id-cards`, `selfies`. Raw liveness
  frames deleted after a verification row is finalized.
- ULAB email (@ulab.edu.bd) is encouraged, not required.

## Money
- Currency BDT (৳). Per-kilometre pricing, **rounded down** to the nearest 5
  (76.5 → 75, 90.5 → 90, 81.5 → 80).
- bike = floor5(km × 19)
- car  = floor5(km × 20 × seats); seats 1–4; full car = 4 seats
- parcel = floor5(car-seat fare × 0.6)
- Platform charge per completed ride (passenger pays): 2 TK under 50,
  4 TK under 100, 5 TK from 100. Parcels exempt. Unpaid charges accrue; a
  reminder appears after 10 unpaid rides. Admin may mark paid or temporarily
  suspend the account (blocks booking and accepting).
- NOTE: the brief says bike 19 TK/km but its worked example uses 17 TK/km
  (17 × 4.5 = 76.5 → 75). The code follows the explicit 19 TK/km; change
  `PRICING.bikePerKm` in `config/pricing.config.ts` to 17 if the example is
  authoritative.
- Cash only; bKash/Nagad stubs.

## Behaviour
- Unverified users can browse but cannot book/post.
- Moments expire after 24h (Edge cron soft-delete); `is_highlight=true` persists.
- Phone numbers masked unless a trip is active.
- Language default English; Bangla toggle persisted in AsyncStorage.

## Data
- Seed: 3 riders, 2 providers (1 bike, 1 car), 2 trips, a few moments/posts.
- DB types generated via `supabase gen types typescript` (a lightweight manual
  subset ships in lib/types.ts for M1).