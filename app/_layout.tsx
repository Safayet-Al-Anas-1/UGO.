import "react-native-gesture-handler";
import "react-native-url-polyfill/auto";
import React, { useEffect } from "react";
import { Linking, Platform } from "react-native";
import { router as appRouter, Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isDemoMode, supabase } from "@/lib/supabase";
import { backend } from "@/lib/backend";
import { isUlabEmail } from "@/lib/email";
import { finishAuthRedirect } from "@/lib/googleAuth";
import { loadProfile } from "@/lib/profile";
import { isOnboardedUser } from "@/lib/onboarding";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore } from "@/stores/dataStore";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useThemeStore } from "@/stores/themeStore";
import { colors, useThemeScheme } from "@/constants/theme";
import { i18n, restoreLocale } from "@/i18n";
import { MomentViewerHost } from "@/features/moments/MomentViewer";
import { WebStyles } from "@/components/WebStyles";
import { ToastHost } from "@/components/Toast";
import { toast } from "@/stores/toastStore";
import { SplashGate } from "@/components/SplashGate";
import { UpdateNotice } from "@/components/UpdateNotice";

const queryClient = new QueryClient();

function useProtectedRoute() {
  const { session, profileError, loading, onboardingCompleted } = useAuthStore();
  const segments = useSegments() as string[];
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const inAuth = segments[0] === "(auth)";
    const inOnboarding = segments[0] === "(onboarding)";
    // The password-reset flow verifies an email code, which briefly creates a
    // session. It must be allowed to finish inside (auth).
    const inReset = inAuth && segments[1] === "forgot";

    if (!session) {
      if (!inAuth && !inOnboarding) router.replace("/(auth)/login");
      return;
    }

    // The account's onboarding flag is the single routing source of truth. A
    // profile with names is not enough: names are saved inside onboarding.
    if (onboardingCompleted === null) {
      if (profileError && !inAuth) router.replace("/");
      return;
    }

    if (!onboardingCompleted) {
      if (inReset) return;
      if (profileError) {
        router.replace("/");
        return;
      }
      if (!inOnboarding) router.replace("/(onboarding)");
      return;
    }

    // Finished students can never re-enter onboarding (or the sign-in pages).
    if (inOnboarding || (inAuth && !inReset)) router.replace("/(tabs)");
  }, [session, profileError, loading, onboardingCompleted, segments, router]);
}

export default function RootLayout() {
  const loading = useAuthStore((s) => s.loading);
  const setSession = useAuthStore((s) => s.setSession);
  const setProfile = useAuthStore((s) => s.setProfile);
  const setProfileError = useAuthStore((s) => s.setProfileError);
  const setLoading = useAuthStore((s) => s.setLoading);
  const setOnboardingCompleted = useAuthStore((s) => s.setOnboardingCompleted);
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const sessionEmail = useAuthStore((s) => s.session?.user.email ?? "");
  const initData = useDataStore((s) => s.init);
  const hydrateTheme = useThemeStore((s) => s.hydrate);
  const scheme = useThemeScheme();

  // Restore the saved appearance and start following the system setting.
  useEffect(() => {
    void hydrateTheme();
  }, [hydrateTheme]);

  useEffect(() => {
    if (actorId) void initData(actorId);
  }, [actorId, initData]);

  // Only @ulab.edu.bd accounts get a session. The server also blocks the
  // sign-up (supabase/migrations/0011); this closes the existing-account case
  // from a Google sign-in.
  useEffect(() => {
    if (!sessionEmail || isDemoMode) return;
    if (isUlabEmail(sessionEmail)) return;
    void supabase.auth.signOut().then(() => {
      appRouter.replace({ pathname: "/(auth)/login", params: { error: "google_domain" } });
    });
  }, [sessionEmail]);

  // Native Google sign-in comes back on the app's own URL scheme; the web build
  // is handled by supabase-js.

  useEffect(() => {
    let mounted = true;

    async function boot() {
      try {
        await restoreLocale();
        await backend.ensureSeeded();
        const { data, error } = await supabase.auth.getSession();
        if (!mounted) return;
        if (error) throw error;

        // A saved session is trusted only if the server still knows it (the
        // password was reset elsewhere, the account was deleted, or the token
        // was revoked). Then the app signs out and says so.
        let session = data.session;
        let user = session?.user ?? null;
        if (session && !isDemoMode) {
          const { data: userData, error: userError } = await supabase.auth.getUser();
          if (userError && (userError.status ?? 0) >= 400 && (userError.status ?? 0) < 500) {
            await supabase.auth.signOut({ scope: "local" });
            session = null;
            user = null;
            if (mounted) toast(i18n.t("auth.sessionExpired"), "info");
          } else if (userData.user) {
            user = userData.user;
          }
        }

        setSession(session);
        if (session) {
          const loaded = await loadProfile(session.user.id);
          setOnboardingCompleted(isOnboardedUser(user, loaded));
        } else {
          setProfile(null);
          setOnboardingCompleted(null);
        }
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
        setOnboardingCompleted(null);
        // Signing out also clears a half-finished sign-up draft.
        void useOnboardingStore.getState().reset();
        return;
      }
      if (event === "SIGNED_IN") setLoading(true);
      void (async () => {
        const loaded = await loadProfile(session.user.id);
        let user = session.user;
        try {
          const { data: fresh } = await supabase.auth.getUser();
          if (fresh.user) user = fresh.user;
        } catch {
          // The cached user still carries the previous metadata.
        }
        setOnboardingCompleted(isOnboardedUser(user, loaded));
        if (event === "SIGNED_IN") setLoading(false);
      })();
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [setSession, setProfile, setProfileError, setLoading, setOnboardingCompleted]);

  // Native Google sign-in comes back on the app's own URL scheme, so the tokens
  // are handed to Supabase here. The web build lets supabase-js do it.
  useEffect(() => {
    if (Platform.OS === "web") return;
    void Linking.getInitialURL().then((url) => {
      if (url) void finishAuthRedirect(url);
    });
    const subscription = Linking.addEventListener("url", ({ url }) => {
      void finishAuthRedirect(url);
    });
    return () => subscription.remove();
  }, []);

  useProtectedRoute();

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
        <WebStyles />
        {/* The app mounts behind the splash so routing and boot happen while it
            animates; SplashGate reveals it only when the animation and boot are
            both finished. */}
        <SplashGate ready={!loading}>
          <Stack
            screenOptions={{
              headerShown: false,
              // The navigator background, so a screen swap never flashes white in dark mode.
              contentStyle: { backgroundColor: colors.background },
            }}
          />
        </SplashGate>
        <MomentViewerHost />
        <ToastHost />
        <UpdateNotice enabled={!loading} />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}