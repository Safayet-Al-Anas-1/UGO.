import "react-native-url-polyfill/auto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Database } from "./types";
import { createDemoClient } from "./demoClient";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabaseUrl = url;
export const isSupabaseConfigured = url.startsWith("https://") && anon.length > 20;
export const isDemoMode = !isSupabaseConfigured;

export const supabase: SupabaseClient<Database> = isSupabaseConfigured
  ? createClient<Database>(url, anon, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : (createDemoClient() as unknown as SupabaseClient<Database>);