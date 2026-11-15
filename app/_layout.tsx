import "react-native-gesture-handler";
import "react-native-url-polyfill/auto";
import React, { useEffect } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { backend } from "@/lib/backend";
import { loadProfile } from "@/lib/profile";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore } from "@/stores/dataStore";
import { useLocationStore } from "@/stores/locationStore";
import { restoreLocale } from "@/i18n";
import { MomentViewerHost } from "@/features/moments/MomentViewer";
import { WebStyles } from "@/components/WebStyles";
import { ToastHost } from "@/components/Toast";

const queryClient = new QueryClient();

function useProtectedRoute() {
  const { session, profile, profileError, loading } = useAuthStore();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const inAuth = segments[0] === "(auth)";
    const inOnboarding = segments[0] === "(onboarding)";

    if (!session) {
      if (!inAuth) router.replace("/(auth)/login");
      return;
    }
    if (!profile) {
      if (profileError) router.replace("/");
      else if (!inOnboarding) router.replace("/(onboarding)");
      return;
    }
    if (inAuth || inOnboarding) router.replace("/(tabs)");
  }, [session, profile, profileError, loading, segments, router]);
}

export default function RootLayout() {
  const setSession = useAuthStore((s) => s.setSession);
  const setProfile = useAuthStore((s) => s.setProfile);
  const setProfileError = useAuthStore((s) => s.setProfileError);
  const setLoading = useAuthStore((s) => s.setLoading);
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const initData = useDataStore((s) => s.init);

  useEffect(() => {
    if (actorId) void initData(actorId);
  }, [actorId, initData]);

  useEffect(() => {
    void useLocationStore.getState().init();
  }, []);

  useEffect(() => {
    let mounted = true;

    async function boot() {
      try {
        await restoreLocale();
        await backend.ensureSeeded();
        const { data, error } = await supabase.auth.getSession();
        if (!mounted) return;
        if (error) throw error;
        setSession(data.session);
        if (data.session) await loadProfile(data.session.user.id);
        else setProfile(null);
      } catch (e: unknown) {
        if (mounted) setProfileError(e instanceof Error ? e.message : "Failed to restore session");
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void boot();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      if (!session) {
        setProfile(null);
        return;
      }
      if (event === "SIGNED_IN") {
        setLoading(true);
        void loadProfile(session.user.id).finally(() => setLoading(false));
      } else {
        void loadProfile(session.user.id);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [setSession, setProfile, setProfileError, setLoading]);

  useProtectedRoute();

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <WebStyles />
        <Stack screenOptions={{ headerShown: false }} />
        <MomentViewerHost />
        <ToastHost />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}