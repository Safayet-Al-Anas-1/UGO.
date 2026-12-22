/**
 * "Install" on Android and desktop Chrome/Edge.
 *
 * The browser fires `beforeinstallprompt` when the app is installable; the event
 * has to be captured before React renders and reused later by a button, so it is
 * held at module scope. It can fire before this module is imported, which is why
 * the listener is registered on import rather than in an effect.
 *
 * iPhone never fires the event: Safari installs only through its Share sheet, so
 * `canInstall()` stays false there and the page shows those steps instead.
 */
import { useSyncExternalStore } from "react";
import { isStandalone } from "./pwa";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredEvent: BeforeInstallPromptEvent | null = null;
let installedInSession = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredEvent = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    installedInSession = true;
    deferredEvent = null;
    emit();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function canInstall(): boolean {
  return deferredEvent !== null && !installedInSession;
}

export function isInstalledApp(): boolean {
  return installedInSession || isStandalone();
}

/** Opens the browser's own install prompt. Returns what the user chose. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const event = deferredEvent;
  if (!event) return "unavailable";
  deferredEvent = null;
  emit();
  try {
    await event.prompt();
    const choice = await event.userChoice;
    return choice.outcome;
  } catch {
    return "unavailable";
  }
}

export function useInstallPrompt(): { canInstall: boolean; isInstalled: boolean } {
  const available = useSyncExternalStore(subscribe, canInstall, () => false);
  const installed = useSyncExternalStore(subscribe, isInstalledApp, () => false);
  return { canInstall: available, isInstalled: installed };
}
