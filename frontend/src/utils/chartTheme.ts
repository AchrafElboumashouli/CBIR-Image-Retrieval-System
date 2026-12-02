/**
 * Recharts theme helpers — dark-mode aware.
 * Import `useChartTheme()` to get CSS-var-driven chart style values.
 */

export function getChartTheme(isDark: boolean) {
  return {
    grid: isDark ? "#2a3140" : "#f1f3f4",
    tick: isDark ? "#94A3B8" : "#80868B",
    tooltip: {
      contentStyle: {
        borderRadius: 12,
        fontSize: 12,
        background: isDark ? "#1e2433" : "#ffffff",
        border: `1px solid ${isDark ? "#374151" : "#e8f0fe"}`,
        color: isDark ? "#f1f5f9" : "#202124",
        boxShadow: isDark
          ? "0 4px 20px rgba(0,0,0,0.5)"
          : "0 4px 16px rgba(60,64,67,0.15)",
      },
      labelStyle: { color: isDark ? "#f1f5f9" : "#202124" },
      itemStyle: { color: isDark ? "#cbd5e1" : "#5f6368" },
    },
    legend: {
      wrapperStyle: { color: isDark ? "#94a3b8" : "#5f6368", fontSize: 12 },
    },
  };
}

export const CHART_COLORS = [
  "#4285F4", // brand blue

  "#34A853", // green
  "#FBBC04", // yellow
  "#EA4335", // red
  "#9333ea", // purple
  "#0891b2", // cyan
  "#f97316", // orange
  "#10b981", // emerald
];
