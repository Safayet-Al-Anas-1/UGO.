/**
 * Root HTML shell for the web build (Expo Router).
 *
 * This is the documented place to customise <html>/<head>/<body>. The project
 * also ships public/index.html, which Expo uses as the effective template for
 * the single-page export; both files carry the same head tags, the same
 * pre-paint theme script and the same splash markup on purpose. Keep them in
 * sync (config/splashHtml.ts holds the splash source text for both).
 */
import type { PropsWithChildren } from "react";
import { ScrollViewStyleReset } from "expo-router/html";
import { SPLASH_BODY_CSS, SPLASH_CSS, SPLASH_INNER_HTML } from "../config/splashHtml";

/**
 * Runs before the first paint, so the page never flashes the wrong colour:
 * reads the saved choice ("system" falls back to prefers-color-scheme) and sets
 * <html data-theme> plus the matching theme-color metas.
 */
const THEME_BOOT_SCRIPT = `
(function () {
  try {
    var saved = localStorage.getItem("ugo.theme");
    var dark = saved === "dark" || (saved !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    var theme = dark ? "dark" : "light";
    var color = "#1E56C8";
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.style.colorScheme = theme;
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (meta) {
      meta.setAttribute("content", color);
    });
  } catch (error) {
    document.documentElement.setAttribute("data-theme", "light");
  }
})();
`;

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <title>ULAB GO!</title>
        <meta name="description" content="Campus rides, parcels, chat and community for ULAB students." />
        <meta name="color-scheme" content="light dark" />
        {/* The splash is the banner's blue gradient in both themes, so the browser
            chrome is blue until the app paints (components/SplashGate.tsx swaps it). */}
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#1E56C8" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#1E56C8" />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />

        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="ULAB GO!" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />

        <ScrollViewStyleReset />
        <style id="ugo-splash-style" dangerouslySetInnerHTML={{ __html: SPLASH_CSS + SPLASH_BODY_CSS }} />
      </head>
      <body>
        <div
          id="ugo-splash"
          role="status"
          aria-label="ULAB GO!"
          dangerouslySetInnerHTML={{ __html: SPLASH_INNER_HTML }}
        />
        {children}
      </body>
    </html>
  );
}
