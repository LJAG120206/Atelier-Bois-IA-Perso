import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        birch: {
          50: "#FFFDF9",
          100: "#F7F3EC",
          200: "#EFE7D9",
          300: "#E4D7C3",
          400: "#D2BEA0",
        },
        ink: {
          DEFAULT: "#1E1915",
          soft: "#493F37",
          muted: "#74675B",
        },
        cedar: {
          DEFAULT: "#C85228",
          hover: "#AE421C",
          soft: "#FCECE6",
          border: "#F3C7B6",
        },
        pine: {
          DEFAULT: "#2D5A3F",
          hover: "#224630",
          soft: "#E6F0EA",
          border: "#BBD6C6",
        },
        brass: {
          DEFAULT: "#C5862B",
          soft: "#FBF3E2",
          border: "#ECD4A4",
        },
      },
      fontFamily: {
        display: ["var(--font-fraunces)", "Georgia", "serif"],
        sans: ["var(--font-jakarta)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(30, 25, 21, 0.04), 0 8px 24px -12px rgba(30, 25, 21, 0.08)",
        elevated: "0 12px 32px -12px rgba(30, 25, 21, 0.16), 0 2px 6px rgba(30, 25, 21, 0.05)",
        dock: "0 16px 40px -10px rgba(30, 25, 21, 0.22), 0 2px 10px rgba(30, 25, 21, 0.06)",
      },
      borderRadius: {
        "2xl": "1.125rem",
        "3xl": "1.5rem",
      },
    },
  },
  plugins: [],
};

export default config;
