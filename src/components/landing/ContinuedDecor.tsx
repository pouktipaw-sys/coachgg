"use client";
// Le décor de l'ouverture continue sous les pages suivantes : une grande peinture verticale (même style que le
// splash de Yone) posée derrière elles. Son haut et son bas sont déjà fondus dans la couleur du fond, donc aucune
// coupure avec l'ouverture ni avec la suite. Elle défile plus lentement que la page, juste assez pour la couvrir
// du début à la fin. Uniquement transform pendant le défilement.
import { useEffect, useRef } from "react";

export function ContinuedDecor({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current, img = art.current;
    if (!el || !img || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0, k = 0, last = -1;
    // Vitesse choisie pour que l'image, plus courte que les pages, les couvre du haut jusqu'en bas.
    const measure = () => {
      const hs = el.offsetHeight, hi = img.offsetHeight, vh = window.innerHeight;
      k = Math.min(0.95, Math.max(0, (hs - hi) / Math.max(1, hs - vh)));
      last = -1;
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      if (r.top > vh || r.bottom < 0) return;
      const s = Math.min(Math.max(-r.top, 0), Math.max(0, r.height - vh));
      if (s === last) return;
      last = s;
      img.style.transform = `translate3d(0, ${(s * k).toFixed(1)}px, 0)`;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    raf = requestAnimationFrame(tick);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, []);

  return (
    <div ref={root} className="relative overflow-clip">
      <div ref={art} aria-hidden className="decor-suite pointer-events-none absolute left-1/2 top-0 w-[max(100vw,80svh)] -translate-x-1/2 will-change-transform" style={{ aspectRatio: "3008 / 4221" }} />
      {children}
    </div>
  );
}
