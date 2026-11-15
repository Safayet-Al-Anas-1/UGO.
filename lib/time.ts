export function timeAgo(iso: string, t: (scope: string, opts?: Record<string, unknown>) => string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return t("common.justNow");
  if (min < 60) return t("common.minAgo", { n: min });
  const hr = Math.floor(min / 60);
  if (hr < 24) return t("common.hrAgo", { n: hr });
  const d = new Date(iso);
  return d.toLocaleDateString();
}

export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}