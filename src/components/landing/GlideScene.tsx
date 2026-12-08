"use client";
// « Page 2 » qui sort de l'ouverture sans transition visible : son illustration se fond, sur tous ses bords,
// dans la couleur exacte du fond de la page (la même que le bas de l'ouverture), et la section remonte sous
// l'ouverture (marge négative). Au défilement, chaque couche avance à sa vitesse (parallaxe) : l'image plus
// lentement que la page, le texte un peu plus vite. Uniquement transform et opacity.
import { useEffect, useRef } from "react";
import { Embers } from "./Embers";

const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function GlideScene() {
  const section = useRef<HTMLElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = section.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0, last = NaN;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      if (r.bottom < 0 || r.top > vh) return;
      // 0 quand la section entre par le bas, 1 quand elle sort par le haut
      const p = clamp((vh - r.top) / (r.height + vh));
      if (Math.abs(p - last) < 0.0005) return;
      last = p;
      const c = p - 0.5; // centré : 0 quand la section est au milieu de l'écran
      art.current!.style.transform = `translate3d(0, ${c * -22}vh, 0) scale(${1.12 - p * 0.1})`;
      copy.current!.style.transform = `translate3d(0, ${c * -14}vh, 0)`;
      copy.current!.style.opacity = String(clamp((p - 0.3) / 0.12) * (1 - clamp((p - 0.82) / 0.12)));
      glow.current!.style.opacity = String(clamp((p - 0.2) / 0.3));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <section ref={section} className="pointer-events-none relative -mt-[28svh] min-h-[115svh] overflow-hidden" aria-label="Liamsi regarde ta partie">
      {/* Illustration : bords fondus dans la couleur du fond */}
      <div aria-hidden className="absolute inset-0">
        {/* Le masque rend le haut et le bas transparents : l'image apparaît par-dessus le bas sombre de l'ouverture */}
        <div ref={art} className="absolute inset-y-0 right-0 w-full will-change-transform md:w-[78%]"
          style={{ maskImage: "linear-gradient(180deg, transparent 0%, #000 34%, #000 66%, transparent 100%)", WebkitMaskImage: "linear-gradient(180deg, transparent 0%, #000 34%, #000 66%, transparent 100%)" }}>
          <div className="absolute inset-0 bg-[url('/hero/aphelios.webp')] bg-cover bg-[position:35%_40%]" />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,var(--color-bg)_0%,rgb(8_8_18/0.55)_30%,rgb(8_8_18/0)_60%)]" />
          <div className="absolute inset-0 bg-[linear-gradient(100deg,rgb(146_46_255/0.2),transparent_60%)] mix-blend-color" />
        </div>
        <div ref={glow} className="absolute left-[55%] top-[45%] h-[60vmin] w-[60vmin] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-0"
          style={{ background: "radial-gradient(closest-side, rgb(146 46 255/0.28), transparent)" }} />
      </div>
      <Embers className="pointer-events-none absolute inset-0 h-full w-full" density={0.35} />
      <div aria-hidden className="grain pointer-events-none absolute inset-0" />

      {/* Texte */}
      <div className="relative flex min-h-[115svh] items-center">
        <div ref={copy} className="pointer-events-auto mx-auto w-full max-w-6xl px-5 will-change-transform md:px-10" style={{ opacity: 0 }}>
          <div className="max-w-md">
            <p className="eyebrow text-white/60">Liamsi · analyse vidéo</p>
            <h2 className="mt-4 font-poster text-6xl uppercase leading-[0.92] md:text-8xl">
              Chaque mort
              <span className="block text-gradient">a une raison.</span>
            </h2>
            <p className="mt-6 text-lg text-white/70">
              Liamsi regarde ta partie à ta place, retrouve le moment où tout a basculé et te montre, à l&apos;image près, ce qu&apos;il fallait faire.
            </p>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/55">
              <li>Tes morts expliquées</li>
              <li>La bonne décision dessinée</li>
              <li>Des exercices sur mesure</li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
