"use client";
// Suite de l'ouverture, façon « page continue » : le décor s'efface, il ne reste que Yone détouré sur le fond
// sombre, et il voyage d'un côté à l'autre pendant que les trois étapes défilent (compteur 01/03).
// Derrière lui, un chiffre géant change à chaque étape (même principe de texte derrière le sujet que l'ouverture).
// Écran figé (sticky) ; uniquement transform et opacity, donc fluide sur téléphone.
import { useEffect, useRef } from "react";

type Ch = { n: string; title: string; text: string };
const CHAPTERS: Ch[] = [
  { n: "01", title: "Tu joues.", text: "Importe ta partie, ou laisse l'appli PC l'enregistrer pour toi." },
  { n: "02", title: "Liamsi regarde.", text: "L'IA vidéo retrouve tes morts et tes combats, et les relie à tes stats Riot." },
  { n: "03", title: "Tu montes.", text: "La bonne décision dessinée sur l'image, puis des exercices tirés de tes vraies erreurs." },
];

// Position de Yone à chaque étape : x (fraction de la largeur), y (fraction de la hauteur), échelle
type Pose = { x: number; y: number; s: number };
const POSES_WIDE: Pose[] = [
  { x: 0.02, y: 0.04, s: 1.1 }, // arrivée : encore proche, comme dans l'ouverture
  { x: 0.2, y: 0.02, s: 1 }, // 01 : à droite, texte à gauche
  { x: -0.22, y: 0.04, s: 0.94 }, // 02 : à gauche, texte à droite
  { x: 0.06, y: 0, s: 1.06 }, // 03 : au centre
];
const POSES_TALL: Pose[] = [
  { x: 0.08, y: 0.02, s: 1.08 },
  { x: 0.26, y: -0.16, s: 1 },
  { x: -0.26, y: -0.16, s: 0.96 },
  { x: 0.04, y: -0.18, s: 1.04 },
];

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const smooth = (t: number) => t * t * (3 - 2 * t);
// Fenêtres de chaque étape (début, fin) sur la progression 0 → 1
const WIN: [number, number][] = [[0.1, 0.38], [0.4, 0.68], [0.7, 1.01]];

