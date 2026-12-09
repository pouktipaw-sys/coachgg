// Deuxième scène de l'accueil, façon livre illustré : le texte à gauche, la scène peinte à droite.
import { Reveal } from "./Reveal";
import { Embers } from "./Embers";

const points = ["Replay vidéo de tes games", "Stats officielles Riot", "Exercices sur tes vraies erreurs"];

export function CoachScene() {
  return (
    <section className="relative flex min-h-[100svh] items-end overflow-hidden md:items-center" aria-label="Le coach">
      {/* La scène peinte : cadrée sur le personnage, à droite (en haut sur téléphone) */}
      <div aria-hidden className="scene-coach absolute inset-0 bg-cover bg-[position:78%_center] md:bg-[position:right_center]" />
      {/* Fondus cuits dans des dégradés simples : le texte reste lisible, aucun bord avec les sections voisines */}
      <div aria-hidden className="absolute inset-0 bg-[linear-gradient(0deg,var(--color-bg)_8%,rgb(8_8_18/0.85)_42%,transparent_70%)] md:bg-[linear-gradient(90deg,var(--color-bg)_6%,rgb(8_8_18/0.8)_38%,transparent_65%)]" />
      <div aria-hidden className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-bg to-transparent" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-bg to-transparent" />
      <Embers className="pointer-events-none absolute inset-0 h-full w-full" density={0.5} />

      <div className="relative mx-auto w-full max-w-6xl px-5 pb-20 md:px-10 md:pb-0">
        <div className="max-w-xl">
          <Reveal><p className="eyebrow text-white">Ton coach, version IA</p></Reveal>
          <Reveal delay={100}>
            <h2 className="mt-4 font-poster text-[14vw] uppercase leading-[0.95] text-white sm:text-7xl md:text-8xl">
              Il regarde
              <span className="block">chaque game.</span>
            </h2>
          </Reveal>
          <Reveal delay={200}>
            <p className="mt-6 max-w-md text-lg text-white/85">
              Liamsi revoit ta partie comme un coach pro : chaque mort, chaque combat, chaque décision. Puis il te dit exactement quoi changer.
            </p>
          </Reveal>
          <Reveal delay={300}>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-white">
              {points.map((p) => (
                <li key={p} className="flex items-center gap-2"><span className="h-1.5 w-1.5 rotate-45 bg-accent-2" />{p}</li>
              ))}
            </ul>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
