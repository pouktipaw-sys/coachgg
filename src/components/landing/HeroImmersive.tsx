"use client";
// Scène d'ouverture de la page d'accueil : un champion de dos en plein écran, un mot géant glissé DERRIÈRE lui.
// Technique : le splash est dessiné deux fois dans le même SVG (même viewBox → alignement parfait à toutes les tailles).
// Couche 1 = splash complet, couche 2 = le mot, couche 3 = le splash découpé par un masque tracé autour du champion.
// Le mot bouge seul (souris, défilement) : la profondeur vient de son décalage par rapport au personnage.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Embers } from "./Embers";
import { LogoMark } from "@/components/Logo";
import { Icon } from "@/components/icons";

import { W, H, SPLASH, SILHOUETTE, FOCUS_X } from "./scene";

/** Cadrage selon la forme de l'écran : paysage = mot horizontal, portrait = mot vertical derrière le champion. */
function useFrame() {
  const [f, setF] = useState({ x: 0, w: W, portrait: false });
  useEffect(() => {
    const fit = () => {
      const a = window.innerWidth / Math.max(1, window.innerHeight);
      if (a >= W / H) return setF({ x: 0, w: W, portrait: false });
      const w = H * a;
      const x = Math.min(Math.max(FOCUS_X - w / 2, 0), W - w);
      setF({ x, w, portrait: a < 0.9 });
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return f;
}

export function HeroImmersive({ word = "CARRY", startHref, loggedIn }: { word?: string; startHref: string; loggedIn: boolean }) {
  const root = useRef<HTMLElement>(null);
  const wordRef = useRef<SVGGElement>(null);
  const sceneRef = useRef<SVGGElement>(null);
  const sceneWrap = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const frame = useFrame();
  const cx = frame.x + frame.w / 2;
  // Le mot : largeur imposée (textLength) → même rendu quelle que soit la police réellement chargée.
  const fs = frame.portrait ? Math.min(260, frame.w * 0.56) : 300;
  // Portrait : le mot se lit de bas en haut sur le bord gauche ; le bras et l'épée passent devant.
  const px = frame.x + fs * 0.5 + 6;
  const wordAttrs = frame.portrait
    ? { x: 0, y: fs * 0.42, textLength: 600 }
    : { x: cx, y: 448, textLength: Math.min(980, frame.w * 0.86) };
  const wordRot = frame.portrait ? `translate(${px} 360) rotate(-90)` : undefined;
  const textProps = { ...wordAttrs, textAnchor: "middle" as const, lengthAdjust: "spacingAndGlyphs" as const, className: "hero-word-text", style: { fontSize: fs } };

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    let tx = 0, ty = 0, mx = 0, my = 0, raf = 0;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      tx = e.clientX / window.innerWidth - 0.5;
      ty = e.clientY / window.innerHeight - 0.5;
    };
    let lastY = -1, lastMx = 9, lastMy = 9;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      // Inertie douce : la scène « flotte » derrière le curseur.
      mx += (tx - mx) * 0.06;
      my += (ty - my) * 0.06;
      const h = root.current?.offsetHeight || window.innerHeight;
      const y = Math.min(h, Math.max(0, window.scrollY));
      // Hors écran, ou rien n'a bougé : on ne touche à rien (pas de travail inutile à chaque image)
      if (window.scrollY > h + 20 && lastY >= h) return;
      const mouseMoved = Math.abs(mx - lastMx) > 0.0005 || Math.abs(my - lastMy) > 0.0005;
      if (y === lastY && !mouseMoved) return;
      if (mouseMoved && y < h) {
        lastMx = mx; lastMy = my;
        // Souris : seulement en haut de page (redessine le SVG, donc pas pendant le défilement)
        if (sceneRef.current) sceneRef.current.style.transform = `translate(${mx * 14}px, ${my * 8}px) scale(1.06)`;
        if (wordRef.current) wordRef.current.style.transform = `translate(${mx * -34}px, ${my * -14}px)`;
      }
      if (y !== lastY) {
        lastY = y;
        const p = y / h;
        // Parallaxe : seul le calque entier se déplace (calculé par la carte graphique, sans redessiner l'image).
        // Le décor descend moins vite que la page ; le bas se fond dans le fond de la page suivante.
        if (sceneWrap.current) sceneWrap.current.style.transform = `translate3d(0, ${y * 0.45}px, 0)`;
        if (copyRef.current) {
          copyRef.current.style.transform = `translate3d(0, ${y * -0.25}px, 0)`;
          copyRef.current.style.opacity = String(Math.max(0, 1 - p * 2.8));
        }
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section ref={root} className="hero-stage relative h-[100svh] min-h-[560px] overflow-hidden bg-bg" aria-label="CoachGG">
      {/* Décor (image, mot, ambiance) : descend moins vite que la page */}
      <div ref={sceneWrap} className="absolute inset-0 will-change-transform">
      <svg className="absolute inset-0 h-full w-full" viewBox={`${frame.x} 0 ${frame.w} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="hero-word" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.92" />
            <stop offset="0.5" stopColor="#efe6ff" stopOpacity="0.62" />
            <stop offset="1" stopColor="#c48bff" stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id="hero-shine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.85" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <filter id="hero-feather" x="-5%" y="-5%" width="110%" height="110%">
            <feGaussianBlur stdDeviation="1.4" />
          </filter>
          <mask id="hero-front" maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
            <path d={SILHOUETTE} fill="#fff" filter="url(#hero-feather)" />
          </mask>
          <clipPath id="hero-word-clip">
            <text {...textProps}>{word}</text>
          </clipPath>
        </defs>

        <g ref={sceneRef} className="hero-scene" style={{ transformOrigin: "640px 300px" }}>
          <image href={SPLASH} width={W} height={H} preserveAspectRatio="none" />

          <g ref={wordRef} style={{ transformOrigin: `${W / 2}px 300px` }}>
            {/* L'animation CSS d'entrée occupe « transform » : la rotation portrait vit sur un groupe intérieur */}
            <g className="hero-word">
              <g transform={wordRot}>
                <text {...textProps} fill="url(#hero-word)">{word}</text>
                {/* Reflet qui balaie le mot une fois l'intro finie */}
                <g clipPath="url(#hero-word-clip)">
                  <rect className="hero-shine" x="-300" y="-400" width="260" height="1600" fill="url(#hero-shine)" opacity="0.5" />
                </g>
              </g>
            </g>
          </g>

          {/* Le champion repasse DEVANT le mot : même groupe que le splash → découpe toujours alignée */}
          <image href={SPLASH} width={W} height={H} preserveAspectRatio="none" mask="url(#hero-front)" />
        </g>
      </svg>

      {/* Ambiance : vignettage, dégradé bas, grain d'affiche, braises */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_55%_35%,transparent_40%,rgb(0_0_0/0.75))]" />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(100deg,rgb(146_46_255/0.16),transparent_45%,rgb(211_74_255/0.08))]" />
      </div>
      {/* Le bas du décor se fond dans la couleur exacte du fond : la page suivante en sort sans bord visible */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-[linear-gradient(0deg,var(--color-bg)_0%,var(--color-bg)_12%,rgb(8_8_18/0.75)_45%,transparent)]" />
      <Embers className="pointer-events-none absolute inset-0 h-full w-full" />
      <div aria-hidden className="grain pointer-events-none absolute inset-0" />

      {/* Barre du haut, minimale */}
      <header className="hero-in absolute inset-x-0 top-0 z-10 flex items-center justify-between px-5 py-5 md:px-10" style={{ animationDelay: "1.5s" }}>
        <Link href="/" className="flex items-center gap-2.5" aria-label="CoachGG — accueil">
          <LogoMark uid="hero" />
          <span className="font-display text-lg font-bold tracking-wide">CoachGG</span>
        </Link>
        <nav className="flex items-center gap-2">
          {loggedIn ? (
            <Link className="btn-glass" href="/app">Ouvrir CoachGG</Link>
          ) : (
            <>
              <Link className="hidden px-3 text-sm font-semibold text-text/80 transition hover:text-white sm:inline" href="/login">Connexion</Link>
              <Link className="btn-glass" href="/register">Créer un compte</Link>
            </>
          )}
        </nav>
      </header>

      {/* Texte d'affiche */}
      <div ref={copyRef} className="absolute inset-x-0 bottom-0 z-10 px-5 pb-10 md:px-10 md:pb-14">
        <div className="flex flex-wrap items-end justify-between gap-8">
          <div className="max-w-4xl">
            <p className="hero-in eyebrow text-xs tracking-[0.35em] text-white md:text-sm" style={{ animationDelay: "1.6s" }}>Le coach IA de League of Legends</p>
            <h1 className="hero-in mt-3 font-poster text-[15vw] uppercase leading-[0.92] text-white [text-shadow:0_2px_4px_rgb(0_0_0/0.5),0_6px_40px_rgb(0_0_0/0.7)] sm:text-7xl md:text-8xl lg:text-9xl" style={{ animationDelay: "1.75s" }}>
              Arrête de perdre
              <span className="block">sans comprendre.</span>
            </h1>
            <p className="hero-in mt-4 max-w-lg text-base text-white md:text-lg" style={{ animationDelay: "1.85s" }}>
              Liamsi revoit tes games et te montre l&apos;erreur qui t&apos;a coûté la partie.
            </p>
          </div>
          <div className="hero-in flex flex-col items-start gap-3 md:items-end" style={{ animationDelay: "1.95s" }}>
            <Link className="btn-cta group" href={startHref}>
              <span className="grid h-9 w-9 place-items-center rounded-full bg-black/80 text-white transition group-hover:scale-110"><Icon name="play" size={14} /></span>
              {loggedIn ? "Ouvrir CoachGG" : "Analyser ma première partie"}
            </Link>
            <p className="text-xs text-white/55">Gratuit · API officielles Riot · ton compte ne risque rien</p>
          </div>
        </div>
      </div>

      {/* Détails d'affiche sur les côtés */}
      <p aria-hidden className="hero-in absolute right-5 top-1/2 hidden origin-right -translate-y-1/2 rotate-90 text-[10px] font-semibold uppercase tracking-[0.5em] text-white/40 md:block" style={{ animationDelay: "2.1s" }}>
        Saison 2026 · Analyse vidéo · Coaching
      </p>
      <a href="#le-moment" aria-label="Défiler" className="hero-in absolute bottom-4 left-1/2 z-10 hidden -translate-x-1/2 flex-col items-center gap-1 text-[10px] uppercase tracking-[0.3em] text-white/50 md:flex" style={{ animationDelay: "2.3s" }}>
        <span className="scroll-cue block h-8 w-px bg-gradient-to-b from-white/0 via-white/80 to-white/0" />
      </a>
    </section>
  );
}
