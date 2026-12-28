import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource/chakra-petch/500.css";
import "@fontsource/chakra-petch/600.css";
import "@fontsource/chakra-petch/700.css";
import "@fontsource/anton";
import "./globals.css";
import { PwaRegister } from "@/components/PwaRegister";
import { ClientErrorReporter } from "@/components/ClientErrorReporter";

export const metadata: Metadata = {
  title: { default: "CoachGG", template: "%s · CoachGG" },
  description: "Coaching League of Legends après match : statistiques, vidéo annotée et progression entre amis.",
  appleWebApp: { capable: true, title: "CoachGG", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#080812", width: "device-width", initialScale: 1, viewportFit: "cover" };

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
