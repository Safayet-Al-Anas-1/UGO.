/**
 * The app's colour system — the one place colours are defined.
 *
 * Two palettes, the same keys: LIGHT is the original app palette, DARK is the
 * true-dark variant. Everything that paints reads `colors.*`, which always
 * resolves against the currently active palette, so a theme switch repaints the
 * whole app without touching a single screen's layout.
 *
 * To change a colour, edit LIGHT and DARK below (and the splash colours in
 * config/branding.ts, plus the CSS variables in config/splashHtml.ts,
 * app/+html.tsx and public/index.html). Nothing else holds a hex value.
 */
import { useMemo, useSyncExternalStore } from "react";

export interface Palette {
  brandYellow: string;
  brandSky: string;
  /** Icons, links and text accents — readable on both surfaces. */
  primary: string;
  /** Filled buttons and banners: always the brand blue. */
  primarySolid: string;
  /** Text/icons drawn on `primarySoft`. */
  primaryDark: string;
  primarySoft: string;
  accent: string;
  accentDark: string;
  accentSoft: string;
  secondary: string;
  background: string;
  surface: string;
  surfaceAlt: string;
  overlay: string;
  scrim: string;
  text: string;
  textMuted: string;
  textOnPrimary: string;
  border: string;
  borderStrong: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  /** Dark navy used for text drawn on yellow/accent surfaces. */
  navy: string;
  white: string;
  viz: readonly string[];
}

export const LIGHT: Palette = {
  brandYellow: "#F5B921",
  brandSky: "#3BA5DB",
  primary: "#1E56C8",
  primarySolid: "#1E56C8",
  primaryDark: "#123C95",
  primarySoft: "#E7EEFC",
  accent: "#F5B921",
  accentDark: "#C98F06",
  accentSoft: "#FFF4D6",
  secondary: "#3BA5DB",
  background: "#F4F6FC",
  surface: "#FFFFFF",
  surfaceAlt: "#EEF2FB",
  overlay: "#FFFFFF",
  scrim: "rgba(11,18,32,0.55)",
  text: "#101828",
  textMuted: "#5B6472",
  textOnPrimary: "#FFFFFF",
  border: "#E2E8F5",
  borderStrong: "#C7D2EC",
  success: "#16A34A",
  successSoft: "#E4F6EB",
  warning: "#F59E0B",
  warningSoft: "#FEF3DE",
  danger: "#DC2626",
  dangerSoft: "#FCE8E8",
  info: "#2563EB",
  infoSoft: "#E5EDFE",
  navy: "#0B1220",
  white: "#FFFFFF",
  viz: ["#1E56C8", "#F5B921", "#3BA5DB", "#16A34A", "#E0529C", "#7C4DFF", "#F97316", "#0EA5A5"],
};

/**
 * True dark: #0B0F17 background, #151B26 cards, brand blue on fills and brand
 * yellow on highlights. Text pairs were checked for contrast (WCAG AA):
 * text/background 15.6:1, text/surface 13.4:1, muted/surface 6.6:1,
 * primary(icon)/surface 5.3:1, navy-on-yellow 9.6:1.
 */
export const DARK: Palette = {
  brandYellow: "#F5B921",
  brandSky: "#3BA5DB",
  primary: "#5B8DEF",
  primarySolid: "#1E56C8",
  primaryDark: "#A9C6FF",
  primarySoft: "#16233D",
  accent: "#F5B921",
  accentDark: "#F5B921",
  accentSoft: "#2A2410",
  secondary: "#3BA5DB",
  background: "#0B0F17",
  surface: "#151B26",
  surfaceAlt: "#1D2534",
  overlay: "#151B26",
  scrim: "rgba(0,0,0,0.66)",
  text: "#E8EDF7",
  textMuted: "#98A4B8",
  textOnPrimary: "#FFFFFF",
  border: "#26303F",
  borderStrong: "#38455A",
  success: "#4ADE80",
  successSoft: "#10241A",
  warning: "#FBBF24",
  warningSoft: "#2A2110",
  danger: "#F87171",
  dangerSoft: "#2A1414",
  info: "#60A5FA",
  infoSoft: "#131F33",
  navy: "#0B1220",
  white: "#FFFFFF",
  viz: ["#5B8DEF", "#F5B921", "#3BA5DB", "#4ADE80", "#F472B6", "#A78BFA", "#FB923C", "#2DD4BF"],
};

export type ThemeMode = "system" | "light" | "dark";
export type ResolvedScheme = "light" | "dark";

let activeMode: ResolvedScheme = "light";
let version = 0;
const listeners = new Set<() => void>();

/** Called by stores/themeStore.ts whenever the resolved scheme changes. */
export function setActiveScheme(scheme: ResolvedScheme): void {
  if (scheme === activeMode) return;
  activeMode = scheme;
  version += 1;
  listeners.forEach((listener) => listener());
}

export function getActiveScheme(): ResolvedScheme {
  return activeMode;
}

export function getPalette(): Palette {
  return activeMode === "dark" ? DARK : LIGHT;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Live colour tokens. Every property resolves against the active palette at the
 * moment it is read, so styles built during a render always match the theme.
 * Never copy a value into a module-level constant: build styles with
 * `useThemedStyles()` instead.
 */
export const colors = new Proxy({} as Palette, {
  get: (_target, key: string) => getPalette()[key as keyof Palette],
}) as Palette;

/** The active scheme, re-rendering on change (for the splash and status bar). */
export function useThemeScheme(): ResolvedScheme {
  useSyncExternalStore(subscribe, () => version, () => 0);
  return activeMode;
}

/** Re-renders the component when the active theme changes; returns its palette. */
export function useTheme(): Palette {
  useSyncExternalStore(subscribe, () => version, () => 0);
  return getPalette();
}

/**
 * Turns a style factory into theme-aware styles:
 *
 *   const makeStyles = () => StyleSheet.create({ card: { backgroundColor: colors.surface } });
 *   const styles = useThemedStyles(makeStyles);
 */
export function useThemedStyles<T>(factory: () => T): T {
  const current = useSyncExternalStore(subscribe, () => version, () => 0);
  // `factory` is a module-level function; the version is what may change.
  return useMemo(factory, [factory, current]);
}

export const gradients = {
  brand: ["#1E56C8", "#3BA5DB"],
  sunset: ["#F5B921", "#F97316"],
  momentRing: ["#F5B921", "#F97316", "#E0529C", "#1E56C8"],
  /** Brand blue in both themes — this is the login/hero banner. */
  hero: ["#123C95", "#1E56C8", "#3BA5DB"],
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, full: 9999 } as const;

/** Type scale. Colours resolve live, so text follows the theme too. */
export const typography = new Proxy({} as Record<"h1" | "h2" | "h3" | "body" | "caption", {
  fontSize: number;
  fontWeight: "400" | "700" | "800";
  color: string;
}>, {
  get: (_target, key: string) => {
    const map = {
      h1: { fontSize: 28, fontWeight: "800" as const, color: colors.text },
      h2: { fontSize: 22, fontWeight: "700" as const, color: colors.text },
      h3: { fontSize: 18, fontWeight: "700" as const, color: colors.text },
      body: { fontSize: 16, fontWeight: "400" as const, color: colors.text },
      caption: { fontSize: 13, fontWeight: "400" as const, color: colors.textMuted },
    };
    return map[key as keyof typeof map];
  },
});

export const shadow = {
  card: {
    boxShadow: "0px 6px 18px rgba(16,24,40,0.08)",
    elevation: 3,
  },
  float: {
    boxShadow: "0px 10px 28px rgba(18,60,149,0.22)",
    elevation: 8,
  },
} as const;
