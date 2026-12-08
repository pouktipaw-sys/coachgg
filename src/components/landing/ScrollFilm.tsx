"use client";
// Film piloté par le défilement : une séquence d'images (extraite d'une vidéo) dessinée dans un canvas.
// Descendre fait avancer le film, remonter le fait reculer. Plus fluide et plus fiable qu'un <video> qu'on « seek »,
// surtout sur iOS. Les images se chargent dans l'ordre ; tant qu'une image manque, on garde la plus proche déjà chargée.
import { useEffect, useRef } from "react";
import { Petals } from "./Petals";

type Line = { text: string; from: number; to: number };

export function ScrollFilm({
  base,
  count,
  poster,
  lines = [],
  heightVh = 320,
  label,
}: {
  base: string; // ex. "/hero/draw/f" → /hero/draw/f001.webp …
  count: number;
  poster: string;
  lines?: Line[];
  heightVh?: number;
  label: string;
}) {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const lineEls = useRef<(HTMLParagraphElement | null)[]>([]);
  const flash = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const c = canvas.current;
    const el = section.current;
    if (!c || !el) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    const frames: (HTMLImageElement | null)[] = Array(count).fill(null);
    let cancelled = false;
    // Chargement : d'abord une image sur 8 (le film est vite « jouable »), puis les autres.
    const order = [...Array(count).keys()].sort((a, b) => (a % 8 === 0 ? 0 : 1) - (b % 8 === 0 ? 0 : 1) || a - b);
    let next = 0;
    const loadOne = () => {
      if (cancelled || next >= order.length) return;
      const i = order[next++]!;
      const img = new Image();
      img.decoding = "async";
      img.src = `${base}${String(i + 1).padStart(3, "0")}.webp`;
      img.onload = () => { frames[i] = img; drawn = -1; loadOne(); };
      img.onerror = () => loadOne();
    };
    for (let k = 0; k < 4; k++) loadOne(); // 4 téléchargements en parallèle

    let w = 0, h = 0, drawn = -1, shown = -1, raf = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      w = c.clientWidth; h = c.clientHeight;
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      drawn = -1;
    };
    resize();

    const nearest = (i: number) => {
      for (let d = 0; d < count; d++) {
        const a = frames[i - d], b = frames[i + d];
        if (a) return a;
        if (b) return b;
      }
      return null;
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      const target = Math.min(1, Math.max(0, -r.top / Math.max(1, el.offsetHeight - window.innerHeight)));
      shown = shown < 0 ? target : shown + (target - shown) * 0.18; // lissage : fluide même à la molette
      const p = shown;
      const idx = Math.min(count - 1, Math.round(p * (count - 1)));
      if (idx !== drawn) {
        const img = nearest(idx);
        if (img) {
          // Recadrage « cover », centré un peu au-dessus du milieu (le personnage est au centre)
          const s = Math.max((w * dpr) / img.naturalWidth, (h * dpr) / img.naturalHeight);
          const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
          ctx.drawImage(img, (w * dpr - dw) / 2, (h * dpr - dh) * 0.45, dw, dh);
          if (frames[idx]) drawn = idx;
        }
      }
      lineEls.current.forEach((l, i) => {
        const ln = lines[i];
        if (!l || !ln) return;
        const on = p >= ln.from && p < ln.to;
        l.style.opacity = on ? "1" : "0";
        l.style.transform = on ? "none" : `translateY(${p < ln.from ? 24 : -24}px)`;
      });
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener("resize", resize);
    return () => { cancelled = true; cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, [base, count, lines]);

  return (
    <section ref={section} className="relative" style={{ height: `${heightVh}vh` }} aria-label={label}>
      <div className="sticky top-0 h-[100svh] overflow-hidden bg-black">
        {/* Affiche (1re image) le temps que le canvas prenne le relais */}
        <div aria-hidden className="absolute inset-0 bg-cover bg-[center_45%]" style={{ backgroundImage: `url(${poster})` }} />
        <canvas ref={canvas} aria-hidden className="absolute inset-0 h-full w-full" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_40%,transparent_45%,rgb(0_0_0/0.65))]" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-bg to-transparent" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-bg to-transparent" />
        <Petals className="pointer-events-none absolute inset-0 h-full w-full" count={14} />
        <div aria-hidden className="grain pointer-events-none absolute inset-0" />
        <div ref={flash} aria-hidden className="pointer-events-none absolute inset-0 bg-white opacity-0" />

        {lines.length > 0 && (
          <div className="absolute inset-x-0 bottom-0 z-10 px-5 pb-12 md:px-10 md:pb-16">
            <div className="relative h-28 md:h-36">
              {lines.map((l, i) => (
                <p key={l.text} ref={(e) => { lineEls.current[i] = e; }}
                  className="absolute inset-x-0 bottom-0 font-poster text-5xl uppercase leading-[0.95] transition-all duration-500 md:text-8xl"
                  style={{ opacity: 0 }}>
                  {l.text}
                </p>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
