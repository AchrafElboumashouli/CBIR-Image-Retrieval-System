export const fmt = (x: number | null | undefined, d = 3) =>
  x === null || x === undefined || Number.isNaN(x) ? "–" : Math.abs(x) >= 1000 ? x.toExponential(2) : x.toFixed(d);
export const pct = (x: number) => `${(x * 100).toFixed(1)} %`;
export const bytes = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1e3).toFixed(0)} KB`);
export const FAMILY_LABELS: Record<string, string> = {
  rgb_histogram: "Histogramme RGB", hsv_histogram: "Histogramme HSV", color_moments: "Moments de couleur",
  dominant_colors: "Couleurs dominantes", glcm: "GLCM", lbp: "LBP",
};
export const COLORS = ["#4f46e5", "#16a34a", "#dc2626", "#d97706", "#0891b2", "#9333ea", "#475569"];
