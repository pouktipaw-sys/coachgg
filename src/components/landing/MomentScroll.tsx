"use client";
// Scène « collée » pilotée par le défilement : la ligne de stats froide se fait barrer,
// puis le replay s'arrête à 14:32 et Liamsi écrit la bonne décision, mot par mot.
import { useEffect, useRef, useState } from "react";

const COACH = ["Tu", "avances", "sans", "vision", "face", "à", "3", "ennemis."];
const FIX = ["Recule", "vers", "ta", "tour."];
// Repères de la frise du replay (en % de la partie) : morts en rouge, combats en violet.
const MARKS = [
  { at: 18, kind: "fight" }, { at: 31, kind: "death" }, { at: 44, kind: "fight" },
  { at: 50.6, kind: "key" }, { at: 63, kind: "death" }, { at: 77, kind: "fight" }, { at: 88, kind: "death" },
] as const;
const KEY_AT = 50.6; // 14:32 sur une partie de 28:41

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));

export function MomentScroll() {
  const ref = useRef<HTMLElement>(null);
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const total = el.offsetHeight - window.innerHeight;
      setP(clamp(-r.top / Math.max(1, total)));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); cancelAnimationFrame(raf); };
  }, []);

  const strike = seg(p, 0.14, 0.28);
  const oldOut = seg(p, 0.28, 0.38);
  const cursor = seg(p, 0.3, 0.5) * KEY_AT; // la tête de lecture file vers 14:32
  const paused = p >= 0.5;
  const stampIn = seg(p, 0.48, 0.56);
  const words = seg(p, 0.56, 0.78) * COACH.length;
  const fixIn = seg(p, 0.8, 0.92);
  const secs = paused ? 14 * 60 + 32 : Math.round((cursor / 100) * (28 * 60 + 41));
  const clock = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;

  return (
    <section ref={ref} id="le-moment" className="relative h-[340vh]" aria-label="Ce que CoachGG change">
      <div className="sticky top-0 flex h-[100svh] flex-col justify-center overflow-hidden px-5 md:px-10">
        {/* Halo qui vire au doré quand le replay se fige */}
        {/* Deux halos en dégradé (pas de flou, coûteux à recalculer) : on passe de l'un à l'autre en fondu */}
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[90vmin] w-[90vmin] -translate-x-1/2 -translate-y-1/2 rounded-full transition-opacity duration-700"
          style={{ background: "radial-gradient(closest-side, rgb(146 46 255 / 0.2), transparent)", opacity: paused ? 0 : 1 }} />
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[90vmin] w-[90vmin] -translate-x-1/2 -translate-y-1/2 rounded-full transition-opacity duration-700"
          style={{ background: "radial-gradient(closest-side, rgb(251 191 36 / 0.18), transparent)", opacity: paused ? 1 : 0 }} />

        <div className="relative mx-auto w-full max-w-6xl">
          {/* Avant : le site de stats classique */}
          <div style={{ opacity: 1 - oldOut, transform: `translateY(${oldOut * -40}px) scale(${1 - oldOut * 0.06})` }} className={oldOut >= 1 ? "invisible absolute" : "absolute inset-x-0 top-1/2 -translate-y-1/2"}>
            <p className="eyebrow text-white/45">Un site de stats classique</p>
            <p className="mt-4 font-poster text-[13vw] uppercase leading-[1.02] text-white/85 md:text-[9vw]">
              {["9 morts. KDA 2,1.", "Défaite."].map((line, i) => (
                <span key={line} className={`relative block w-fit ${i ? "text-loss/90" : ""}`}>
                  {line}
                  <span aria-hidden className="absolute -inset-x-[0.06em] top-[54%] h-[0.08em] origin-left rounded-full bg-white" style={{ transform: `scaleX(${seg(strike, i * 0.45, i * 0.45 + 0.55)}) rotate(-1.5deg)` }} />
                </span>
              ))}
            </p>
            <p className="mt-6 max-w-md text-white/60" style={{ opacity: strike }}>Et maintenant ? Tu sais que c&apos;était mauvais. Pas ce qu&apos;il fallait changer.</p>
          </div>

          {/* Après : Liamsi fige le replay */}
          <div style={{ opacity: seg(p, 0.36, 0.44) }}>
            <p className="eyebrow">Liamsi · replay de ta partie</p>
            <div className="mt-3 flex items-baseline gap-4">
              <p className="font-poster text-[22vw] leading-[0.85] tabular-nums md:text-[14vw]"
                style={{ color: paused ? "var(--color-gold)" : "#fff", textShadow: paused ? "0 0 60px rgb(251 191 36 / 0.45)" : "none", transform: `scale(${1 + stampIn * 0.04})`, transformOrigin: "left" }}>
                {clock}
              </p>
              <span className="badge border-gold/50 bg-gold/10 text-gold transition-opacity duration-300" style={{ opacity: stampIn }}>
                <span className="block h-2.5 w-1 bg-gold" /><span className="block h-2.5 w-1 bg-gold" /> PAUSE
              </span>
            </div>
            <p className="mt-6 max-w-4xl font-display text-3xl font-semibold leading-tight md:text-5xl" aria-label={`${COACH.join(" ")} ${FIX.join(" ")}`}>
              {COACH.map((w, i) => (
                <span key={i} className="inline-block transition-all duration-300" style={{ opacity: words > i ? 1 : 0.08, transform: words > i ? "none" : "translateY(10px)" }}>
                  {w}&nbsp;
                </span>
              ))}
              <span className="mt-2 block text-gradient" style={{ opacity: fixIn, transform: `translateY(${(1 - fixIn) * 20}px)` }}>{FIX.join(" ")}</span>
            </p>
          </div>

          {/* Frise du replay */}
          <div className="absolute inset-x-0 top-[calc(100%+3rem)] md:top-[calc(100%+5rem)]" style={{ opacity: seg(p, 0.3, 0.38) }}>
            <div className="relative h-1.5 rounded-full bg-white/10">
              <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-accent to-magenta" style={{ width: `${cursor}%` }} />
              {MARKS.map((m) => (
                <span key={m.at} className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-bg ${m.kind === "death" ? "bg-loss" : m.kind === "key" ? "bg-gold" : "bg-accent-2"}`} style={{ left: `${m.at}%`, scale: m.kind === "key" && paused ? "1.6" : "1" }} />
              ))}
              <span className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-magenta bg-white shadow-[0_0_18px_rgb(211_74_255/0.9)]" style={{ left: `${cursor}%` }} />
            </div>
            <div className="mt-2 flex justify-between text-[11px] tabular-nums text-white/40"><span>00:00</span><span>28:41</span></div>
          </div>
        </div>
      </div>
    </section>
  );
}
