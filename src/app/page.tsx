import { LegalFooter } from "@/components/legal/LegalFooter";
import Link from "next/link";
import { getCurrentUser } from "@/server/auth/session";
import { Icon } from "@/components/icons";
import { HeroImmersive } from "@/components/landing/HeroImmersive";
import { MomentScroll } from "@/components/landing/MomentScroll";
import { ScrollFilm } from "@/components/landing/ScrollFilm";
import { Reveal } from "@/components/landing/Reveal";
import { Embers } from "@/components/landing/Embers";

// Peu de choses, mais qui marquent : une scène d'ouverture, un moment de replay, trois étapes, un appel final.
const steps = [
  { n: "01", title: "Tu joues.", text: "Importe ta partie, ou laisse l'appli PC l'enregistrer pour toi." },
  { n: "02", title: "Liamsi regarde.", text: "L'IA vidéo retrouve tes morts et tes combats, et les relie à tes stats Riot." },
  { n: "03", title: "Tu montes.", text: "La bonne décision dessinée sur l'image, puis des exercices tirés de tes vraies erreurs." },
];

export default async function Home() {
  const user = await getCurrentUser();
  const start = user ? "/app" : "/register";
  return (
    <main className="relative overflow-x-clip bg-bg">
      <HeroImmersive startHref={start} loggedIn={!!user} />

      {/* Le guerrier de CoachGG (personnage original, vidéo générée) dégaine au rythme du défilement */}
      <ScrollFilm
        base="/hero/draw/f"
        count={61}
        poster="/hero/ronin-poster.webp"
        label="Liamsi dégaine"
        lines={[
          { text: "Il regarde ta partie.", from: 0.04, to: 0.36 },
          { text: "Il trouve l'erreur.", from: 0.36, to: 0.62 },
          { text: "Et il la tranche.", from: 0.62, to: 1.01 },
        ]}
      />

      <MomentScroll />

      {/* Trois étapes, en très grand */}
      <section className="relative mx-auto max-w-6xl px-5 py-32 md:px-10" aria-label="Comment ça marche">
        <Reveal><p className="eyebrow">Comment ça marche</p></Reveal>
        <ol className="mt-10 divide-y divide-white/10 border-y border-white/10">
          {steps.map((s, i) => (
            <Reveal as="li" key={s.n} delay={i * 120} className="group grid items-baseline gap-4 py-10 md:grid-cols-[14rem_1fr_1.1fr] md:gap-10">
              <span className="font-poster text-7xl leading-none text-transparent [-webkit-text-stroke:1.5px_rgb(196_139_255/0.7)] transition-colors duration-500 group-hover:text-accent-2 md:text-8xl">{s.n}</span>
              <h3 className="font-poster text-5xl uppercase leading-none md:text-6xl">{s.title}</h3>
              <p className="max-w-md text-lg text-white/60">{s.text}</p>
            </Reveal>
          ))}
        </ol>
      </section>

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
