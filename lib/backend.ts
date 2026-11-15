import { demoBackend } from "./demoBackend";
import { isDemoMode } from "./supabase";

// Domain API. In demo mode this is the local persistent server (atomic accept,
// backend fan-out, expiry, realtime). With Supabase keys configured the same
// surface is served by Postgres + triggers + realtime (see supabase/migrations).
export const backend = demoBackend;
export { isDemoMode };