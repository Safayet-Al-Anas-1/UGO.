/**
 * Splash gate — decides when the app becomes interactive.
 *
 * The next screen is shown only when BOTH are true:
 *   1. the splash animation has finished, and
 *   2. application boot has finished (locale, demo seed, Supabase session, profile).
 *
 * If boot wins, only the rest of the animation is awaited. If boot is slow, the
 * animation still completes and holds the finished logo — no frozen UI, no
 * spinner-over-splash double.
 *
 * The animation plays once per cold start: this component is mounted by the root
 * layout, which stays mounted while the user navigates, opens modals or switches
 * tabs.
 *
 * Web has no React splash at all: public/index.html (+ app/+html.tsx) paints a
 * pure-CSS loader that is removed from the DOM here once the app is ready.
 */
import React, { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import * as NativeSplash from "expo-splash-screen";
import { SPLASH_TOTAL_MS } from "@/config/branding";
import { registerServiceWorker } from "@/lib/pwa";
import { AnimatedSplash } from "./SplashScreen";

// Hold the native splash screen until the animated one has painted. Both use the
// same background colour, so the hand-off is invisible instead of a flash.
if (Platform.OS !== "web") {
  void NativeSplash.preventAutoHideAsync().catch(() => {
    // Already hidden (fast refresh) — nothing to do.
  });
}

function hideNativeSplash() {
  if (Platform.OS === "web") return;
  void NativeSplash.hideAsync().catch(() => {});
}

export function SplashGate({ ready, children }: { ready: boolean; children: React.ReactNode }) {
  const isWeb = Platform.OS === "web";
  const [finished, setFinished] = useState(isWeb);
  // When the CSS loader is allowed to be removed: mount time + the splash
  // timeline. Stored in a ref so the value is decided once, in an effect.
  const loaderReadyAt = useRef(0);

  useEffect(() => {
    loaderReadyAt.current = Date.now() + SPLASH_TOTAL_MS;
  }, []);

  useEffect(() => {
    if (isWeb) void registerServiceWorker();
  }, [isWeb]);

  // Web: drop the CSS loader once boot is done and the loader has had its
  // minimum on-screen time, so the app is never revealed mid-animation.
  useEffect(() => {
    if (!isWeb || !ready) return;
    const wait = Math.max(0, loaderReadyAt.current - Date.now());
    const timer = setTimeout(() => {
      if (typeof document !== "undefined") {
        const loader = document.getElementById("ugo-splash");
        if (loader) {
          loader.style.opacity = "0";
          setTimeout(() => loader.remove(), 420);
        }
        // Browser chrome follows the active theme now that the splash is gone.
        const dark = document.documentElement.dataset.theme === "dark";
        document
          .querySelectorAll('meta[name="theme-color"]')
          .forEach((meta) => meta.setAttribute("content", dark ? "#0B0F17" : "#F4F6FC"));
      }
      setFinished(true);
    }, wait);
    return () => clearTimeout(timer);
  }, [isWeb, ready]);

  if (isWeb || finished) return <>{children}</>;

  return (
    <View style={styles.root}>
      {children}
      <AnimatedSplash ready={ready} onReady={hideNativeSplash} onFinish={() => setFinished(true)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
