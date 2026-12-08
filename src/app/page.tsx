import { LegalFooter } from "@/components/legal/LegalFooter";
import Link from "next/link";
import { getCurrentUser } from "@/server/auth/session";
import { Icon } from "@/components/icons";
import { HeroImmersive } from "@/components/landing/HeroImmersive";
import { MomentScroll } from "@/components/landing/MomentScroll";
import { Chapters } from "@/components/landing/Chapters";
import { Reveal } from "@/components/landing/Reveal";
import { Embers } from "@/components/landing/Embers";

// Peu de choses, mais qui marquent : une scène d'ouverture, les trois étapes en continu, un moment de replay, un appel final.

export default async function Home() {
  const user = await getCurrentUser();
  const start = user ? "/app" : "/register";
  return (
    <main className="relative overflow-x-clip bg-bg">
      <HeroImmersive startHref={start} loggedIn={!!user} />

      {/* Suite directe de l'ouverture : Yone détouré voyage pendant les trois étapes */}
      <Chapters />

      <MomentScroll />

      {/* Appel final plein écran */}
      <section className="relative flex min-h-[90svh] items-center overflow-hidden" aria-label="Commencer">
        <div aria-hidden className="absolute inset-0 bg-[url('/hero/akali.webp')] bg-cover bg-[position:65%_25%] opacity-90" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-bg via-transparent to-bg" />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(90deg,rgb(8_8_18/0.92)_10%,rgb(8_8_18/0.35)_60%,transparent)]" />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(100deg,rgb(146_46_255/0.25),transparent_60%)] mix-blend-color" />
        <Embers className="pointer-events-none absolute inset-0 h-full w-full" density={0.6} />
        <div aria-hidden className="grain pointer-events-none absolute inset-0" />
        <div className="relative mx-auto w-full max-w-6xl px-5 md:px-10">
          <Reveal>
            <h2 className="font-poster text-[17vw] uppercase leading-[0.98] md:text-[10vw]">
              Ta prochaine
              <span className="block"><span className="inline-block bg-gradient-to-r from-accent-2 via-magenta to-cyan bg-clip-text text-transparent">défaite</span></span>
              te fait monter.
            </h2>
          </Reveal>
          <Reveal delay={150} className="mt-10 flex flex-wrap items-center gap-5">
            <Link className="btn-cta" href={start}>
              <span className="grid h-9 w-9 place-items-center rounded-full bg-black/80 text-white"><Icon name="bolt" size={14} /></span>
              {user ? "Ouvrir CoachGG" : "Créer mon compte gratuit"}
            </Link>
            <p className="max-w-xs text-sm text-white/55">Uniquement les API officielles de Riot. Aucune lecture du jeu, aucune action à ta place.</p>
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 md:px-10">
        <LegalFooter />
      </div>
    </main>
  );
}
