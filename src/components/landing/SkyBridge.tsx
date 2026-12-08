"use client";
// Suite du décor d'ouverture : le ciel de nuit continue, une lune se lève derrière l'horizon et le dégradé
// glisse du bleu nuit vers le violet profond du replay. Écran figé (sticky) pendant que l'on fait défiler.
// Uniquement transform et opacity (calculés par la carte graphique) : fluide même sur téléphone.
import { useEffect, useRef } from "react";
import { DEEP } from "./scene";

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function SkyBridge() {
  const section = useRef<HTMLElement>(null);
  const r = {
    teal: useRef<HTMLDivElement>(null),
    violet: useRef<HTMLDivElement>(null),
    moon: useRef<HTMLDivElement>(null),
    halo: useRef<HTMLDivElement>(null),
    reflet: useRef<HTMLDivElement>(null),
    horizon: useRef<HTMLDivElement>(null),
    auroraA: useRef<HTMLDivElement>(null),
    auroraB: useRef<HTMLDivElement>(null),
    text: useRef<HTMLDivElement>(null),
    out: useRef<HTMLDivElement>(null),
  };

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const set = (k: keyof typeof r, t: string, o?: number) => {
      const n = r[k].current;
      if (!n) return;
      n.style.transform = t;
      if (o !== undefined) n.style.opacity = String(o);
    };
    const apply = (p: number) => {
      // Ciel : bleu nuit (couleurs du décor de Yone) puis violet profond
      r.teal.current!.style.opacity = String(ease(seg(p, 0, 0.3)) * (1 - seg(p, 0.45, 0.85)));
      r.violet.current!.style.opacity = String(ease(seg(p, 0.35, 0.85)));
      // La lune monte derrière l'horizon
      const rise = easeInOut(seg(p, 0.05, 0.6));
      set("moon", `translate3d(-50%, ${(1 - rise) * 62}%, 0) scale(${0.85 + rise * 0.15})`);
      set("halo", `translate3d(-50%, ${(1 - rise) * 40}%, 0) scale(${0.6 + rise * 0.6})`, 0.25 + rise * 0.75);
      set("reflet", `translate3d(-50%, 0, 0) scaleX(${0.4 + rise * 0.6})`, rise * 0.7);
      const h = ease(seg(p, 0, 0.3));
      set("horizon", `scaleX(${0.08 + h * 0.92})`, Math.min(1, h * 2.5));
      set("auroraA", `translate3d(${-15 + p * 30}vw, ${10 - p * 25}vh, 0) rotate(${p * 30}deg)`);
      set("auroraB", `translate3d(${12 - p * 28}vw, ${5 - p * 20}vh, 0) rotate(${-p * 25}deg)`);
      const t = ease(seg(p, 0.42, 0.62));
      set("text", `translate3d(0, ${(1 - t) * 50}px, 0) scale(${0.94 + t * 0.06})`, t);
      // Tout se fond dans le nouveau fond, repris par la section suivante
      r.out.current!.style.opacity = String(easeInOut(seg(p, 0.8, 1)));
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { apply(0.65); return; }
    let raf = 0, shown = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const b = el.getBoundingClientRect();
      const vh = window.innerHeight;
      if (b.bottom < 0 || b.top > vh) return;
      const target = clamp(-b.top / Math.max(1, b.height - vh));
      if (shown >= 0 && Math.abs(target - shown) < 0.0004) return; // immobile : on ne touche à rien
      shown = shown < 0 ? target : shown + (target - shown) * 0.2;
      apply(shown);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <section ref={section} aria-label="Transition" className="relative h-[220vh]">
      <div className="sticky top-0 h-[100svh] overflow-hidden bg-bg">
        {/* Couches de ciel, qui se relaient en fondu */}
        <div ref={r.teal} aria-hidden className="absolute inset-0 opacity-0"
          style={{ background: "linear-gradient(180deg, var(--color-bg) 0%, #0d1a2c 35%, #1d3a4f 66%, #0b0f1f 67%, #080812 100%)" }} />
        <div ref={r.violet} aria-hidden className="absolute inset-0 opacity-0"
          style={{ background: `linear-gradient(180deg, #0c0820 0%, #2a1255 40%, #4a1f86 66%, #120a28 67%, ${DEEP} 100%)` }} />

        {/* Lueurs d'aurore */}
        <div ref={r.auroraA} aria-hidden className="pointer-events-none absolute left-0 top-0 h-[70vmax] w-[70vmax] rounded-full will-change-transform"
          style={{ background: "radial-gradient(closest-side, rgb(146 46 255/0.35), rgb(146 46 255/0.08) 60%, transparent)" }} />
        <div ref={r.auroraB} aria-hidden className="pointer-events-none absolute right-0 top-0 h-[55vmax] w-[55vmax] rounded-full will-change-transform"
          style={{ background: "radial-gradient(closest-side, rgb(89 213 255/0.22), rgb(211 74 255/0.06) 60%, transparent)" }} />

        {/* Le ciel au-dessus de l'horizon (66 %) : la lune y monte, coupée par l'horizon */}
        <div aria-hidden className="absolute inset-x-0 top-0 h-[66%] overflow-hidden">
          <div ref={r.halo} className="absolute bottom-0 left-1/2 h-[130vmin] w-[130vmin] rounded-full will-change-transform"
            style={{ transformOrigin: "50% 100%", background: "radial-gradient(closest-side, rgb(201 180 255/0.45), rgb(146 46 255/0.18) 45%, transparent 75%)" }} />
          <div ref={r.moon} className="absolute bottom-[-4vmin] left-1/2 h-[36vmin] w-[36vmin] rounded-full will-change-transform"
            style={{ background: "radial-gradient(circle at 42% 38%, #fff 0%, #f1e8ff 30%, #cdb6ff 62%, #a57cff 100%)", boxShadow: "0 0 60px 10px rgb(205 182 255/0.55), 0 0 160px 40px rgb(146 46 255/0.45)" }} />
        </div>

        {/* L'horizon et le reflet de la lune dans l'eau */}
        <div ref={r.horizon} aria-hidden className="absolute inset-x-0 top-[66%] h-px origin-center bg-[linear-gradient(90deg,transparent,rgb(196_139_255/0.9)_25%,#fff_50%,rgb(196_139_255/0.9)_75%,transparent)] shadow-[0_0_16px_3px_rgb(196_139_255/0.6)] will-change-transform"
          style={{ transform: "scaleX(0.08)", opacity: 0 }} />
        <div ref={r.reflet} aria-hidden className="absolute left-1/2 top-[66%] h-[26%] w-[44vmin] opacity-0 will-change-transform"
          style={{ background: "repeating-linear-gradient(180deg, rgb(225 210 255/0.35) 0 1px, transparent 1px 7px)", maskImage: "radial-gradient(50% 100% at 50% 0%, #000 30%, transparent)", WebkitMaskImage: "radial-gradient(50% 100% at 50% 0%, #000 30%, transparent)" }} />

        <div aria-hidden className="grain pointer-events-none absolute inset-0" />

        {/* Texte, devant la lune */}
        <div ref={r.text} className="absolute inset-x-0 top-[9%] px-5 text-center will-change-transform" style={{ opacity: 0 }}>
          <p className="font-poster text-[13vw] uppercase leading-[0.95] [text-shadow:0_8px_40px_rgb(8_8_18/0.6)] md:text-[6vw]">
            Et si tu savais
            <span className="block text-gradient">pourquoi ?</span>
          </p>
        </div>

        {/* Fondu final vers le fond de la section suivante */}
        <div ref={r.out} aria-hidden className="pointer-events-none absolute inset-0 opacity-0" style={{ background: DEEP }} />
      </div>
    </section>
  );
}
