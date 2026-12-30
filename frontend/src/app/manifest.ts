import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "KwentAI",
    short_name: "KwentAI",
    description:
      "Split dinner, skip the math. Group receipt splitter with VAT-inclusive realism and paid tracking.",
    start_url: "/",
    display: "standalone",
    background_color: "#F6FAF8",
    theme_color: "#0B4F44",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
