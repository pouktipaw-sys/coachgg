"use client";
// Lumière qui suit la souris sur les cartes, et relief 3D léger sur les vignettes (.tilt). Un seul écouteur pour toute l'app.
import { useEffect } from "react";

export function Atmosphere() {
  useEffect(() => {
    if (!matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
    let frame = 0;
    let last: HTMLElement | null = null;
    const reset = () => {
      last?.style.removeProperty("--rx");
      last?.style.removeProperty("--ry");
      last = null;
    };
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = (e.target as Element | null)?.closest?.<HTMLElement>(".lit, .tilt") ?? null;
        if (last && last !== el) reset();
        if (!el) return;
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
        el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
        if (el.classList.contains("tilt")) {
          el.style.setProperty("--rx", `${((0.5 - y) * 10).toFixed(2)}deg`);
          el.style.setProperty("--ry", `${((x - 0.5) * 12).toFixed(2)}deg`);
          last = el;
        }
      });
    };
    addEventListener("pointermove", move, { passive: true });
    return () => { removeEventListener("pointermove", move); cancelAnimationFrame(frame); reset(); };
  }, []);
  return null;
}
