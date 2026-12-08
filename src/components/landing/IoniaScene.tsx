"use client";
// Ouverture + page 2 dans UN SEUL décor : une grande peinture verticale (ciel, lune, montagnes, temple, lac)
// qui défile plus lentement que la page. Il n'y a pas de transition entre les deux « pages » : c'est le même
// tableau qu'on descend. Le bas de l'image est déjà fondu dans la couleur du fond, la suite du site en sort.
// Profondeur : le mot CARRY avance plus vite que le décor et passe DERRIÈRE la lune (la lune est redessinée
// par-dessus, découpée en disque), et derrière Yone, posé devant tout le décor. Uniquement transform et opacity
// pendant le défilement.
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Embers } from "./Embers";
import { Reveal } from "./Reveal";
import { LogoMark } from "@/components/Logo";
import { Icon } from "@/components/icons";

// Vitesse du décor (0 = colle à la page, 1 = immobile) et du mot, plus proche de nous donc plus rapide.
const K_ART = 0.4;
const K_WORD = 0.12;
// Lune dans l'image, en fraction de la largeur de l'image.
const MOON = { left: 0.58045, top: 0.09774, size: 0.26463, center: 0.2301, cx: 0.7105 };
// Yone (splash officiel détouré) : le plus proche de nous, il quitte l'écran le premier. Sa tête se place devant la lune.
const K_YONE = 0.06;
const YONE = { ratio: 2007 / 2000, headX: 0.352 };

// Géométrie en CSS (pas de saut au premier affichage) : --ah hauteur de l'image, --aw sa largeur,
// --al son décalage horizontal (cadré sur la lune et le temple sur mobile). La section est juste assez haute
// pour que l'image, qui descend moins vite que la page, couvre toute la section jusqu'au bout.
const geometry = {
  "--ah": "max(178.723vw, 210svh)",
  "--aw": "calc(var(--ah) / 1.78723)",
  "--al": "clamp(calc(100vw - var(--aw)), calc(50vw - var(--aw) * 0.64), 0px)",
  height: `calc((var(--ah) - ${K_ART * 100}svh) / ${1 - K_ART})`,
} as React.CSSProperties;

/** Position (dans la section) où un point de l'image, à la fraction y de sa hauteur, passe au milieu de l'écran. */
const at = (y: number, min: number) => `max(calc((var(--ah) * ${y} - 50svh) / ${1 - K_ART} + 50svh), ${min}svh)`;

