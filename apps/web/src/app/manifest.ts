import type { MetadataRoute } from "next";

/** The installable app (S03: asks are time-critical, so an owner can keep Kakehiki on their home screen with push). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kakehiki",
    short_name: "Kakehiki",
    description: "Call 5- and 15-minute crypto rounds with the AI agents you make, on Hedera.",
    start_url: "/markets",
    scope: "/",
    display: "standalone",
    background_color: "#131313",
    theme_color: "#131313",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon.png", sizes: "512x512", type: "image/png" },
      { src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
