import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Partage depuis son PC via un tunnel Cloudflare gratuit (cloudflared tunnel --url http://localhost:3000)
  allowedDevOrigins: ["*.trycloudflare.com"],
  // Les fichiers vidéo transitent par nos route handlers en flux (chunks) :
  // pas de limite de body côté route handlers, la limite est appliquée par notre code.
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      // Jamais affiché dans un cadre d'un autre site…
      { source: "/((?!overlay/).*)", headers: [{ key: "X-Frame-Options", value: "DENY" }] },
      // …sauf l'overlay de stream, prévisualisé dans un cadre sur la page de réglages (même origine).
      { source: "/overlay/:path*", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
    ];
  },
};

export default nextConfig;
