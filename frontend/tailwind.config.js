/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#F1F6FE",
          100: "#E8F0FE",
          200: "#C5D8FC",
          400: "#7BAAF7",
          500: "#4285F4",
          600: "#3367D6",
          700: "#2A56C6",
        },
        surface: {
          DEFAULT: "#F8FAFD",
          card: "#FFFFFF",
          dark: "#0f1420",
          "dark-card": "#161d2e",
          "dark-elevated": "#1a2235",
        },
        text: {
          primary: "#202124",
          secondary: "#5F6368",
          muted: "#80868B",
        },
        success: "#34A853",
        warning: "#FBBC04",
        danger: "#EA4335",

        lavender: "#DAD7FE",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
      },
      borderRadius: {
        xl: "12px",
        "2xl": "16px",
        "3xl": "24px",
      },
      boxShadow: {
        card: "0 1px 3px rgba(60,64,67,0.07), 0 1px 2px rgba(60,64,67,0.05)",
        "card-hover": "0 6px 16px rgba(60,64,67,0.11), 0 2px 6px rgba(60,64,67,0.07)",
        modal: "0 24px 48px rgba(0,0,0,0.18), 0 8px 16px rgba(0,0,0,0.1)",
        nav: "0 1px 0 rgba(60,64,67,0.08)",
        "brand-glow": "0 4px 16px rgba(66,133,244,0.3)",
      },
      animation: {
        "fade-up": "fadeUp 0.35s cubic-bezier(0.22,1,0.36,1) both",
        shimmer: "shimmer 1.6s infinite",
        "spin-slow": "spin 2s linear infinite",
        "scale-in": "scaleIn 0.22s cubic-bezier(0.22,1,0.36,1) both",
        "bar-grow": "barGrow 0.6s cubic-bezier(0.22,1,0.36,1) both",
        "pulse-soft": "pulseSoft 2.5s ease-in-out infinite",
      },
      keyframes: {
        fadeUp: {
          "0%": { opacity: "0", transform: "translateY(10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },

          "100%": { backgroundPosition: "200% 0" },
        },
        scaleIn: {
          "0%": { opacity: "0", transform: "scale(0.95)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        barGrow: {
          "0%": { width: "0%" },
          "100%": { width: "var(--bar-width)" },
        },
        pulseSoft: {
          "0%, 100%": { opacity: "0.6" },
          "50%": { opacity: "1" },
        },
      },
      backgroundImage: {
        "brand-gradient": "linear-gradient(135deg, #4285F4 0%, #7BAAF7 100%)",
        "shimmer-gradient": "linear-gradient(90deg, transparent 25%, rgba(255,255,255,0.4) 50%, transparent 75%)",
      },
    },
  },
  plugins: [],
};
