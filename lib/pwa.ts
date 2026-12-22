/**
 * PWA helpers (web only).
 *
 * The service worker only precaches static build output. It never intercepts
 * navigations, Supabase requests, auth redirects or private Storage objects —
 * see public/sw.js for the allow-list.
 */

/** Registers /sw.js in production builds. Silently no-ops anywhere else. */
export async function registerServiceWorker(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  // Expo dev serves the bundle from a websocket and must never be cached.
  if (process.env.NODE_ENV !== "production") return;
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    // A PWA is progressive: the app works identically without the worker.
  }
}

/** True when the page is running as an installed app (Home Screen / desktop). */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const displayMode = window.matchMedia?.("(display-mode: standalone)")?.matches ?? false;
  const iosStandalone = (window.navigator as { standalone?: boolean }).standalone === true;
  return displayMode || iosStandalone;
}
