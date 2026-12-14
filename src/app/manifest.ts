import type { MetadataRoute } from "next";

/** Makes mumaa installable as a phone app (Android: "Install app"; iPhone: Share → Add to Home Screen). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/home",
    name: "mumaa · Anna & Joshua",
    short_name: "mumaa",
    description: "A private world for two.",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f5efe6",
    theme_color: "#f5efe6",
    categories: ["lifestyle", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Goals", short_name: "Goals", url: "/goals", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Diary", short_name: "Diary", url: "/diary", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Trading", short_name: "Trading", url: "/trading", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
