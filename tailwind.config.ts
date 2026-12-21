import type { Config } from "tailwindcss";

// GTU Pitch — gece maçı. Zemin çime çalan koyu ton (saf siyah değil), yazı kireç çizgisi
// (saf beyaz değil), vurgular doygunluğu kısılmış. Koyu temada doygun renkler göz yorar;
// bu yüzden neon/sarı/kırmızı yerine kısılmış tonlar. Aynı değerler globals.css'te CSS değişkeni.
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        pitch: { 950: "#0E1712", 900: "#132019", 800: "#1A2B21", 700: "#24392C" },
        line: { DEFAULT: "rgba(230, 233, 223, 0.10)", strong: "rgba(230, 233, 223, 0.18)" },
        chalk: { DEFAULT: "#E4E8DE", 2: "#AEB8A8", 3: "#7D8A79" }, // ana / ikincil / pasif yazı
        turf: { DEFAULT: "#A9C964", ink: "#172414", soft: "rgba(169, 201, 100, 0.14)", hover: "#B6D374" },
        armband: { DEFAULT: "#CDAA5E", soft: "rgba(205, 170, 94, 0.14)" }, // kaptan bandı: senin rezervasyonun
        card: { DEFAULT: "#C9705E", soft: "rgba(201, 112, 94, 0.12)" },   // kırmızı kart: dolu / iptal
        glass: "rgba(19, 32, 25, 0.82)",   // fotoğraf üstündeki paneller (pitch-900, yarı saydam)
        overlay: "rgba(10, 17, 13, 0.55)", // pencere ve menü arkası
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
