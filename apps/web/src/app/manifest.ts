import type { MetadataRoute } from "next";
import { BRAND } from "@/copy/brand";

/** The installable app (S03: asks are time-critical, so an owner can keep Kakehiki on their home screen with push). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kakehiki",
    short_name: "Kakehiki",
    description: BRAND.headline,
    start_url: "/",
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
