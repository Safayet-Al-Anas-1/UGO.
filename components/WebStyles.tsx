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
      * { scrollbar-width: thin; scrollbar-color: #C7D2EC #EEF2FB; }
      ::-webkit-scrollbar { width: 10px; height: 10px; }
      ::-webkit-scrollbar-track { background: #EEF2FB; }
      ::-webkit-scrollbar-thumb { background: #C7D2EC; border-radius: 8px; border: 2px solid #EEF2FB; }
      ::-webkit-scrollbar-thumb:hover { background: #1E56C8; }
      html, body, #root { height: 100%; margin: 0; background: #F4F6FC; }
      body { -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }
      input, textarea { outline: none; }
    `;
    document.head.appendChild(el);
  }, []);
  return null;
}