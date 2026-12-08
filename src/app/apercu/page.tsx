import type { Metadata } from "next";
import { getCurrentUser } from "@/server/auth/session";
import { IoniaScene } from "@/components/landing/IoniaScene";
import { LandingTail } from "@/components/landing/LandingTail";

// Aperçu de la nouvelle ouverture : un seul décor continu, de l'ouverture jusqu'à la page 2.
export const metadata: Metadata = { robots: { index: false } };

export default async function Apercu() {
  const user = await getCurrentUser();
  const start = user ? "/app" : "/register";
  return (
    <main className="relative overflow-x-clip bg-bg">
      <IoniaScene startHref={start} loggedIn={!!user} />
      <LandingTail start={start} loggedIn={!!user} />
    </main>
  );
}
