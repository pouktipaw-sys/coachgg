"use client";
// « Liamsi dégaine » : scène collée pilotée par le défilement. Personnage ORIGINAL (le coach IA de CoachGG),
// vu de dos en contre-jour devant la lune. Descendre = il dégaine son sabre ; remonter = il le range.
// Tout est dessiné en SVG et recalculé à chaque image (bras en cinématique inverse, lame, traînée lumineuse).
import { useEffect, useRef } from "react";
import { Embers } from "./Embers";

type V = { x: number; y: number };
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpV = (a: V, b: V, t: number): V => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
const RAD = Math.PI / 180;

const SHOULDER: V = { x: 742, y: 384 };
const L1 = 132; // bras
const L2 = 126; // avant-bras
const SHEATH_X = 600; // bouche du fourreau (devant le personnage) : la lame est cachée tant qu'elle n'en est pas sortie
const BLADE = 300;

/** Pose de la main et angle de la lame (degrés, 0 = vers la droite, 90 = vers le bas) selon l'avancée p. */
function pose(p: number) {
  const draw = ease(seg(p, 0.08, 0.42)); // la lame sort du fourreau (main qui file vers la droite)
  const swing = ease(seg(p, 0.42, 0.68)); // la lame passe par-dessus et vient se placer sur le côté
  const settle = ease(seg(p, 0.68, 0.9));
  let hand = lerpV({ x: 662, y: 532 }, { x: 932, y: 478 }, draw);
  hand = { x: hand.x, y: hand.y - Math.sin(draw * Math.PI) * 26 };
  if (swing > 0) hand = lerpV(hand, { x: 915, y: 470 }, swing);
  hand = { x: hand.x, y: hand.y - Math.sin(swing * Math.PI) * 60 };
  if (settle > 0) hand = lerpV(hand, { x: 896, y: 508 }, settle);
  const angle = lerp(lerp(184, 190, draw), 395, swing) + settle * 6;
  return { hand, angle, draw, swing, settle };
}

/** Coude par cinématique inverse à deux segments (coude vers le bas). */
function elbow(s: V, h: V): V {
  const dx = h.x - s.x, dy = h.y - s.y;
  const d = Math.min(Math.hypot(dx, dy), L1 + L2 - 0.5);
  const base = Math.atan2(dy, dx);
  const a = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const e1 = { x: s.x + L1 * Math.cos(base + a), y: s.y + L1 * Math.sin(base + a) };
  const e2 = { x: s.x + L1 * Math.cos(base - a), y: s.y + L1 * Math.sin(base - a) };
  return e1.y > e2.y ? e1 : e2;
}

const f = (n: number) => n.toFixed(1);

function bladePath(h: V, deg: number, len = BLADE) {
  const v = { x: Math.cos(deg * RAD), y: Math.sin(deg * RAD) };
  const n = { x: -v.y, y: v.x };
  const g = { x: h.x + v.x * 12, y: h.y + v.y * 12 };
  const t = { x: h.x + v.x * (12 + len), y: h.y + v.y * (12 + len) };
  const k = 16 * (len / BLADE);
  const c = { x: (g.x + t.x) / 2 - n.x * k, y: (g.y + t.y) / 2 - n.y * k }; // légère courbure de sabre
  return { d: `M${f(g.x)} ${f(g.y)} Q${f(c.x)} ${f(c.y)} ${f(t.x)} ${f(t.y)}`, tip: t, guard: g, v, n };
}

// Silhouette fixe (de dos) : capuche, épaules, cape qui s'évase. Coordonnées dans un cadre 1200 × 800.
// Silhouette fixe (de dos) : capuche pointue, épaules larges à épaulières, cape qui s'évase. Cadre 1200 × 800.
const BODY =
  "M600 186 C630 188 652 210 657 246 C661 272 657 292 650 304 C674 316 702 322 732 334 C758 344 771 362 772 390 " +
  "C772 408 762 420 748 426 L733 472 C722 512 712 540 712 562 C724 642 758 732 802 812 L398 812 C442 732 476 642 488 562 " +
  "C488 540 478 512 467 472 L452 426 C438 420 428 408 428 390 C429 362 442 344 468 334 C498 322 526 316 550 304 " +
  "C543 292 539 272 543 246 C548 210 570 188 600 186 Z";
const LEFT_ARM = "M446 404 C428 462 420 522 424 584 L462 588 C464 522 470 468 478 420 Z";
const FOLDS =
  "M600 192 C597 232 599 272 600 306 M600 562 L600 812 M560 340 C548 470 528 640 494 812 M640 340 C652 470 672 640 706 812 " +
  "M452 392 C500 378 548 372 600 372 C652 372 700 378 748 392";

