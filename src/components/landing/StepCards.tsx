"use client";
// Les trois étapes en cartes : celle du milieu se retourne pour montrer l'étape, comme une carte qu'on pioche.
// Seul « transform » bouge (rotation 3D d'une carte) : rien de coûteux à redessiner.
import { useCallback, useEffect, useRef, useState } from "react";
import { Reveal } from "./Reveal";

const steps = [
  { title: "Tu joues.", text: "Importe ta partie, ou laisse l'appli PC l'enregistrer pour toi.", art: "/hero/card-akali.webp", champ: "Akali Fleur spirituelle" },
  { title: "Liamsi regarde.", text: "L'IA vidéo retrouve tes morts et tes combats, et les relie à tes stats Riot.", art: "/hero/card-thresh.webp", champ: "Thresh Fleur spirituelle" },
  { title: "Tu montes.", text: "La bonne décision dessinée sur l'image, puis des exercices tirés de tes vraies erreurs.", art: "/hero/card-vayne.webp", champ: "Vayne Fleur spirituelle" },
];

const FLIP_MS = 650;

function Gem({ className }: { className: string }) {
  return <span aria-hidden className={`absolute h-3 w-3 rotate-45 border border-gold/80 bg-gradient-to-br from-magenta to-accent shadow-[0_0_10px_rgb(211_74_255/0.8)] ${className}`} />;
}

function CardBack({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`card-back rounded-2xl shadow-[0_30px_60px_-20px_rgb(0_0_0/0.8)] ${className}`} />;
}

export function StepCards() {
  const root = useRef<HTMLElement>(null);
  const [idx, setIdx] = useState(0);
  const [face, setFace] = useState(false); // carte du milieu retournée côté illustration
  const [auto, setAuto] = useState(true);
  const busy = useRef(false);
  const seen = useRef(false);

  const go = useCallback((to: number) => {
    if (busy.current) return;
    busy.current = true;
    setFace(false);
    setTimeout(() => {
      setIdx((to + steps.length) % steps.length);
      setFace(true);
      setTimeout(() => { busy.current = false; }, FLIP_MS);
    }, FLIP_MS);
  }, []);

  // Première carte retournée quand la section arrive à l'écran ; défilement automatique tant qu'elle est visible
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      setVisible(!!e?.isIntersecting);
      if (e?.isIntersecting && !seen.current) {
        seen.current = true;
        setTimeout(() => setFace(true), 350);
      }
    }, { threshold: 0.45 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || !auto) return;
    const t = setInterval(() => go(idx + 1), 5200);
    return () => clearInterval(t);
  }, [visible, auto, idx, go]);

  const step = steps[idx]!;
  const user = (to: number) => { setAuto(false); go(to); };

  return (
    <section ref={root} className="relative overflow-hidden py-24 md:py-32" aria-label="Comment ça marche">
      {/* Fond violet de table de jeu, fondu dans la page en haut et en bas */}
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(70%_60%_at_50%_50%,#2b1650,#150b28_70%,var(--color-bg))]" />
      <div aria-hidden className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-bg to-transparent" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-bg to-transparent" />

      <div className="relative mx-auto max-w-6xl px-5 md:px-10">
        <Reveal className="text-center">
          <p className="eyebrow text-white">Comment ça marche</p>
          <h2 className="mt-4 font-poster text-[13vw] uppercase leading-none text-white sm:text-7xl md:text-8xl">Trois cartes.<span className="block">Un rang de plus.</span></h2>
        </Reveal>

        <div className="relative mt-14 flex items-center justify-center gap-4 [perspective:1600px] md:mt-20 md:gap-10">
          <CardBack className="absolute left-1/2 top-1/2 aspect-[2/3] w-[46vw] -translate-x-[115%] -translate-y-1/2 -rotate-6 opacity-80 sm:static sm:w-[clamp(120px,18vw,230px)] sm:shrink-0 sm:translate-x-0 sm:translate-y-0 sm:rotate-0 sm:opacity-90" />

          {/* Carte du milieu : dos ↔ étape */}
          <div className="relative z-10 aspect-[2/3] w-[min(68vw,330px)] shrink-0">
            <div className="absolute inset-0 transition-transform ease-[cubic-bezier(.6,0,.2,1)] [transform-style:preserve-3d]"
              style={{ transform: `rotateY(${face ? 180 : 0}deg)`, transitionDuration: `${FLIP_MS}ms` }}>
              <CardBack className="absolute inset-0 [backface-visibility:hidden]" />
              <div className="absolute inset-0 overflow-hidden rounded-2xl border-2 border-accent-2/80 bg-[#140a26] shadow-[0_30px_80px_-20px_rgb(146_46_255/0.6)] [backface-visibility:hidden] [transform:rotateY(180deg)]">
                <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${step.art})` }} />
                <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-[#140a26] via-[#140a26]/90 to-transparent" />
                <p className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-white/30 bg-black/50 px-3 py-0.5 text-[11px] font-bold tracking-widest text-white">0{idx + 1} / 03</p>
                <div className="absolute inset-x-0 bottom-0 p-5 text-center">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.3em] text-white/70">{step.champ}</p>
                  <h3 className="font-poster text-4xl uppercase leading-none text-white md:text-5xl">{step.title}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-white/85">{step.text}</p>
                </div>
                <Gem className="left-2 top-2" /><Gem className="right-2 top-2" /><Gem className="bottom-2 left-2" /><Gem className="bottom-2 right-2" />
              </div>
            </div>
          </div>

          <CardBack className="absolute left-1/2 top-1/2 aspect-[2/3] w-[46vw] translate-x-[15%] -translate-y-1/2 rotate-6 opacity-80 sm:static sm:w-[clamp(120px,18vw,230px)] sm:shrink-0 sm:translate-x-0 sm:translate-y-0 sm:rotate-0 sm:opacity-90" />
        </div>

        {/* Navigation : précédent, tirets, suivant */}
        <div className="mt-12 flex items-center justify-between gap-6 sm:justify-center sm:gap-14">
          <button type="button" onClick={() => user(idx - 1)} aria-label="Étape précédente" className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.25em] text-white">
            <span className="grid h-9 w-9 place-items-center rounded-md bg-magenta text-white">‹</span> <span className="hidden sm:inline">Précédent</span>
          </button>
          <div className="flex gap-2">
            {steps.map((s, i) => (
              <button key={s.title} type="button" aria-label={`Étape ${i + 1}`} onClick={() => i !== idx && user(i)}
                className={`h-1 w-8 rounded-full transition-colors ${i === idx ? "bg-magenta" : "bg-white/25"}`} />
            ))}
          </div>
          <button type="button" onClick={() => user(idx + 1)} aria-label="Étape suivante" className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.25em] text-white">
            <span className="hidden sm:inline">Suivant</span> <span className="grid h-9 w-9 place-items-center rounded-md bg-magenta text-white">›</span>
          </button>
        </div>
      </div>
    </section>
  );
}
