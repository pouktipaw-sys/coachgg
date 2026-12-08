"use client";
// Scène d'ouverture de la page d'accueil : un champion de dos en plein écran, un mot géant glissé DERRIÈRE lui.
// Technique : le splash est dessiné deux fois dans le même SVG (même viewBox → alignement parfait à toutes les tailles).
// Couche 1 = splash complet, couche 2 = le mot, couche 3 = le splash découpé par un masque tracé autour du champion.
// Le mot bouge seul (souris, défilement) : la profondeur vient de son décalage par rapport au personnage.
// Ambiance : nuages qui dérivent DERRIÈRE le champion, brume, lune qui respire, pétales de cerisier.
// Au premier défilement, un coup de sabre lumineux tranche le mot en deux ; les moitiés glissent chacune de leur côté.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Embers } from "./Embers";
import { Petals } from "./Petals";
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
  const veilRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const fullRef = useRef<SVGGElement>(null);
  const halvesRef = useRef<SVGGElement>(null);
  const topRef = useRef<SVGGElement>(null);
  const botRef = useRef<SVGGElement>(null);
  const slashRef = useRef<SVGGElement>(null);
  const flashRef = useRef<SVGCircleElement>(null);
  const geo = useRef({ D: { x: 1, y: 0 }, N: { x: 0, y: 1 }, len: 1200 });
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
  // Ligne de coupe (repère local du mot) : légèrement montante vers la droite.
  const C = frame.portrait ? { x: 0, y: 0 } : { x: cx, y: 448 - fs * 0.44 };
  const D = { x: Math.cos(-18 * Math.PI / 180), y: Math.sin(-18 * Math.PI / 180) };
  const N = { x: -D.y, y: D.x };
  const half = (sgn: number) =>
    [[-1, 0], [1, 0], [1, sgn], [-1, sgn]].map(([a, b]) => `${C.x + D.x * 2400 * a! + N.x * 2400 * b!},${C.y + D.y * 2400 * a! + N.y * 2400 * b!}`).join(" ");
  const cutHalf = wordAttrs.textLength / 2 + 90;
  const textProps = { ...wordAttrs, textAnchor: "middle" as const, lengthAdjust: "spacingAndGlyphs" as const, className: "hero-word-text", style: { fontSize: fs } };

  geo.current = { D, N, len: cutHalf * 2 };

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    let tx = 0, ty = 0, mx = 0, my = 0, raf = 0;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      tx = e.clientX / window.innerWidth - 0.5;
      ty = e.clientY / window.innerHeight - 0.5;
    };
    const tick = () => {
      // Inertie douce : la scène « flotte » derrière le curseur.
      mx += (tx - mx) * 0.06;
      my += (ty - my) * 0.06;
      const h = root.current?.offsetHeight || window.innerHeight;
      const p = Math.min(1, Math.max(0, window.scrollY / h));
      if (sceneRef.current) {
        const s = 1.06 + p * 0.12;
        sceneRef.current.style.transform = `translate(${mx * 14}px, ${my * 8 + p * 40}px) scale(${s})`;
      }
      if (wordRef.current) {
        wordRef.current.style.transform = `translate(${mx * -34}px, ${my * -14 - p * 60}px) scale(${1 + p * 0.1})`;
      }
      // Coup de sabre : la lame trace la coupe, éclair, puis les deux moitiés se séparent le long de la coupe.
      const seg = (a: number, b: number) => Math.min(1, Math.max(0, (p - a) / (b - a)));
      const cut = seg(0.03, 0.11);
      const split = 1 - Math.pow(1 - seg(0.11, 0.45), 3);
      const flash = seg(0.09, 0.12) * (1 - seg(0.12, 0.26));
      const { D: d, N: n, len } = geo.current;
      if (slashRef.current) {
        slashRef.current.style.strokeDashoffset = String(len * (1 - cut));
        slashRef.current.style.opacity = String(cut > 0 ? 1 - seg(0.12, 0.24) : 0);
      }
      if (flashRef.current) {
        flashRef.current.style.opacity = String(flash);
        flashRef.current.setAttribute("r", String(40 + flash * 260));
      }
      const off = (sgn: number) => `translate(${sgn * d.x * split * 140 - sgn * n.x * split * 50}px, ${sgn * d.y * split * 140 - sgn * n.y * split * 50}px)`;
      // Au repos : le mot entier (aucune jointure visible). Dès que la lame passe : les deux moitiés.
      const cutStarted = cut > 0.35;
      if (fullRef.current) fullRef.current.style.display = cutStarted ? "none" : "";
      if (halvesRef.current) halvesRef.current.style.display = cutStarted ? "" : "none";
      if (topRef.current) { topRef.current.style.transform = off(1); topRef.current.style.opacity = String(1 - split * 0.85); }
      if (botRef.current) { botRef.current.style.transform = off(-1); botRef.current.style.opacity = String(1 - split * 0.85); }
      if (veilRef.current) veilRef.current.style.opacity = String(p * 0.85);
      if (copyRef.current) {
        copyRef.current.style.transform = `translateY(${p * -60}px)`;
        copyRef.current.style.opacity = String(1 - p * 1.4);
      }
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section ref={root} className="hero-stage relative h-[100svh] min-h-[560px] overflow-hidden bg-black" aria-label="CoachGG">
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
          <clipPath id="hero-cut-top"><polygon points={half(-1)} /></clipPath>
          <clipPath id="hero-cut-bot"><polygon points={half(1)} /></clipPath>
          <filter id="hero-glow" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="7" /></filter>
          <radialGradient id="hero-flash">
            <stop offset="0" stopColor="#fff" />
            <stop offset="0.25" stopColor="#ffd2dc" stopOpacity="0.85" />
            <stop offset="1" stopColor="#ff2a55" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="hero-moon">
            <stop offset="0" stopColor="#f4ecff" stopOpacity="0.55" />
            <stop offset="0.45" stopColor="#c9b4ff" stopOpacity="0.18" />
            <stop offset="1" stopColor="#922eff" stopOpacity="0" />
          </radialGradient>
          <clipPath id="hero-word-clip">
            <text {...textProps}>{word}</text>
          </clipPath>
        </defs>

        <g ref={sceneRef} className="hero-scene" style={{ transformOrigin: "640px 300px" }}>
          <image href={SPLASH} width={W} height={H} preserveAspectRatio="none" />

          {/* Ciel vivant : lune qui respire, deux couches de nuages qui dérivent (derrière le champion) */}
          <circle className="moon-breathe" cx="650" cy="70" r="210" fill="url(#hero-moon)" style={{ mixBlendMode: "screen" }} />
          <g opacity="0.36" style={{ mixBlendMode: "screen" }}>
            <g className="drift drift-far">
              <image href="/hero/clouds-far.webp" x="-200" y="-70" width="1600" height="373" preserveAspectRatio="none" />
              <image href="/hero/clouds-far.webp" x="1400" y="-70" width="1600" height="373" preserveAspectRatio="none" />
            </g>
          </g>
          <g opacity="0.2" style={{ mixBlendMode: "screen" }}>
            <g className="drift drift-near">
              <image href="/hero/clouds-near.webp" x="-100" y="100" width="1400" height="280" preserveAspectRatio="none" />
              <image href="/hero/clouds-near.webp" x="1300" y="100" width="1400" height="280" preserveAspectRatio="none" />
            </g>
          </g>

          <g ref={wordRef} style={{ transformOrigin: `${W / 2}px 300px` }}>
            {/* L'animation CSS d'entrée occupe « transform » : la rotation portrait vit sur un groupe intérieur */}
            <g className="hero-word">
              <g transform={wordRot}>
                <g ref={fullRef}>
                  <text {...textProps} fill="url(#hero-word)">{word}</text>
                  {/* Reflet qui balaie le mot une fois l'intro finie */}
                  <g clipPath="url(#hero-word-clip)">
                    <rect className="hero-shine" x="-300" y="-400" width="260" height="1600" fill="url(#hero-shine)" opacity="0.5" />
                  </g>
                </g>
                {/* Le mot tranché en deux moitiés (affichées seulement une fois la coupe commencée) */}
                <g ref={halvesRef} style={{ display: "none" }}>
                {(["top", "bot"] as const).map((k) => (
                  <g key={k} ref={k === "top" ? topRef : botRef}>
                    <g clipPath={`url(#hero-cut-${k})`}>
                      <text {...textProps} fill="url(#hero-word)">{word}</text>
                    </g>
                  </g>
                ))}
                </g>
                {/* La coupe : trait lumineux rouge, tracé au défilement */}
                <g ref={slashRef} style={{ strokeDasharray: cutHalf * 2, strokeDashoffset: cutHalf * 2, opacity: 0 }} strokeLinecap="round">
                  <line x1={C.x - D.x * cutHalf} y1={C.y - D.y * cutHalf} x2={C.x + D.x * cutHalf} y2={C.y + D.y * cutHalf} stroke="#ff2a55" strokeWidth="16" filter="url(#hero-glow)" />
                  <line x1={C.x - D.x * cutHalf} y1={C.y - D.y * cutHalf} x2={C.x + D.x * cutHalf} y2={C.y + D.y * cutHalf} stroke="#ffd6e0" strokeWidth="4" />
                </g>
                <circle ref={flashRef} cx={C.x + D.x * cutHalf * 0.2} cy={C.y + D.y * cutHalf * 0.2} r="40" fill="url(#hero-flash)" style={{ opacity: 0, mixBlendMode: "screen" }} />
              </g>
            </g>
          </g>

          {/* Le champion repasse DEVANT le mot : même groupe que le splash → découpe toujours alignée */}
          <image href={SPLASH} width={W} height={H} preserveAspectRatio="none" mask="url(#hero-front)" />

          {/* Brume qui glisse au ras du sol, devant le champion */}
          <g opacity="0.42" style={{ mixBlendMode: "screen" }}>
            <g className="drift drift-mist">
              <image href="/hero/mist.webp" x="-200" y="545" width="1600" height="213" preserveAspectRatio="none" />
              <image href="/hero/mist.webp" x="1400" y="545" width="1600" height="213" preserveAspectRatio="none" />
            </g>
          </g>
        </g>
      </svg>

      {/* Ambiance : vignettage, dégradé bas, grain d'affiche, braises */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_55%_35%,transparent_40%,rgb(0_0_0/0.75))]" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-bg via-bg/70 to-transparent" />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(100deg,rgb(146_46_255/0.28),transparent_45%,rgb(211_74_255/0.12))] mix-blend-color" />
      <Embers className="pointer-events-none absolute inset-0 h-full w-full" density={0.55} />
      <Petals className="pointer-events-none absolute inset-0 h-full w-full" />
      <div aria-hidden className="grain pointer-events-none absolute inset-0" />
      <div ref={veilRef} aria-hidden className="pointer-events-none absolute inset-0 bg-bg opacity-0" />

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
          <div className="max-w-xl">
            <p className="hero-in eyebrow text-[10px] tracking-[0.35em] text-white/70" style={{ animationDelay: "1.6s" }}>Le coach IA de League of Legends</p>
            <h1 className="hero-in mt-3 font-display text-3xl font-bold leading-[1.05] md:text-5xl" style={{ animationDelay: "1.75s" }}>
              Les stats te disent que tu as perdu.
              <span className="block text-gradient">Liamsi te montre pourquoi.</span>
            </h1>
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
