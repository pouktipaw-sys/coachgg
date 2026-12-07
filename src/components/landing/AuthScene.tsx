"use client";
// Panneau visuel des pages de connexion : même scène que l'accueil (Yone devant un mot géant), cadrée sur son conteneur.
import { useEffect, useRef, useState } from "react";
import { W, H, SPLASH, SILHOUETTE, FOCUS_X } from "./scene";
import { Embers } from "./Embers";

export function AuthScene({ word = "GG", className = "" }: { word?: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState({ x: 0, w: W });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const a = el.clientWidth / Math.max(1, el.clientHeight);
      if (a >= W / H) return setFrame({ x: 0, w: W });
      const w = H * a;
      setFrame({ x: Math.min(Math.max(FOCUS_X - w / 2, 0), W - w), w });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cx = frame.x + frame.w / 2;
  const len = Math.min(900, frame.w * 0.9);
  const fs = Math.min(420, len * 0.62);

  return (
    <div ref={box} className={`hero-stage relative overflow-hidden bg-black ${className}`} aria-hidden="true">
      <svg className="absolute inset-0 h-full w-full" viewBox={`${frame.x} 0 ${frame.w} ${H}`} preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="auth-word" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="0.55" stopColor="#efe6ff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#c48bff" stopOpacity="0.05" />
          </linearGradient>
          <filter id="auth-feather" x="-5%" y="-5%" width="110%" height="110%">
            <feGaussianBlur stdDeviation="1.4" />
          </filter>
          <mask id="auth-front" maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
            <path d={SILHOUETTE} fill="#fff" filter="url(#auth-feather)" />
          </mask>
        </defs>
        <g className="hero-scene">
          <image href={SPLASH} width={W} height={H} preserveAspectRatio="none" />
          <g className="hero-word">
            <text x={cx} y={190 + fs * 0.72} textAnchor="middle" textLength={len} lengthAdjust="spacingAndGlyphs" className="hero-word-text" style={{ fontSize: fs }} fill="url(#auth-word)">
              {word}
            </text>
          </g>
          <image href={SPLASH} width={W} height={H} preserveAspectRatio="none" mask="url(#auth-front)" />
        </g>
      </svg>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_55%_35%,transparent_40%,rgb(0_0_0/0.7))]" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(100deg,rgb(146_46_255/0.28),transparent_45%,rgb(211_74_255/0.12))] mix-blend-color" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-bg via-bg/60 to-transparent" />
      <Embers className="pointer-events-none absolute inset-0 h-full w-full" density={0.7} />
      <div className="grain pointer-events-none absolute inset-0" />
    </div>
  );
}
