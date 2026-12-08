"use client";
// Braises qui montent lentement devant la scène (canvas léger, ~60 particules). Coupé si « réduire les animations ».
import { useEffect, useRef } from "react";

type P = { x: number; y: number; r: number; vy: number; vx: number; life: number; max: number; hue: number };

export function Embers({ className = "", density = 1 }: { className?: string; density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    let w = 0, h = 0, raf = 0, visible = true;
    const dpr = 1; // les braises sont floues de toute façon : inutile de les calculer en haute définition
    const resize = () => {
      w = c.clientWidth; h = c.clientHeight;
      c.width = w * dpr; c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const spawn = (anywhere: boolean): P => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : h + 10,
      r: 0.6 + Math.random() * 2.2,
      vy: 0.25 + Math.random() * 0.9,
      vx: -0.2 + Math.random() * 0.5,
      life: 0,
      max: 260 + Math.random() * 420,
      hue: Math.random() < 0.7 ? 14 + Math.random() * 22 : 285 + Math.random() * 25, // braises rouge-orangé, quelques éclats violets
    });
    // Une image de braise par teinte, dessinée une seule fois (au lieu d'un dégradé recalculé à chaque image)
    const sprites = new Map<number, HTMLCanvasElement>();
    const sprite = (hue: number) => {
      const k = Math.round(hue / 6) * 6;
      let sp = sprites.get(k);
      if (!sp) {
        sp = document.createElement("canvas");
        sp.width = sp.height = 32;
        const g2 = sp.getContext("2d")!;
        const g = g2.createRadialGradient(16, 16, 0, 16, 16, 16);
        g.addColorStop(0, `hsla(${k},100%,70%,1)`);
        g.addColorStop(1, `hsla(${k},100%,50%,0)`);
        g2.fillStyle = g;
        g2.fillRect(0, 0, 32, 32);
        sprites.set(k, sp);
      }
      return sp;
    };
    resize();
    const mobile = window.innerWidth < 768;
    const count = Math.round(Math.min(mobile ? 28 : 60, Math.max(16, (w * h) / 26000)) * density);
    const ps: P[] = Array.from({ length: count }, () => spawn(true));
    const io = new IntersectionObserver((es) => { visible = es[0]?.isIntersecting ?? true; });
    io.observe(c);
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!visible) return;
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i]!;
        p.life++;
        p.y -= p.vy;
        p.x += p.vx + Math.sin((p.life + i * 40) / 60) * 0.35;
        const t = p.life / p.max;
        if (t >= 1 || p.y < -10) { ps[i] = spawn(false); continue; }
        ctx.globalAlpha = Math.sin(Math.PI * t) * 0.9;
        const d = p.r * 8;
        ctx.drawImage(sprite(p.hue), p.x - d / 2, p.y - d / 2, d, d);
      }
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener("resize", resize);
    return () => { cancelAnimationFrame(raf); io.disconnect(); window.removeEventListener("resize", resize); };
  }, [density]);
  return <canvas ref={ref} aria-hidden className={className} />;
}