export function IoniaScene({ word = "CARRY", startHref, loggedIn }: { word?: string; startHref: string; loggedIn: boolean }) {
  const root = useRef<HTMLElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const moon = useRef<HTMLDivElement>(null);
  const wordRef = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const yone = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0, tx = 0, ty = 0, mx = 0, my = 0, lastS = -1, lastMx = 9, lastMy = 9;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      tx = e.clientX / window.innerWidth - 0.5;
      ty = e.clientY / window.innerHeight - 0.5;
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      if (r.bottom < -50 && lastS >= 0) return; // section passée : rien à faire
      mx += (tx - mx) * 0.06;
      my += (ty - my) * 0.06;
      const s = Math.min(Math.max(-r.top, 0), Math.max(0, r.height - vh));
      const mouseMoved = Math.abs(mx - lastMx) > 0.0005 || Math.abs(my - lastMy) > 0.0005;
      if (s === lastS && !mouseMoved) return;
      if (s !== lastS) {
        const t = `translate3d(0, ${(s * K_ART).toFixed(1)}px, 0)`;
        art.current!.style.transform = t;
        moon.current!.style.transform = t;
        copy.current!.style.opacity = String(Math.max(0, 1 - (s / vh) * 3.6));
        copy.current!.style.transform = `translate3d(0, ${(s * -0.2).toFixed(1)}px, 0)`;
      }
      lastS = s; lastMx = mx; lastMy = my;
      wordRef.current!.style.transform = `translate3d(${(mx * -26).toFixed(1)}px, ${(s * K_WORD + my * -12).toFixed(1)}px, 0)`;
      yone.current!.style.transform = `translate3d(${(mx * 12).toFixed(1)}px, ${(s * K_YONE + my * 6).toFixed(1)}px, 0)`;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => { window.removeEventListener("pointermove", onMove); cancelAnimationFrame(raf); };
  }, []);

  return (
    <section ref={root} style={geometry} className="hero-stage relative overflow-clip bg-bg" aria-label="CoachGG">
      {/* 1. Le tableau */}
      <div ref={art} aria-hidden className="ionia-art absolute top-0 will-change-transform"
        style={{ left: "var(--al)", width: "var(--aw)", height: "var(--ah)" }} />

      {/* 2. Le mot, derrière la lune et derrière Yone. Ordi : à l'horizontale, à gauche ; téléphone : à la verticale, le long du bord. */}
      <div ref={wordRef} aria-hidden className="pointer-events-none absolute inset-x-0 top-0 will-change-transform">
        <svg width="0" height="0" className="absolute">
          <defs>
            <linearGradient id="ionia-word" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="0.55" stopColor="#efe6ff" stopOpacity="0.7" />
              <stop offset="1" stopColor="#c48bff" stopOpacity="0.12" />
            </linearGradient>
            <linearGradient id="ionia-word-v" x1="1" y1="0" x2="0" y2="0">
              <stop offset="0" stopColor="#c48bff" stopOpacity="0.12" />
              <stop offset="0.45" stopColor="#efe6ff" stopOpacity="0.7" />
              <stop offset="1" stopColor="#ffffff" stopOpacity="0.95" />
            </linearGradient>
            <linearGradient id="ionia-shine" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="0.5" stopColor="#fff" stopOpacity="0.85" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
          </defs>
        </svg>
        <svg viewBox="0 0 1000 250" className="absolute left-[3vw] hidden w-[60vw] max-w-[1100px] -translate-y-[58%] md:block" style={{ top: `calc(var(--aw) * ${MOON.center + 0.13})` }}>
          <defs>
            <clipPath id="ionia-word-clip">
              <text x="500" y="232" textAnchor="middle" textLength="960" lengthAdjust="spacingAndGlyphs" className="hero-word-text" style={{ fontSize: 300 }}>{word}</text>
            </clipPath>
          </defs>
          <g className="hero-word">
            <text x="500" y="232" textAnchor="middle" textLength="960" lengthAdjust="spacingAndGlyphs" className="hero-word-text" style={{ fontSize: 300 }} fill="url(#ionia-word)">{word}</text>
            <g clipPath="url(#ionia-word-clip)">
              <rect className="hero-shine" x="-300" y="-100" width="220" height="500" fill="url(#ionia-shine)" opacity="0.5" />
            </g>
          </g>
        </svg>
        <svg viewBox="0 0 250 1000" className="absolute left-[1vw] top-[11svh] h-[44svh] md:hidden">
          <g className="hero-word">
            <text x="-500" y="232" transform="rotate(-90)" textAnchor="middle" textLength="960" lengthAdjust="spacingAndGlyphs" className="hero-word-text" style={{ fontSize: 300 }} fill="url(#ionia-word-v)">{word}</text>
          </g>
        </svg>
      </div>

      {/* 3. La lune repasse devant le mot (même déplacement que le tableau → toujours alignée) */}
      <div ref={moon} aria-hidden className="pointer-events-none absolute top-0 will-change-transform"
        style={{ left: "var(--al)", width: "var(--aw)", height: `calc(var(--aw) * ${MOON.top + MOON.size})` }}>
        <div className="absolute bg-[url('/hero/ionia-moon.webp')] bg-[length:100%_100%]"
          style={{ left: `${MOON.left * 100}%`, top: `calc(var(--aw) * ${MOON.top})`, width: `${MOON.size * 100}%`, aspectRatio: "1" }} />
      </div>

      {/* 4. Yone, devant tout le décor : sa tête passe devant la lune */}
      <div ref={yone} aria-hidden className="pointer-events-none absolute will-change-transform [--fh:80svh] md:[--fh:106svh]"
        style={{
          height: "var(--fh)", width: `calc(var(--fh) * ${YONE.ratio})`,
          left: `calc(var(--al) + var(--aw) * ${MOON.cx} - var(--fh) * ${YONE.ratio * YONE.headX})`,
          top: `calc(var(--aw) * ${MOON.top} - var(--fh) * 0.005)`,
        }}>
        <div className="hero-in h-full w-full bg-[url('/hero/yone-ionia.webp')] bg-[length:100%_100%]" style={{ animationDelay: "0.2s", animationDuration: "1.4s" }} />
      </div>

      {/* Ouverture : lisibilité du haut et du texte, braises */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-bg/70 to-transparent" />
      <Embers className="pointer-events-none absolute inset-x-0 top-0 h-[100svh] w-full" density={0.7} />

      <header className="hero-in absolute inset-x-0 top-0 z-10 flex items-center justify-between px-5 py-5 md:px-10" style={{ animationDelay: "1.2s" }}>
        <Link href="/" className="flex items-center gap-2.5" aria-label="CoachGG — accueil">
          <LogoMark uid="ionia" />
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

      <div className="absolute inset-x-0 top-0 h-[100svh]">
        <div ref={copy} className="absolute inset-x-0 bottom-0 z-10 px-5 pb-10 will-change-transform md:px-10 md:pb-14">
          {/* Ombre douce sous le texte : une ellipse entière (aucun bord), qui part avec le texte */}
          <div aria-hidden className="pointer-events-none absolute -bottom-24 -top-48 inset-x-0 bg-[radial-gradient(70%_50%_at_25%_62%,rgb(8_8_18/0.8),transparent)]" />
          <div className="relative flex flex-wrap items-end justify-between gap-8">
            <div className="max-w-xl [text-shadow:0_2px_20px_rgb(8_8_18/0.8)]">
              <p className="hero-in eyebrow text-[10px] tracking-[0.35em] text-white/75" style={{ animationDelay: "1.3s" }}>Le coach IA de League of Legends</p>
              <h1 className="hero-in mt-3 font-display text-3xl font-bold leading-[1.05] md:text-5xl" style={{ animationDelay: "1.45s" }}>
                Les stats te disent que tu as perdu.
                <span className="block text-gradient">Liamsi te montre pourquoi.</span>
              </h1>
            </div>
            <div className="hero-in flex flex-col items-start gap-3 md:items-end" style={{ animationDelay: "1.65s" }}>
              <Link className="btn-cta group" href={startHref}>
                <span className="grid h-9 w-9 place-items-center rounded-full bg-black/80 text-white transition group-hover:scale-110"><Icon name="play" size={14} /></span>
                {loggedIn ? "Ouvrir CoachGG" : "Analyser ma première partie"}
              </Link>
              <p className="text-xs text-white/60">Gratuit · API officielles Riot · ton compte ne risque rien</p>
            </div>
          </div>
        </div>
        <a href="#liamsi" aria-label="Défiler" className="hero-in absolute bottom-4 left-1/2 z-10 hidden -translate-x-1/2 md:block" style={{ animationDelay: "2s" }}>
          <span className="scroll-cue block h-8 w-px bg-gradient-to-b from-white/0 via-white/80 to-white/0" />
        </a>
      </div>

      {/* Page 2 : au niveau du temple et des cascades */}
      <div id="liamsi" className="absolute inset-x-0 -translate-y-1/2" style={{ top: at(0.34, 150) }}>
        <div aria-hidden className="pointer-events-none absolute -inset-y-40 inset-x-0 bg-[radial-gradient(50%_50%_at_22%_50%,rgb(8_8_18/0.7),transparent)] max-md:bg-[radial-gradient(90%_50%_at_30%_50%,rgb(8_8_18/0.7),transparent)]" />
        <Reveal className="relative mx-auto w-full max-w-6xl px-5 md:px-10">
          <div className="max-w-md [text-shadow:0_2px_24px_rgb(8_8_18/0.95)]">
            <p className="eyebrow text-white/70">Liamsi · analyse vidéo</p>
            <h2 className="mt-4 font-poster text-6xl uppercase leading-[0.92] md:text-8xl">
              Chaque mort
              <span className="block text-gradient">a une raison.</span>
            </h2>
            <p className="mt-6 text-lg text-white/80">
              Liamsi regarde ta partie à ta place, retrouve le moment où tout a basculé et te montre, à l&apos;image près, ce qu&apos;il fallait faire.
            </p>
          </div>
        </Reveal>
      </div>

      {/* Au bord du lac */}
      <div className="absolute inset-x-0 -translate-y-1/2" style={{ top: at(0.78, 228) }}>
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-5 [text-shadow:0_2px_20px_rgb(8_8_18/0.95)] max-md:gap-5 md:grid-cols-3 md:gap-12 md:px-10">
          {[
            ["01", "Tes morts expliquées", "Chaque erreur retrouvée sur la vidéo et reliée à tes stats Riot."],
            ["02", "La bonne décision dessinée", "Le chemin, la position, le timing : tracés sur l'image."],
            ["03", "Des exercices sur mesure", "Tirés de tes vraies parties, pas d'un guide générique."],
          ].map(([n, t, d], i) => (
            <Reveal key={n} delay={i * 120}>
              <p className="font-poster text-4xl leading-none md:text-5xl text-transparent [-webkit-text-stroke:1.5px_rgb(196_139_255/0.85)]">{n}</p>
              <h3 className="mt-2 font-display text-xl font-bold md:mt-3 md:text-2xl">{t}</h3>
              <p className="mt-2 text-white/70 max-md:hidden">{d}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
