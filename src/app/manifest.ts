import type { MetadataRoute } from "next";

/** Ana ekrana eklenebilmesi için (iPhone'da web bildirimi bunu gerektirir). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "GTU Halısaha — Saha Rezervasyon",
    short_name: "GTU Halısaha",
    start_url: "/",
    display: "standalone",
    background_color: "#0E1712",
    theme_color: "#132019",
    lang: "tr",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
