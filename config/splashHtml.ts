/**
 * The web splash loader, shared by app/+html.tsx and public/index.html.
 *
 * It is pure CSS: no JavaScript runs to animate it, so the loader appears with
 * the first byte of HTML and keeps animating even if the JS bundle is slow. The
 * React splash gate removes #ugo-splash once the app has finished booting.
 *
 * Layout (identical to components/SplashScreen.tsx):
 *   - covers the whole viewport (100vw × 100dvh, safe-area padding, no margin)
 *   - "ULAB GO!" is ONE lockup, laid out inline so the full lockup reserves its
 *     space from the first frame: the pair never shifts when "GO!" appears
 *   - the lockup is centred as a group by the flex container
 *   - the font size is derived from the viewport width, so a 360 px phone keeps
 *     comfortable margins on both sides
 *
 * Timeline:
 *   0.0–0.6s  ULAB fades in and scales 0.9 → 1 inside its own slot
 *   0.6–1.3s  GO! slides out from behind ULAB to the right, "!" bounces
 *   1.3s+     the complete lockup holds (fade-out is driven by the app)
 */
import { SPLASH, SPLASH_BLUE, SPLASH_GRADIENT_CSS, SPLASH_WORD } from "./branding";

export const SPLASH_INNER_HTML =
  '<div class="ugo-pair"><span class="ugo-ulab">ULAB</span><span class="ugo-go">GO<span class="ugo-bang">!</span></span></div>';

/** The lockup occupies this share of the viewport width (leaves >10% each side). */
const FONT_SIZE_CSS = `clamp(26px, 12.5vw, 64px)`;

export const SPLASH_CSS = `
#ugo-splash {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  margin: 0;
  padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: ${SPLASH_BLUE};
  background-image: ${SPLASH_GRADIENT_CSS};
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  transition: opacity 400ms ease;
  overflow: hidden;
  -webkit-user-select: none;
  user-select: none;
}
/* ONE lockup: both words are in the flow, so the group is centred as a whole and
   its final width is reserved before "GO!" starts moving. */
#ugo-splash .ugo-pair {
  display: inline-flex;
  align-items: baseline;
  font-size: ${FONT_SIZE_CSS};
  font-weight: ${SPLASH.fontWeight};
  letter-spacing: ${SPLASH.letterSpacing}px;
  line-height: 1.1;
  white-space: nowrap;
}
#ugo-splash .ugo-ulab {
  display: inline-block;
  position: relative;
  z-index: 2;
  color: ${SPLASH_WORD.ulab};
  opacity: 0;
  transform: scale(0.9);
  animation: ugo-ulab-in ${SPLASH.timing.ulabFadeIn}ms ease-out forwards;
}
#ugo-splash .ugo-go {
  display: inline-block;
  position: relative;
  z-index: 1;
  margin-left: ${SPLASH.gapRatio}em;
  color: ${SPLASH_WORD.go};
  opacity: 0;
  transform: translateX(-1.9em);
  animation: ugo-go-out ${SPLASH.timing.slideOut}ms cubic-bezier(0.22, 0.7, 0.25, 1) ${SPLASH.timing.ulabFadeIn}ms forwards;
}
#ugo-splash .ugo-bang {
  display: inline-block;
  animation: ugo-bang ${Math.max(
    200,
    Math.round(SPLASH.timing.slideOut * 0.75),
  )}ms ease-in-out ${SPLASH.timing.ulabFadeIn + Math.round(SPLASH.timing.slideOut * 0.45)}ms;
}
@keyframes ugo-ulab-in {
  to { opacity: 1; transform: scale(1); }
}
@keyframes ugo-go-out {
  to { opacity: 1; transform: translateX(0); }
}
@keyframes ugo-bang {
  0% { transform: translateY(0); }
  35% { transform: translateY(-0.16em); }
  65% { transform: translateY(0); }
  82% { transform: translateY(-0.05em); }
  100% { transform: translateY(0); }
}
@media (prefers-reduced-motion: reduce) {
  #ugo-splash .ugo-ulab,
  #ugo-splash .ugo-go,
  #ugo-splash .ugo-bang {
    animation: none;
    opacity: 1;
    transform: none;
  }
}
`;

/** Applied to html/body so there is no black or white flash before the loader paints. */
export const SPLASH_BODY_CSS = `
html, body { margin: 0; min-height: 100%; background-color: ${SPLASH_BLUE}; background-image: ${SPLASH_GRADIENT_CSS}; }
#root { min-height: 100vh; min-height: 100dvh; background-color: ${SPLASH_BLUE}; background-image: ${SPLASH_GRADIENT_CSS}; }
`;
