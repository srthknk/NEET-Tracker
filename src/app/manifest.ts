import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NEET Tracker Sarthak",
    short_name: "NEET Tracker",
    description: "Track Class 12 Physics lectures for NEET 2027.",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f6f9",
    theme_color: "#14233f",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