export function Chapters() {
  const section = useRef<HTMLElement>(null);
  const actor = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLDivElement>(null);
  const nums = useRef<(HTMLDivElement | null)[]>([]);
  const texts = useRef<(HTMLDivElement | null)[]>([]);
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    let vw = 0, vh = 0, poses = POSES_WIDE;
    const measure = () => {
      vw = window.innerWidth; vh = window.innerHeight;
      poses = vw / vh < 0.9 ? POSES_TALL : POSES_WIDE;
    };
    measure();

    const apply = (p: number) => {
      // Trajet de Yone : il reste en place pendant une étape et se déplace entre deux étapes
      const k1 = smooth(seg(p, 0.02, 0.14)), k2 = smooth(seg(p, 0.33, 0.45)), k3 = smooth(seg(p, 0.63, 0.75));
      const [a, b, c, d] = poses as [Pose, Pose, Pose, Pose];
      const lerp = (key: keyof Pose) => {
        let v = a[key] + (b[key] - a[key]) * k1;
        v += (c[key] - b[key]) * k2;
        v += (d[key] - c[key]) * k3;
        return v;
      };
      // Petit balancement pendant les déplacements, pour qu'il « flotte »
      const sway = Math.sin(p * Math.PI * 6) * 0.6;
      actor.current!.style.transform = `translate3d(${lerp("x") * vw}px, ${lerp("y") * vh}px, 0) scale(${lerp("s")}) rotate(${sway}deg)`;
      actor.current!.style.opacity = String(0.35 + smooth(seg(p, 0, 0.08)) * 0.65);
      glow.current!.style.opacity = String(0.55 + k3 * 0.45);

      CHAPTERS.forEach((_, i) => {
        const [s, e] = WIN[i]!;
        const inT = smooth(seg(p, s, s + 0.07));
        const outT = i === CHAPTERS.length - 1 ? 0 : smooth(seg(p, e - 0.06, e));
        const o = inT * (1 - outT);
        const t = texts.current[i];
        if (t) {
          t.style.opacity = String(o);
          t.style.transform = `translate3d(0, ${(1 - inT) * 50 - outT * 50}px, 0)`;
          t.style.visibility = o < 0.01 ? "hidden" : "visible";
        }
        const n = nums.current[i];
        if (n) {
          n.style.opacity = String(o);
          n.style.transform = `translate3d(0, ${(1 - inT) * 8 - outT * 8}vh, 0) scale(${0.9 + inT * 0.1})`;
        }
      });
      bar.current!.style.transform = `scaleX(${clamp((p - 0.1) / 0.9)})`;
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { apply(0.25); return; }
    let raf = 0, shown = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      const target = clamp(-r.top / Math.max(1, r.height - vh));
      if (shown >= 0 && Math.abs(target - shown) < 0.0004) return;
      shown = shown < 0 ? target : shown + (target - shown) * 0.16;
      apply(shown);
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener("resize", measure);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", measure); };
  }, []);

  return (
    <section ref={section} className="relative h-[420vh]" aria-label="Comment ça marche">
      <div className="sticky top-0 h-[100svh] overflow-hidden bg-bg">
        {/* Fond continu : même nuit que l'ouverture */}
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(90%_70%_at_50%_30%,rgb(36_20_80/0.9),transparent_70%)]" />

        {/* Chiffre géant, derrière Yone */}
        {CHAPTERS.map((c, i) => (
          <div key={c.n} ref={(e) => { nums.current[i] = e; }} aria-hidden
            className="absolute inset-x-0 top-[6%] text-center font-poster text-[62vw] leading-none text-transparent [-webkit-text-stroke:2px_rgb(196_139_255/0.35)] will-change-transform md:text-[40vw]"
            style={{ opacity: 0 }}>
            {c.n}
          </div>
        ))}

        {/* Yone et sa lueur, qui voyagent ensemble */}
        <div ref={actor} aria-hidden className="absolute inset-x-0 bottom-0 flex h-[70svh] justify-center will-change-transform md:h-[86svh]" style={{ transformOrigin: "50% 100%" }}>
          <div ref={glow} className="absolute bottom-[10%] left-1/2 h-[80%] w-[80vmin] -translate-x-1/2 rounded-full"
            style={{ background: "radial-gradient(closest-side, rgb(146 46 255/0.5), rgb(211 74 255/0.15) 55%, transparent)" }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/hero/yone-cut.webp" alt="" decoding="async"
            className="relative h-full w-auto max-w-none object-contain"
            style={{ maskImage: "linear-gradient(180deg, #000 78%, transparent)", WebkitMaskImage: "linear-gradient(180deg, #000 78%, transparent)" }} />
        </div>

        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-bg via-bg/60 to-transparent" />
        <div aria-hidden className="grain pointer-events-none absolute inset-0" />

        {/* Textes des étapes : à gauche, à droite, puis en bas */}
        {CHAPTERS.map((c, i) => (
          <div key={c.title} ref={(e) => { texts.current[i] = e; }}
            className={`absolute z-10 max-w-md px-5 md:px-10 ${
              i === 0 ? "bottom-[10%] left-0 md:bottom-auto md:top-[30%]" : i === 1 ? "bottom-[10%] right-0 md:bottom-auto md:top-[30%] md:text-right" : "bottom-[10%] left-0"
            }`}
            style={{ opacity: 0, visibility: "hidden" }}>
            <p className="eyebrow text-white/60">{c.n} / 03</p>
            <h3 className="mt-3 font-poster text-6xl uppercase leading-[0.92] md:text-8xl">{c.title}</h3>
            <p className="mt-4 text-base text-white/70 md:text-lg">{c.text}</p>
          </div>
        ))}

        {/* Progression */}
        <div className="absolute inset-x-5 top-6 z-10 h-px bg-white/10 md:inset-x-10">
          <div ref={bar} className="h-full origin-left bg-gradient-to-r from-accent to-magenta" style={{ transform: "scaleX(0)" }} />
        </div>
      </div>
    </section>
  );
}
