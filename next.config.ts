import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Pas de bulle « N » de Next.js en bas à gauche (visible en développement, donc aussi via le tunnel).
  devIndicators: false,
  // Partage depuis son PC via un tunnel Cloudflare gratuit (cloudflared tunnel --url http://localhost:3000)
  allowedDevOrigins: ["*.trycloudflare.com", "*.app.github.dev"],
  // Les fichiers vidéo transitent par nos route handlers en flux (chunks) :
  // pas de limite de body côté route handlers, la limite est appliquée par notre code.
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg", "playwright-core"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
