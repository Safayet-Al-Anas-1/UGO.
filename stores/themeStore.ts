/**
 * Theme preference: System / Light / Dark.
 *
 * "System" follows the phone or browser setting and updates live. The choice is
 * saved to localStorage on web and AsyncStorage on native, and restored before
 * the first paint (web: synchronously at module load; native: the moment the
 * async read resolves, which is before the animated splash has finished).
 */
import { create } from "zustand";
import { Appearance, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { setActiveScheme, type ResolvedScheme, type ThemeMode } from "@/constants/theme";

const STORAGE_KEY = "ugo.theme";
/** Read by the inline pre-paint script in app/+html.tsx and public/index.html. */
const LIGHT_META = "#F4F6FC";
const DARK_META = "#0B0F17";

function systemScheme(): ResolvedScheme {
  if (Platform.OS === "web") {
    if (typeof window === "undefined") return "light";
    return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
  }
  return Appearance.getColorScheme() === "dark" ? "dark" : "light";
}

function readSavedMode(): ThemeMode {
  if (Platform.OS !== "web") return "system";
  try {
    const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(STORAGE_KEY);
    return saved === "light" || saved === "dark" || saved === "system" ? saved : "system";
  } catch {
    return "system";
  }
}

/** Web side-effects: html[data-theme], the theme-color meta and the page background. */
function applyWebTheme(resolved: ResolvedScheme): void {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
  const color = resolved === "dark" ? DARK_META : LIGHT_META;
  // While the splash paints, the browser chrome stays the splash blue: the gate
  // swaps it once the loader is gone (components/SplashGate.tsx).
  if (!document.getElementById("ugo-splash")) {
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    if (metas.length === 0) {
      const meta = document.createElement("meta");
      meta.setAttribute("name", "theme-color");
      meta.setAttribute("content", color);
      document.head.appendChild(meta);
    } else {
      metas.forEach((meta) => meta.setAttribute("content", color));
    }
  }
  document.body?.style.setProperty("background-color", resolved === "dark" ? DARK_META : LIGHT_META);
}

interface ThemeState {
  mode: ThemeMode;
  resolved: ResolvedScheme;
  setMode: (mode: ThemeMode) => void;
  /** Restores the saved choice and starts following the system setting. */
  hydrate: () => Promise<void>;
}

const initialMode = readSavedMode();
const initialResolved: ResolvedScheme = initialMode === "system" ? systemScheme() : initialMode;
setActiveScheme(initialResolved);

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: initialMode,
  resolved: initialResolved,

  setMode: (mode) => {
    const resolved: ResolvedScheme = mode === "system" ? systemScheme() : mode;
    setActiveScheme(resolved);
    applyWebTheme(resolved);
    set({ mode, resolved });
    // Persist, but never block the repaint on storage.
    if (Platform.OS === "web") {
      try {
        localStorage.setItem(STORAGE_KEY, mode);
      } catch {
        // Private mode: the choice lasts for this session only.
      }
    } else {
      void AsyncStorage.setItem(STORAGE_KEY, mode).catch(() => undefined);
    }
  },

  hydrate: async () => {
    // Web reads localStorage synchronously (the pre-paint script used the same
    // key); native reads AsyncStorage.
    let mode: ThemeMode = readSavedMode();
    if (Platform.OS !== "web") {
      try {
        const saved = await AsyncStorage.getItem(STORAGE_KEY);
        if (saved === "light" || saved === "dark" || saved === "system") mode = saved;
      } catch {
        // Keep the system default.
      }
    }
    const restored: ResolvedScheme = mode === "system" ? systemScheme() : mode;
    setActiveScheme(restored);
    applyWebTheme(restored);
    set({ mode, resolved: restored });

    // Follow the device while the choice is "System" (and re-resolve when it
    // changes from Light/Dark back to System is handled in setMode).
    const onChange = () => {
      if (get().mode !== "system") return;
      const resolved = systemScheme();
      setActiveScheme(resolved);
      applyWebTheme(resolved);
      set({ resolved });
    };

    if (Platform.OS === "web") {
      if (typeof window === "undefined") return;
      window.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener?.("change", onChange);
      return;
    }
    Appearance.addChangeListener(onChange);
  },
}));
