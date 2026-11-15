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
- Currency BDT (৳). Fares rounded to nearest 5.
- car_seat = max(min, base + per_km*km + per_min*min) → round5
  bike_seat = round5(car_seat * 0.85)
  full_car  = car_seat * 4
- Platform commission configurable, default 0% (MVP). Cash only; bKash/Nagad stubs.

## Behaviour
- Unverified users can browse but cannot book/post.
- Moments expire after 24h (Edge cron soft-delete); `is_highlight=true` persists.
- Phone numbers masked unless a trip is active.
- Language default English; Bangla toggle persisted in AsyncStorage.

## Data
- Seed: 3 riders, 2 providers (1 bike, 1 car), 2 trips, a few moments/posts.
- DB types generated via `supabase gen types typescript` (a lightweight manual
  subset ships in lib/types.ts for M1).