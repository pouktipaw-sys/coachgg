import { getCurrentUser } from "@/server/auth/session";
import { HeroImmersive } from "@/components/landing/HeroImmersive";
import { GlideScene } from "@/components/landing/GlideScene";
import { LandingTail } from "@/components/landing/LandingTail";

// Peu de choses, mais qui marquent : une scène d'ouverture, un moment de replay, trois étapes, un appel final.
export default async function Home() {
  const user = await getCurrentUser();
  const start = user ? "/app" : "/register";
  return (
    <main className="relative overflow-x-clip bg-bg">
      <HeroImmersive startHref={start} loggedIn={!!user} />

      {/* Page 2 : sort du bas de l'ouverture, sans coupure */}
      <GlideScene />

      <LandingTail start={start} loggedIn={!!user} />
    </main>
  );
}
