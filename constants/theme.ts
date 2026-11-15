export const colors = {
  // Brand wordmark (locked): u = yellow, go = sky blue, ! = yellow.
  brandYellow: "#F5B921",
  brandSky: "#3BA5DB",
  // Dominant royal-blue family from the reference design.
  primary: "#1E56C8",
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
  // Map / data viz hues (kept separable by luminance + label).
  viz: ["#1E56C8", "#F5B921", "#3BA5DB", "#16A34A", "#E0529C", "#7C4DFF", "#F97316", "#0EA5A5"],
} as const;

export const gradients = {
  brand: ["#1E56C8", "#3BA5DB"],
  sunset: ["#F5B921", "#F97316"],
  momentRing: ["#F5B921", "#F97316", "#E0529C", "#1E56C8"],
  hero: ["#123C95", "#1E56C8", "#3BA5DB"],
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, full: 9999 } as const;

export const typography = {
  h1: { fontSize: 28, fontWeight: "800" as const, color: colors.text },
  h2: { fontSize: 22, fontWeight: "700" as const, color: colors.text },
  h3: { fontSize: 18, fontWeight: "700" as const, color: colors.text },
  body: { fontSize: 16, fontWeight: "400" as const, color: colors.text },
  caption: { fontSize: 13, fontWeight: "400" as const, color: colors.textMuted },
};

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