"use client";
// Pétales de cerisier portés par le vent (canvas léger). Chaque pétale tourne sur lui-même (effet 3D par écrasement).
// Coupé si « réduire les animations ».
import { useEffect, useRef } from "react";

type P = { x: number; y: number; s: number; vx: number; vy: number; rot: number; vr: number; flip: number; vf: number; ph: number; a: number };

export function Petals({ className = "", count = 26 }: { className?: string; count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    let w = 0, h = 0, raf = 0, visible = true, t = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      w = c.clientWidth; h = c.clientHeight;
      c.width = w * dpr; c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const n = Math.round(count * Math.min(1.2, Math.max(0.5, w / 1400)));
    const spawn = (anywhere: boolean): P => {
      const s = 5 + Math.random() * 9; // taille : les gros pétales semblent plus proches…
      return {
        x: anywhere ? Math.random() * w : -30 - Math.random() * w * 0.3,
        y: anywhere ? Math.random() * h : Math.random() * h * 0.7 - h * 0.1,
        s,
        vx: 0.5 + s * 0.09 + Math.random() * 0.5, // …et vont plus vite
        vy: 0.25 + Math.random() * 0.45,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.03,
        flip: Math.random() * Math.PI * 2,
        vf: 0.02 + Math.random() * 0.04,
        ph: Math.random() * 100,
        a: 0.55 + Math.random() * 0.4,
      };
    };
    const ps: P[] = Array.from({ length: n }, () => spawn(true));
    const io = new IntersectionObserver((es) => { visible = es[0]?.isIntersecting ?? true; });
    io.observe(c);

    const petal = (p: P) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.max(0.12, Math.abs(Math.cos(p.flip)))); // le pétale se retourne
      const s = p.s;
      const g = ctx.createLinearGradient(-s, 0, s, 0);
      g.addColorStop(0, `rgba(255,214,232,${p.a})`);
      g.addColorStop(0.6, `rgba(255,170,206,${p.a})`);
      g.addColorStop(1, `rgba(236,120,178,${p.a * 0.9})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      // forme de pétale de cerisier : arrondi, avec la petite encoche au bout
      ctx.moveTo(-s, 0);
      ctx.bezierCurveTo(-s * 0.6, -s * 0.75, s * 0.55, -s * 0.7, s, -s * 0.18);
      ctx.lineTo(s * 0.72, 0);
      ctx.lineTo(s, s * 0.18);
      ctx.bezierCurveTo(s * 0.55, s * 0.7, -s * 0.6, s * 0.75, -s, 0);
      ctx.fill();
      ctx.restore();
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!visible) return;
      t += 1;
      const gust = 1 + Math.max(0, Math.sin(t / 240)) * 0.9; // rafales de vent régulières
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i]!;
        p.x += p.vx * gust;
        p.y += p.vy + Math.sin((t + p.ph * 40) / 55) * 0.5;
        p.rot += p.vr * gust;
        p.flip += p.vf * gust;
        if (p.x > w + 40 || p.y > h + 40) ps[i] = spawn(false);
        else petal(p);
      }
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener("resize", resize);
    return () => { cancelAnimationFrame(raf); io.disconnect(); window.removeEventListener("resize", resize); };
  }, [count]);
  return <canvas ref={ref} aria-hidden className={className} />;
}
