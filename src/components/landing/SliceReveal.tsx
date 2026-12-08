"use client";
// Transition au défilement : une lame lumineuse traverse l'écran en diagonale et révèle Akali derrière la coupe,
// pendant que des mots géants défilent en sens inverse. Uniquement des transformations (calculées par la carte
// graphique) : pas de vidéo, pas de canvas, pas de flou animé, pour rester fluide sur téléphone.
//
// La « fenêtre » de la coupe est un calque tourné et décalé ; l'image qu'il contient reçoit exactement la
// transformation inverse, donc elle reste immobile à l'écran pendant que le bord de la fenêtre balaie l'image.
import { useEffect, useRef } from "react";

const ANGLE = -14; // inclinaison de la coupe, en degrés
const SCALE = 2.2; // la fenêtre est agrandie pour couvrir tout l'écran une fois tournée

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const ease = (t: number) => 1 - Math.pow(1 - t, 3);

export function SliceReveal() {
  const section = useRef<HTMLElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const backShade = useRef<HTMLDivElement>(null);
  const rowA = useRef<HTMLDivElement>(null);
  const rowB = useRef<HTMLDivElement>(null);
  const win = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const edge = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const lines = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, shown = -1, vw = 0, vh = 0, start = 0;
    const measure = () => {
      vw = window.innerWidth; vh = window.innerHeight;
      // Décalage où la fenêtre est entièrement hors de l'écran (coin le plus éloigné, dans le repère tourné)
      const r = (Math.abs(ANGLE) * Math.PI) / 180;
      start = (vw * SCALE) / 2 + (vw / 2) * Math.cos(r) + (vh / 2) * Math.sin(r) + 40;
      shown = -1;
    };
    measure();

    const apply = (p: number) => {
      // 0 → 0.42 : on plonge dans Yone pendant que la lame passe ; puis Akali se pose et le texte arrive
      const dive = ease(seg(p, 0, 0.42));
      back.current!.style.transform = `scale(${1.08 + dive * 0.35}) translate3d(0, ${-dive * 3}%, 0)`;
      backShade.current!.style.opacity = String(0.35 + dive * 0.4);

      const cut = ease(seg(p, 0.06, 0.42));
      const x = start * (1 - cut);
      win.current!.style.transform = `rotate(${ANGLE}deg) translate3d(${x}px, 0, 0) scale(${SCALE})`;
      inner.current!.style.transform = `scale(${1 / SCALE}) translate3d(${-x}px, 0, 0) rotate(${-ANGLE}deg)`;
      front.current!.style.transform = `scale(${1.25 - ease(seg(p, 0.06, 0.9)) * 0.25}) translate3d(${(1 - ease(seg(p, 0.06, 0.9))) * -3}%, 0, 0)`;
      shade.current!.style.opacity = String(ease(seg(p, 0.45, 0.7)));
      // La lumière du bord s'éteint une fois la coupe terminée
      edge.current!.style.opacity = String(cut > 0 && cut < 1 ? 1 : 1 - seg(p, 0.42, 0.5));

      // Mots géants : défilent en sens inverse, plus vite que le défilement
      rowA.current!.style.transform = `translate3d(${(0.1 - p) * 110}vw, 0, 0)`;
      rowB.current!.style.transform = `translate3d(${(p - 0.75) * 110}vw, 0, 0)`;
      // La ligne pleine passe devant Akali, puis s'efface pour laisser la place au titre
      rowB.current!.style.opacity = String(1 - seg(p, 0.4, 0.55));

      const txt = [seg(p, 0.5, 0.6), seg(p, 0.55, 0.68), seg(p, 0.68, 0.8)];
      lines.current.forEach((l, i) => {
        if (!l) return;
        const t = ease(txt[i] ?? 0);
        l.style.opacity = String(t);
        l.style.transform = `translate3d(0, ${(1 - t) * 60}px, 0)`;
      });
    };

    if (reduce) { apply(1); return; }

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const r = el.getBoundingClientRect();
      if (r.bottom < -50 || r.top > vh + 50) return;
      const target = clamp(-r.top / Math.max(1, el.offsetHeight - vh));
      if (shown >= 0 && Math.abs(target - shown) < 0.0005) return; // rien ne bouge : on ne touche pas au DOM
      shown = shown < 0 ? target : shown + (target - shown) * 0.2; // léger lissage, sans traîner
      apply(shown);
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener("resize", measure);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", measure); };
  }, []);

  const word = "font-poster whitespace-nowrap text-[26vw] uppercase leading-[0.82] md:text-[17vw]";
  return (
    <section ref={section} className="relative h-[260vh]" aria-label="Chaque mort a une raison">
      <div className="sticky top-0 h-[100svh] overflow-hidden bg-black">
        {/* Derrière : la suite de Yone, on plonge dedans */}
        <div ref={back} aria-hidden className="absolute inset-0 bg-[url('/hero/yone.webp')] bg-cover bg-[position:58%_30%] will-change-transform" />
        <div ref={backShade} aria-hidden className="absolute inset-0 bg-bg" style={{ opacity: 0.35 }} />

        {/* Mots géants, entre Yone et Akali : la coupe passe par-dessus */}
        <div aria-hidden className="absolute inset-x-0 top-[22%]">
          <div ref={rowA} className={`${word} text-transparent [-webkit-text-stroke:2px_rgb(255_255_255/0.75)] will-change-transform`}>
            Revois · Comprends · Revois · Comprends
          </div>
        </div>

        {/* La fenêtre de la coupe : révèle Akali */}
        <div ref={win} aria-hidden className="absolute inset-0 overflow-hidden will-change-transform" style={{ transform: `rotate(${ANGLE}deg) translate3d(200vw,0,0) scale(${SCALE})` }}>
          <div ref={inner} className="absolute inset-0 will-change-transform">
            <div ref={front} className="absolute inset-0 bg-[url('/hero/akali.webp')] bg-cover bg-[position:62%_25%] will-change-transform" />
            {/* Assombri seulement quand le titre arrive, et seulement en bas à gauche */}
            <div ref={shade} className="absolute inset-0 bg-[linear-gradient(20deg,rgb(8_8_18/0.92)_10%,rgb(8_8_18/0.35)_45%,transparent_70%)]" style={{ opacity: 0 }} />
            <div className="absolute inset-x-0 bottom-0 h-1/4 bg-gradient-to-t from-bg to-transparent" />
          </div>
          {/* Le fil de la lame, collé au bord de la coupe */}
          <div ref={edge} className="absolute inset-y-0 left-0 w-[1.5px] bg-white shadow-[0_0_8px_2px_rgb(255_255_255/0.9),0_0_30px_8px_rgb(211_74_255/0.85),0_0_70px_18px_rgb(146_46_255/0.6)]" />
        </div>

        {/* Ligne pleine : devant la coupe */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[22%] mt-[27vw] md:mt-[15vw]">
          <div ref={rowB} className={`${word} text-white will-change-transform [text-shadow:0_10px_60px_rgb(0_0_0/0.5)]`}>
            Corrige · Monte · Corrige · Monte
          </div>
        </div>

        <div aria-hidden className="grain pointer-events-none absolute inset-0" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-bg to-transparent" />

        {/* Texte final, par-dessus Akali */}
        <div className="absolute inset-x-0 bottom-0 z-10 mx-auto w-full max-w-6xl px-5 pb-14 md:px-10 md:pb-20">
          <p ref={(e) => { lines.current[0] = e; }} className="eyebrow text-white/70" style={{ opacity: 0 }}>Liamsi · analyse vidéo</p>
          <h2 ref={(e) => { lines.current[1] = e; }} className="mt-3 font-poster text-[14vw] uppercase leading-[0.92] md:text-[8vw]" style={{ opacity: 0 }}>
            Chaque mort<span className="block text-gradient">a une raison.</span>
          </h2>
          <p ref={(e) => { lines.current[2] = e; }} className="mt-5 max-w-md text-lg text-white/70" style={{ opacity: 0 }}>
            Liamsi la retrouve dans ta vidéo, te la montre à l&apos;image près, et te dit quoi faire à la place.
          </p>
        </div>
      </div>
    </section>
  );
}
