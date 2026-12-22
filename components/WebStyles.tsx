import { useEffect } from "react";
import { Platform } from "react-native";

// Draws scrollbars in the app's own palette on web (RN native scrollbars are already themed by OS).
export function WebStyles() {
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const id = "ugo-web-styles";
    if (document.getElementById(id)) return;
    const el = document.createElement("style");
    el.id = id;
    el.textContent = `
      * { scrollbar-width: thin; scrollbar-color: var(--ugo-border-strong) var(--ugo-surface-alt); }
      ::-webkit-scrollbar { width: 10px; height: 10px; }
      ::-webkit-scrollbar-track { background: var(--ugo-surface-alt); }
      ::-webkit-scrollbar-thumb { background: var(--ugo-border-strong); border-radius: 8px; border: 2px solid var(--ugo-surface-alt); }
      ::-webkit-scrollbar-thumb:hover { background: var(--ugo-primary); }
      html, body, #root { height: 100%; margin: 0; }
      /* Page background follows the theme set on <html data-theme> by the
         pre-paint script in app/+html.tsx and stores/themeStore.ts. */
      html, body, #root { background-color: var(--ugo-bg); background-image: none; }
      html { --ugo-bg: #F4F6FC; --ugo-surface-alt: #EEF2FB; --ugo-border-strong: #C7D2EC; --ugo-primary: #1E56C8; }
      html[data-theme="dark"] { --ugo-bg: #0B0F17; --ugo-surface-alt: #1D2534; --ugo-border-strong: #38455A; --ugo-primary: #5B8DEF; color-scheme: dark; }
      body { -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }
      input, textarea { outline: none; }
    `;
    document.head.appendChild(el);
  }, []);
  return null;
}