export function LiamsiDraw() {
  const section = useRef<HTMLElement>(null);
  const arm = useRef<SVGPathElement>(null);
  const armRim = useRef<SVGPathElement>(null);
  const handEl = useRef<SVGCircleElement>(null);
  const blade = useRef<SVGGElement>(null);
  const bladeGlow = useRef<SVGPathElement>(null);
  const bladeCore = useRef<SVGPathElement>(null);
  const bladeEdge = useRef<SVGPathElement>(null);
  const hilt = useRef<SVGPathElement>(null);
  const guard = useRef<SVGPathElement>(null);
  const trail = useRef<SVGPathElement>(null);
  const flash = useRef<SVGCircleElement>(null);
  const word = useRef<SVGTextElement>(null);
  const cape = useRef<SVGPathElement>(null);
  const sash = useRef<SVGPathElement>(null);
  const lines = useRef<(HTMLParagraphElement | null)[]>([]);
  const screenFlash = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    let raf = 0, shown = -1, t0 = performance.now();
    const portrait = () => window.innerWidth / Math.max(1, window.innerHeight) < 0.9;
    // Portrait : toute la scène tient en largeur (personnage + sabre), le ciel remplit le reste.
    const frame = () => {
      const svg = svgRef.current;
      if (!svg) return;
      svg.setAttribute("viewBox", portrait() ? "400 170 790 650" : "0 0 1200 800");
      svg.setAttribute("preserveAspectRatio", portrait() ? "xMidYMax meet" : "xMidYMax slice");
    };
    frame();
    window.addEventListener("resize", frame);

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const el = section.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      const target = clamp(-r.top / Math.max(1, el.offsetHeight - window.innerHeight));
      shown = shown < 0 ? target : shown + (target - shown) * 0.14; // lissage : le geste reste fluide même à la molette
      const p = shown;
      const time = (now - t0) / 1000;
      const { hand, angle, swing, settle } = pose(p);

      // Bras (derrière le corps : seule la partie qui dépasse est visible)
      const e = elbow(SHOULDER, hand);
      const d = `M${f(SHOULDER.x)} ${f(SHOULDER.y)} L${f(e.x)} ${f(e.y)} L${f(hand.x)} ${f(hand.y)}`;
      arm.current?.setAttribute("d", d);
      armRim.current?.setAttribute("d", d);
      handEl.current?.setAttribute("cx", f(hand.x));
      handEl.current?.setAttribute("cy", f(hand.y));

      // Lame, garde, poignée
      // Tant que la pointe n'a pas quitté le fourreau, seule la partie sortie est visible.
      const out = swing > 0 ? BLADE : clamp((hand.x - SHEATH_X) / Math.max(0.2, -Math.cos(angle * RAD)), 0, BLADE);
      const b = bladePath(hand, angle, out);
      for (const el2 of [bladeGlow.current, bladeCore.current, bladeEdge.current]) el2?.setAttribute("d", b.d);
      const hEnd = { x: hand.x - b.v.x * 70, y: hand.y - b.v.y * 70 };
      hilt.current?.setAttribute("d", `M${f(hand.x - b.v.x * 6)} ${f(hand.y - b.v.y * 6)} L${f(hEnd.x)} ${f(hEnd.y)}`);
      guard.current?.setAttribute("d", `M${f(b.guard.x - b.n.x * 15)} ${f(b.guard.y - b.n.y * 15)} L${f(b.guard.x + b.n.x * 15)} ${f(b.guard.y + b.n.y * 15)}`);
      const power = clamp(seg(p, 0.3, 0.45) + settle);
      if (blade.current) blade.current.style.opacity = String(0.55 + power * 0.45);
      if (bladeGlow.current) bladeGlow.current.style.strokeWidth = String(10 + power * 14 + Math.sin(time * 3) * 2 * power);

      // Traînée lumineuse pendant le balayage (arc décrit par la pointe)
      if (trail.current) {
        const a0 = 190, a1 = angle;
        const live = swing > 0.02 && settle < 1;
        if (live && a1 - a0 > 4) {
          const R = BLADE + 12;
          const from = Math.max(a0, a1 - 120);
          const p0 = { x: hand.x + Math.cos(from * RAD) * R, y: hand.y + Math.sin(from * RAD) * R };
          const p1 = { x: hand.x + Math.cos(a1 * RAD) * R, y: hand.y + Math.sin(a1 * RAD) * R };
          trail.current.setAttribute("d", `M${f(p0.x)} ${f(p0.y)} A${R} ${R} 0 ${a1 - from > 180 ? 1 : 0} 1 ${f(p1.x)} ${f(p1.y)}`);
          trail.current.style.opacity = String((1 - seg(swing, 0.8, 1)) * 0.9);
        } else trail.current.style.opacity = "0";
      }

      // Éclair au moment où la lame se fige
      const fl = seg(p, 0.66, 0.74) * (1 - seg(p, 0.74, 0.86));
      if (flash.current) {
        flash.current.setAttribute("cx", f(b.tip.x));
        flash.current.setAttribute("cy", f(b.tip.y));
        flash.current.setAttribute("r", f(20 + fl * 160));
        flash.current.style.opacity = String(fl);
      }
      if (screenFlash.current) screenFlash.current.style.opacity = String(fl * 0.07);

      // Le mot derrière s'allume quand le sabre est sorti
      if (word.current) {
        const lit = seg(p, 0.6, 0.85);
        word.current.style.fillOpacity = String(lit);
        word.current.style.strokeOpacity = String(0.25 + lit * 0.5);
        word.current.style.transform = `translateY(${(1 - seg(p, 0, 0.3)) * 40}px)`;
      }

      // Cape et ceinture qui ondulent doucement
      const sway = Math.sin(time * 1.3) * 6;
      cape.current?.setAttribute("d", `M470 700 C452 760 432 800 ${f(410 + sway)} 830 L${f(790 - sway)} 830 C768 800 748 760 730 700 Z`);
      sash.current?.setAttribute("d", `M503 545 C520 560 530 600 ${f(520 + sway)} 640 M512 548 C524 570 538 610 ${f(540 + sway * 0.7)} 650`);

      // Texte : trois temps
      const step = p < 0.4 ? 0 : p < 0.66 ? 1 : 2;
      lines.current.forEach((l, i) => {
        if (!l) return;
        l.style.opacity = i === step ? "1" : "0";
        l.style.transform = i === step ? "none" : `translateY(${i < step ? -24 : 24}px)`;
      });
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", frame); };
  }, []);

  return (
    <section ref={section} className="relative h-[320vh]" aria-label="Voici Liamsi, ton coach IA">
      <div className="sticky top-0 h-[100svh] overflow-hidden bg-[linear-gradient(#0b0820,#1a0f33_70%,#07060f)]">
        <svg ref={svgRef} className="absolute inset-0 h-full w-full" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          <defs>
            <linearGradient id="ld-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#0b0820" />
              <stop offset="0.6" stopColor="#1a0f33" />
              <stop offset="1" stopColor="#07060f" />
            </linearGradient>
            <radialGradient id="ld-moon" cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#f6efff" />
              <stop offset="0.7" stopColor="#d9c6ff" />
              <stop offset="1" stopColor="#b48cff" />
            </radialGradient>
            <radialGradient id="ld-halo" cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#c48bff" stopOpacity="0.55" />
              <stop offset="1" stopColor="#922eff" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="ld-rim" gradientUnits="userSpaceOnUse" x1="440" y1="0" x2="760" y2="0">
              <stop offset="0" stopColor="#59d5ff" />
              <stop offset="0.5" stopColor="#c48bff" />
              <stop offset="1" stopColor="#d34aff" />
            </linearGradient>
            <linearGradient id="ld-word" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
              <stop offset="0.6" stopColor="#e3d2ff" stopOpacity="0.45" />
              <stop offset="1" stopColor="#c48bff" stopOpacity="0.05" />
            </linearGradient>
            <linearGradient id="ld-ground" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#07060f" stopOpacity="0" />
              <stop offset="1" stopColor="#07060f" />
            </linearGradient>
            <filter id="ld-blur-s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3" /></filter>
            <filter id="ld-blur-m" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8" /></filter>
            <filter id="ld-blur-l" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="24" /></filter>
            <radialGradient id="ld-flash">
              <stop offset="0" stopColor="#fff" />
              <stop offset="0.3" stopColor="#f0d4ff" stopOpacity="0.8" />
              <stop offset="1" stopColor="#d34aff" stopOpacity="0" />
            </radialGradient>
            <g id="ld-body">
              <path d={BODY} />
              <path d={LEFT_ARM} />
              <path d="M512 560 L372 626 L366 615 L506 549 Z" />
            </g>
          </defs>

          {/* Ciel, lune, montagnes */}
          <rect x="-400" y="-1600" width="2000" height="1600" fill="#0b0820" />
          <rect x="-400" y="-100" width="2000" height="1000" fill="url(#ld-sky)" />
          <circle cx="600" cy="300" r="420" fill="url(#ld-halo)" />
          <circle cx="600" cy="300" r="180" fill="url(#ld-moon)" />
          <circle cx="560" cy="270" r="26" fill="#c7b2f2" opacity="0.35" />
          <circle cx="655" cy="345" r="16" fill="#c7b2f2" opacity="0.3" />

          {/* Le mot, derrière le personnage */}
          <text ref={word} x="600" y="560" textAnchor="middle" textLength="1080" lengthAdjust="spacingAndGlyphs" className="font-poster"
            style={{ fontSize: 300, fill: "url(#ld-word)", fillOpacity: 0, stroke: "#f5f2ff", strokeOpacity: 0.25, strokeWidth: 2 }}>
            LIAMSI
          </text>

          <path d="M-200 640 L80 560 L230 600 L380 540 L520 610 L700 560 L860 620 L1020 550 L1400 640 L1400 900 L-200 900 Z" fill="#0d0a1c" opacity="0.9" />
          <ellipse cx="600" cy="700" rx="700" ry="60" fill="#2a1650" opacity="0.5" filter="url(#ld-blur-l)" />

          {/* Bras droit et sabre : DEVANT le personnage (côté opposé à nous) → dessinés sous la silhouette */}
          <g>
            <path ref={trail} fill="none" stroke="url(#ld-rim)" strokeWidth="26" strokeLinecap="round" opacity="0" filter="url(#ld-blur-s)" />
            <g ref={blade}>
              <path ref={bladeGlow} fill="none" stroke="#d34aff" strokeWidth="16" strokeLinecap="round" filter="url(#ld-blur-m)" />
              <path ref={bladeEdge} fill="none" stroke="#e9dcff" strokeWidth="6" strokeLinecap="round" />
              <path ref={bladeCore} fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
            </g>
            <path ref={hilt} fill="none" stroke="#1a1226" strokeWidth="11" strokeLinecap="round" />
            <path ref={guard} fill="none" stroke="#c9a24a" strokeWidth="6" strokeLinecap="round" />
            <path ref={armRim} fill="none" stroke="url(#ld-rim)" strokeWidth="46" strokeLinecap="round" strokeLinejoin="round" filter="url(#ld-blur-s)" opacity="0.8" />
            <path ref={arm} fill="none" stroke="#07060c" strokeWidth="38" strokeLinecap="round" strokeLinejoin="round" />
            <circle ref={handEl} r="17" fill="#07060c" />
          </g>

          {/* Silhouette en contre-jour : liseré lumineux puis aplat sombre */}
          <use href="#ld-body" fill="url(#ld-rim)" stroke="url(#ld-rim)" strokeWidth="7" filter="url(#ld-blur-s)" />
          <use href="#ld-body" fill="#07060c" stroke="url(#ld-rim)" strokeWidth="1.2" strokeOpacity="0.7" />
          <path d={FOLDS} fill="none" stroke="#3a2766" strokeWidth="1.5" opacity="0.45" />
          <path ref={cape} fill="#07060c" />
          <path d="M489 548 C560 566 640 566 711 548" fill="none" stroke="#5b1630" strokeWidth="10" />
          <path ref={sash} fill="none" stroke="#5b1630" strokeWidth="6" strokeLinecap="round" />
          <circle cx="369" cy="621" r="6" fill="#c9a24a" />

          <circle ref={flash} r="0" fill="url(#ld-flash)" style={{ opacity: 0, mixBlendMode: "screen" }} />
          <rect x="-200" y="620" width="1600" height="300" fill="url(#ld-ground)" />
        </svg>

        <Embers className="pointer-events-none absolute inset-0 h-full w-full" density={0.8} />
        <div aria-hidden className="grain pointer-events-none absolute inset-0" />
        <div ref={screenFlash} aria-hidden className="pointer-events-none absolute inset-0 bg-white opacity-0" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-bg to-transparent" />

        <div className="absolute left-5 top-16 z-10 md:left-10 md:top-20">
          <p className="eyebrow text-[10px] tracking-[0.35em]">Voici Liamsi · ton coach IA</p>
          <div className="relative mt-3 h-24 w-[min(90vw,36rem)] md:h-32">
            {["Il regarde ta partie.", "Il trouve l'erreur.", "Et il la tranche."].map((t, i) => (
              <p key={t} ref={(el) => { lines.current[i] = el; }} className="absolute inset-x-0 top-0 font-poster text-5xl uppercase leading-none transition-all duration-500 md:text-7xl"
                style={{ opacity: i === 0 ? 1 : 0 }}>
                {t}
              </p>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
