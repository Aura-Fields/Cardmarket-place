import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        carbon: "#0B0B0C",
        obsidian: "#121214",
        amethyst: {
          DEFAULT: "#8B5CF6",
          soft: "#A78BFA",
          dim: "#6D28D9",
        },
      },
      boxShadow: {
        "glow-amethyst": "0 0 24px rgba(139, 92, 246, 0.35)",
      },
      backgroundImage: {
        "card-border": "linear-gradient(135deg, rgba(139,92,246,0.9), rgba(167,139,250,0.15))",
      },
      borderRadius: {
        card: "1rem",
      },
    },
  },
  plugins: [],
};

export default config;
