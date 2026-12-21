import { getCurrentUser } from "@/server/auth/session";
import { LandingScroll } from "@/components/landing/LandingScroll";

// Accueil : plongée dans le splash, cartes qui se retournent, démo de l'appli, fonctionnalités, appel final.
export default async function Home() {
  const user = await getCurrentUser();
  return (
    <main className="relative overflow-x-clip bg-bg">
      <LandingScroll start={user ? "/app" : "/register"} loggedIn={!!user} />
    </main>
  );
}
