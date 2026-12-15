import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F5F7F9",
        surface: "#FFFFFF",
        "surface-muted": "#F1F4F7",
        line: "#E2E7EC",
        "line-strong": "#CBD3DC",
        ink: {
          DEFAULT: "#101828",
          muted: "#586274",
          subtle: "#8A94A3",
        },
        accent: {
          DEFAULT: "#0F5E8C",
          hover: "#0B4A70",
          soft: "#EAF3F9",
          border: "#BFD9EA",
        },
        success: {
          DEFAULT: "#0E7A5F",
          soft: "#E7F5F0",
          border: "#B7E0D2",
        },
        warning: {
          DEFAULT: "#A85A06",
          soft: "#FDF3E4",
          border: "#F1D6AB",
        },
        danger: {
          DEFAULT: "#B42318",
          soft: "#FDECEA",
          border: "#F3C1BC",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "Segoe UI Variable",
          "Segoe UI",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "Cascadia Code",
          "SFMono-Regular",
          "Consolas",
          "ui-monospace",
          "monospace",
        ],
      },
      boxShadow: {
        card: "0 1px 2px rgba(16, 24, 40, 0.04)",
        raised: "0 4px 12px rgba(16, 24, 40, 0.08)",
        dialog: "0 20px 48px rgba(16, 24, 40, 0.18)",
      },
      borderRadius: {
        card: "12px",
      },
    },
  },
  plugins: [],
};
export default config;
