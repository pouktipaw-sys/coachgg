import { getCurrentUser } from "@/server/auth/session";
import { IoniaScene } from "@/components/landing/IoniaScene";
import { LandingTail } from "@/components/landing/LandingTail";

// Une ouverture et une page 2 dans un seul décor continu, puis le moment du replay, trois étapes, un appel final.
export default async function Home() {
  const user = await getCurrentUser();
  const start = user ? "/app" : "/register";
  return (
    <main className="relative overflow-x-clip bg-bg">
      <IoniaScene startHref={start} loggedIn={!!user} />
      <LandingTail start={start} loggedIn={!!user} />
    </main>
  );
}
