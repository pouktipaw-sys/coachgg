// Suite commune de la page d'accueil, après l'ouverture : scènes illustrées qui s'enchaînent, façon livre de jeu.
import Link from "next/link";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { Icon } from "@/components/icons";
import { Reveal } from "./Reveal";
import { Embers } from "./Embers";
import { CoachScene } from "./CoachScene";
import { StepCards } from "./StepCards";

export function LandingTail({ start, loggedIn }: { start: string; loggedIn: boolean }) {
  return (
    <>
      <CoachScene />
      <StepCards />

      {/* Appel final : le texte à gauche, la championne dans un cadre de carte à droite */}
      <section className="relative overflow-hidden py-24 md:py-32" aria-label="Commencer">
        <Embers className="pointer-events-none absolute inset-0 h-full w-full" density={0.7} />
        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-14 px-5 md:grid-cols-[1.1fr_0.9fr] md:px-10">
          <div>
            <Reveal><p className="eyebrow text-white">Gratuit pour commencer</p></Reveal>
            <Reveal delay={100}>
              <h2 className="mt-4 font-poster text-[14vw] uppercase leading-[0.95] text-white sm:text-7xl md:text-8xl">
                Ta prochaine défaite
                <span className="block">te fait monter.</span>
              </h2>
            </Reveal>
            <Reveal delay={200} className="mt-10 flex flex-wrap items-center gap-5">
              <Link className="btn-cta" href={start}>
                <span className="grid h-9 w-9 place-items-center rounded-full bg-black/80 text-white"><Icon name="bolt" size={14} /></span>
                {loggedIn ? "Ouvrir CoachGG" : "Créer mon compte gratuit"}
              </Link>
              <p className="max-w-xs text-sm text-white/75">Uniquement les API officielles de Riot. Aucune lecture du jeu, aucune action à ta place.</p>
            </Reveal>
          </div>
          <Reveal delay={150} className="mx-auto w-[min(80vw,380px)]">
            <div className="relative aspect-[3/4] overflow-hidden rounded-2xl border-2 border-accent-2/80 shadow-[0_40px_100px_-30px_rgb(146_46_255/0.7)]">
              <div aria-hidden className="absolute inset-0 bg-[url('/hero/akali.webp')] bg-cover bg-[position:62%_30%] [background-size:auto_130%]" />
              <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#140a26] via-transparent to-transparent" />
              <p className="absolute inset-x-0 bottom-5 text-center font-poster text-3xl uppercase text-white">Ton rang t&apos;attend</p>
            </div>
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 md:px-10">
        <LegalFooter />
      </div>
    </>
  );
}
