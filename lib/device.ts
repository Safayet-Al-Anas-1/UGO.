/**
 * Device detection for the public download page.
 *
 * Runs on web only (that is where the page is opened), but never assumes a
 * browser exists: every read is guarded so a native render or a static
 * prerender falls back to "desktop" rather than throwing.
 */

export type DeviceKind = "android" | "ios" | "ipados" | "desktop";

export type BrowserKind = "safari" | "chrome" | "firefox" | "edge" | "samsung" | "opera" | "other";

export interface DetectedDevice {
  kind: DeviceKind;
  isAndroid: boolean;
  /** iOS or iPadOS — the two behave identically for installation. */
  isIos: boolean;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  browser: BrowserKind;
  /** Only Safari can add to the Home Screen on iPhone. */
  isSafari: boolean;
  /** Facebook / Instagram / TikTok browsers cannot install a PWA. */
  inAppBrowser: boolean;
}

/** Used when there is no navigator (native render, SSR, pruned user agent). */
export const FALLBACK_DEVICE: DetectedDevice = {
  kind: "desktop",
  isAndroid: false,
  isIos: false,
  isMobile: false,
  isTablet: false,
  isDesktop: true,
  browser: "other",
  isSafari: false,
  inAppBrowser: false,
};

function readBrowser(ua: string): BrowserKind {
  if (/edg\//i.test(ua)) return "edge";
  if (/opr\/|opera/i.test(ua)) return "opera";
  if (/samsungbrowser/i.test(ua)) return "samsung";
  if (/firefox|fxios/i.test(ua)) return "firefox";
  if (/chrome|crios|chromium/i.test(ua)) return "chrome";
  if (/safari/i.test(ua)) return "safari";
  return "other";
}

export function detectDevice(): DetectedDevice {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  const ua = nav?.userAgent ?? "";
  if (!ua) return FALLBACK_DEVICE;

  const maxTouchPoints = typeof nav?.maxTouchPoints === "number" ? nav.maxTouchPoints : 0;
  const isAndroid = /android/i.test(ua);
  const isIphoneOrIpod = !isAndroid && /iphone|ipod/i.test(ua);
  // iPadOS 13+ reports a desktop "Macintosh" user agent, so touch points and the
  // platform string are the only reliable signals. An iPhone UA also mentions
  // "Mac OS X", which is why iPhone is tested first.
  const isIpadOs =
    !isAndroid &&
    !isIphoneOrIpod &&
    (/ipad/i.test(ua) || (/(macintosh|macintel|mac os x)/i.test(ua) && maxTouchPoints > 1));
  const isIos = isIpadOs || isIphoneOrIpod;

  const browser = readBrowser(ua);
  const isSafari = browser === "safari" && isIos;

  const kind: DeviceKind = isIpadOs ? "ipados" : isIos ? "ios" : isAndroid ? "android" : "desktop";
  const isMobile = isAndroid || isIphoneOrIpod;
  const isTablet = isIpadOs || (isAndroid && !/mobile/i.test(ua));

  return {
    kind,
    isAndroid,
    isIos,
    isMobile,
    isTablet,
    isDesktop: kind === "desktop",
    browser,
    isSafari,
    inAppBrowser: /fban|fbav|instagram|line\/|twitter|micromessenger|snapchat/i.test(ua),
  };
}
