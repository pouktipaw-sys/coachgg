import type { MetadataRoute } from "next";

// Appli installable (écran d'accueil du téléphone, fenêtre dédiée sur PC).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CoachGG",
    short_name: "CoachGG",
    description: "Coaching League of Legends après match : bilans, vidéos annotées, outils d'équipe.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#080812",
    theme_color: "#080812",
    lang: "fr",
    categories: ["games", "sports", "education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Dernier bilan", url: "/app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Coach", url: "/app/coach" },
      { name: "Notifications", url: "/app/notifications" },
    ],
  };
}
