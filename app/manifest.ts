import type { MetadataRoute } from "next";

// Lets partners add Sage Mentors to their Home Screen. iPhone only allows web push
// for sites opened from the Home Screen, so this file is required for iOS alerts.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Sage Mentors",
    short_name: "Sage Mentors",
    description: "The Sage Mentors team workspace.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#FAF8F5",
    theme_color: "#FAF8F5",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
