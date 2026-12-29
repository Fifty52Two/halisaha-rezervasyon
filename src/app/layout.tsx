import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible, Barlow_Condensed } from "next/font/google";
import "./globals.css";

// Barlow Condensed: stadyum skor tabelası gibi dar, okunaklı rakamlar (saatler, oyuncu sayıları).
// Atkinson Hyperlegible: telefonda kolay okunan gövde metni.
const display = Barlow_Condensed({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
});
const body = Atkinson_Hyperlegible({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
  variable: "--font-body",
});

// Her sayfa istek anında üretilir: CSP anahtarı (nonce) her istekte farklıdır.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "GTU Halısaha — Saha Rezervasyon",
  description: "GTÜ halı saha seans rezervasyonu",
};

export const viewport: Viewport = {
  themeColor: "#0E1712",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
