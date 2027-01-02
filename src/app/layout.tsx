import type { Metadata, Viewport } from "next";
import "@fontsource-variable/mona-sans/standard.css";
import "./globals.css";
import { env } from "@/lib/env";
import { PwaRegister } from "@/components/PwaRegister";
import { ClientErrorReporter } from "@/components/ClientErrorReporter";

export const metadata: Metadata = {
  metadataBase: new URL(env.appUrl),
  title: { default: "CoachGG", template: "%s · CoachGG" },
  description: "Coaching League of Legends après match : statistiques, vidéo annotée et progression entre amis.",
  appleWebApp: { capable: true, title: "CoachGG", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#080812", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-screen">
        {children}
        <PwaRegister />
        <ClientErrorReporter />
      </body>
    </html>
  );
}
