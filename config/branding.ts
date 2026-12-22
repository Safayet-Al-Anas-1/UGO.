/**
 * Splash screen branding — one place for every colour and duration.
 *
 * Used by:
 *   components/SplashScreen.tsx  (native, React Native Animated)
 *   config/splashHtml.ts         (web, pure CSS loader)
 *   app/+html.tsx, public/index.html (the same CSS, inlined)
 *   app.json                     (native splash background, light + dark)
 *
 * The splash is the login banner's blue gradient in both themes. The gradient
 * stops come from `gradients.hero` — the exact colours the banner paints — so
 * the two can never drift apart.
 */
import { gradients } from "@/constants/theme";

/** The banner gradient: [start, middle, end]. */
export const SPLASH_GRADIENT = gradients.hero;

/** A native splash screen cannot paint a gradient, so it uses the middle stop. */
export const SPLASH_BLUE = SPLASH_GRADIENT[1];

/** Wordmark colours, identical to the login banner. */
export const SPLASH_WORD = {
  ulab: "#F5B921",
  go: "#3BA5DB",
} as const;

/** CSS gradient string for the web loader (135° matches the banner's diagonal). */
export const SPLASH_GRADIENT_CSS = `linear-gradient(135deg, ${SPLASH_GRADIENT[0]} 0%, ${SPLASH_GRADIENT[1]} 55%, ${SPLASH_GRADIENT[2]} 100%)`;

export const SPLASH = {
  /** Wordmark weight/spacing, matching components/AppWordmark.tsx. */
  fontWeight: "800" as const,
  letterSpacing: -1,
  /** Gap between "ULAB" and "GO!", as a fraction of the font size. */
  gapRatio: 0.18,
  /** Timeline in ms. Total entrance 1300 + hold 200 + fade 500 = 2000ms. */
  timing: {
    ulabFadeIn: 600,
    slideOut: 700,
    hold: 200,
    fadeOut: 500,
  },
  /** Reduced-motion path: final layout, held briefly, then a short fade. */
  reducedMotion: {
    hold: 800,
    fadeOut: 200,
  },
} as const;

/**
 * Shown at the foot of the login screen and in Settings → About.
 * ULAB GO! is a student project, not a university product: keep this line.
 * Set it to "" to remove it from both screens at once.
 */
export const PROJECT_DISCLAIMER = "Independent student project. Not an official ULAB service.";

/** Total visible time for the splash, used by the web loader and the gate. */
export const SPLASH_TOTAL_MS =
  SPLASH.timing.ulabFadeIn + SPLASH.timing.slideOut + SPLASH.timing.hold + SPLASH.timing.fadeOut;
