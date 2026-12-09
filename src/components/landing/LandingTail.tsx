// Suite commune de la page d'accueil, après l'ouverture : le moment du replay, les trois étapes, l'appel final.
import Link from "next/link";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { Icon } from "@/components/icons";
import { MomentScroll } from "./MomentScroll";
import { Reveal } from "./Reveal";
import { Embers } from "./Embers";
import { ContinuedDecor } from "./ContinuedDecor";

const steps = [
  { n: "01", title: "Tu joues.", text: "Importe ta partie, ou laisse l'appli PC l'enregistrer pour toi." },
  { n: "02", title: "Liamsi regarde.", text: "L'IA vidéo retrouve tes morts et tes combats, et les relie à tes stats Riot." },
  { n: "03", title: "Tu montes.", text: "La bonne décision dessinée sur l'image, puis des exercices tirés de tes vraies erreurs." },
];

export function LandingTail({ start, loggedIn }: { start: string; loggedIn: boolean }) {
  return (
    <>
      {/* Le décor de l'ouverture continue derrière le replay et les trois étapes */}
      <ContinuedDecor>
      <MomentScroll />

      {/* Trois étapes, en très grand */}
      <section className="relative mx-auto max-w-6xl px-5 pt-32 pb-12 md:px-10" aria-label="Comment ça marche">
        <Reveal><h2 className="font-poster text-5xl uppercase leading-none text-white md:text-7xl">Comment ça marche</h2></Reveal>
        <ol className="mt-10 divide-y divide-white/10 border-y border-white/10">
          {steps.map((s, i) => (
            <Reveal as="li" key={s.n} delay={i * 120} className="group grid items-baseline gap-4 py-10 md:grid-cols-[11rem_1.5fr_1fr] md:gap-10">
              <span className="font-poster text-7xl leading-none text-transparent [-webkit-text-stroke:1.5px_rgb(255_255_255/0.8)] transition-colors duration-500 group-hover:text-white md:text-9xl">{s.n}</span>
              <h3 className="font-poster text-6xl uppercase leading-none text-white md:text-8xl">{s.title}</h3>
              <p className="max-w-md text-lg text-white/80">{s.text}</p>
            </Reveal>
          ))}
        </ol>
      </section>

      </ContinuedDecor>

      {/* Appel final plein écran */}
      <section className="relative flex min-h-[90svh] items-center overflow-hidden" aria-label="Commencer">
        <div aria-hidden className="absolute inset-0 bg-[url('/hero/akali.webp')] bg-cover bg-[position:65%_25%] opacity-90" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-bg via-transparent to-bg" />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(90deg,rgb(8_8_18/0.92)_10%,rgb(8_8_18/0.35)_60%,transparent)]" />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(100deg,rgb(146_46_255/0.16),transparent_60%)]" />
        <Embers className="pointer-events-none absolute inset-0 h-full w-full" density={0.6} />
        <div aria-hidden className="grain pointer-events-none absolute inset-0" />
        {/* Haut fondu dans le fond, au-dessus du grain et des teintes : pas de bord avec les étapes */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-bg to-transparent" />
        <div className="relative mx-auto w-full max-w-6xl px-5 md:px-10">
          <Reveal>
            <h2 className="font-poster text-[17vw] uppercase leading-[0.98] text-white md:text-[10vw]">
              Ta prochaine
              <span className="block">défaite</span>
              te fait monter.
            </h2>
          </Reveal>
          <Reveal delay={150} className="mt-10 flex flex-wrap items-center gap-5">
            <Link className="btn-cta" href={start}>
              <span className="grid h-9 w-9 place-items-center rounded-full bg-black/80 text-white"><Icon name="bolt" size={14} /></span>
              {loggedIn ? "Ouvrir CoachGG" : "Créer mon compte gratuit"}
            </Link>
            <p className="max-w-xs text-sm text-white/55">Uniquement les API officielles de Riot. Aucune lecture du jeu, aucune action à ta place.</p>
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 md:px-10">
        <LegalFooter />
      </div>
    </>
  );
}
