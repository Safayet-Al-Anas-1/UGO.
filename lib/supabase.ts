import "react-native-url-polyfill/auto";
import { Platform } from "react-native";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Database } from "./types";
import { authStorage } from "./sessionStorage";
import { createDemoClient } from "./demoClient";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabaseUrl = url;
// Public anon key: needed as the `apikey` header when calling Edge Functions.
export const supabaseAnonKey = anon;
export const isSupabaseConfigured = url.startsWith("https://") && anon.length > 20;
export const isDemoMode = !isSupabaseConfigured;

export const supabase: SupabaseClient<Database> = isSupabaseConfigured
  ? createClient<Database>(url, anon, {
      auth: {
        // Web: localStorage. Native: expo-secure-store (see lib/sessionStorage.ts).
        storage: authStorage,
        autoRefreshToken: true,
        persistSession: true,
        // Google OAuth returns to the web app with the tokens in the URL; only
        // the browser build should read them. Native handles the deep link
        // itself (see lib/googleAuth.ts).
        detectSessionInUrl: Platform.OS === "web",
      },
    })
  : (createDemoClient() as unknown as SupabaseClient<Database>);