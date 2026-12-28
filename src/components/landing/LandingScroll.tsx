"use client";
// Page d'accueil « scrollytelling » (proposition validée) :
// 1. plongée dans le splash de Yone → fondu → « Chaque mort, rejouée. » avec une vraie capture ;
// 2. trois cartes qui se retournent (le champion sort du cadre) ;
// 3. la démo vidéo de l'appli, chapitres cliquables ;
// 4. les autres fonctionnalités ; 5. l'appel final.
// Fluidité : une seule boucle rAF, qui ne recalcule que si le défilement a changé, et seulement transform / opacity.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/Logo";
import { LegalFooter } from "@/components/legal/LegalFooter";
import "./landing.css";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const out = (t: number) => 1 - Math.pow(1 - t, 3);

const STEPS = [
  { n: "akali", t: "Tu joues.", d: "Tes games arrivent toutes seules.", c: "Akali Fleur spirituelle" },
  { n: "thresh", t: "On décortique.", d: "Chaque mort notée sur 10.", c: "Thresh Fleur spirituelle" },
  { n: "vayne", t: "Tu montes.", d: "3 priorités pour le rang suivant.", c: "Vayne Fleur spirituelle" },
];

// Chapitres de la démo (secondes) : ordinateur, puis téléphone.
const CHAPTERS = ["Bilan", "Historique", "Rapport", "Morts rejouées", "Or vs adversaire", "MVP", "Saison", "Champions", "Rang suivant", "Coach"];
const MARKS_D = [0, 8.6, 16.5, 25.5, 35.6, 40.4, 45.0, 53.5, 60.2, 68.2];
const MARKS_M = [0, 7.8, 15.8, 24.5, 34.5, 39.3, 43.9, 52.1, 58.4, 66.3];

const GROUPS = [
  { tag: "Avec tes potes", items: ["Ta squad", "MVP de la game", "Coach de duo", "Communauté"] },
  { tag: "Pour t'entraîner", items: ["Exercices perso", "Objectifs suivis", "Comparaison pros", "Carnet de matchups"] },
  { tag: "Pour s'amuser", items: ["Quiz LoL", "Silhouette", "Champions mélangés", "Devine le sort"] },
  { tag: "En équipe et en live", items: ["Scouting", "Scrims & draft", "Partie en cours", "Overlay stream"] },
];

// Bandeau éphémère : affiché jusqu'à cette date (exclue), et masqué pour de bon si on le ferme.
const PROMO_UNTIL = new Date("2027-02-01T00:00:00");
const PROMO_KEY = "lx-promo-wrapped-2026";

function Promo({ loggedIn }: { loggedIn: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let closed = false;
    try { closed = localStorage.getItem(PROMO_KEY) === "1"; } catch {}
    setShow(!closed && Date.now() < PROMO_UNTIL.getTime());
  }, []);
  if (!show) return null;
  const close = () => {
    setShow(false);
    try { localStorage.setItem(PROMO_KEY, "1"); } catch {}
  };
  return (
    <div className="lx-promo" role="region" aria-label="Nouveauté">
      <Link href={loggedIn ? "/app/wrapped" : "/register"} className="lx-promo-link">
        <b>Nouveau</b>
        <span>Découvre ton Wrapped LoL 2026</span>
        <i aria-hidden="true">→</i>
      </Link>
      <button type="button" onClick={close} aria-label="Fermer le bandeau">×</button>
    </div>
  );
}

function Ctas({ start, loggedIn }: { start: string; loggedIn: boolean }) {
  return (
    <div className="lx-ctas">
      <Link className="btn-cta" href={start}>{loggedIn ? "Ouvrir CoachGG" : "Analyser mes games"}</Link>
      <p className="lx-trust"><span>✓ Gratuit</span><span>✓ Rien à installer</span><span>✓ API officielle Riot</span></p>
    </div>
  );
}

export function LandingScroll({ start, loggedIn }: { start: string; loggedIn: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [mobile, setMobile] = useState(false);
  const [chapter, setChapter] = useState(0);
  const marks = mobile ? MARKS_M : MARKS_D;

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 700px)");
    const set = () => setMobile(mq.matches);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);

  useEffect(() => {
    const el = root.current!;
    const q = <T extends Element>(s: string) => el.querySelector(s) as T;
    const qa = <T extends Element>(s: string) => [...el.querySelectorAll(s)] as T[];
    const dive = q<HTMLElement>(".lx-dive"), cardsSec = q<HTMLElement>(".lx-cards");
    const hero = q<HTMLElement>(".lx-hero"), proof = q<HTMLElement>(".lx-proof");
    const bg = q<HTMLElement>(".lx-dive .bg"), cut = q<HTMLElement>(".lx-dive .cut");
    const word = qa<HTMLElement>(".lx-word span"), h1 = q<HTMLElement>(".lx-h1"), s2 = q<HTMLElement>(".lx-s2"), s2l = qa<HTMLElement>(".lx-s2 .l");
    const ct = q<HTMLElement>(".lx-ctitle"), screen = q<HTMLElement>(".lx-screen"), dock = q<HTMLElement>(".lx-dock"), endSec = q<HTMLElement>(".lx-end");
    const cards = qa<HTMLElement>(".lx-card").map((c, i) => ({ c, pop: c.querySelector(".lx-pop") as HTMLElement, l: qa<HTMLElement>(".lx-label")[i]! }));
    const prog = (sec: HTMLElement) => {
      const r = sec.getBoundingClientRect();
      return clamp(-r.top / Math.max(1, r.height - innerHeight));
    };
    let last = -1, lastH = -1, raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const y = scrollY;
      if (y === last && innerHeight === lastH) return;
      last = y; lastH = innerHeight;
      // — plongée
      const p = prog(dive);
      const z = ease(seg(p, 0, 0.46));
      bg.style.transform = `scale(${1 + z * 0.3})`;
      cut.style.transform = `scale(${1 + z * 0.9}) translateY(${z * 5}%)`;
      hero.style.opacity = String(1 - seg(p, 0.36, 0.5));
      word.forEach((w, i) => {
        const k = i - 2;
        w.style.transform = `translate(${k * z * 70}vw, ${-z * 10}vh) rotate(${k * z * 14}deg) scale(${1 + z * 0.6})`;
        w.style.opacity = String(1 - seg(p, 0.2, 0.4));
      });
      h1.style.opacity = String(1 - seg(p, 0.02, 0.16));
      h1.style.transform = `translateY(${seg(p, 0, 0.16) * 40}px)`;
      h1.style.pointerEvents = p > 0.1 ? "none" : "";
      // Le bandeau s'efface avec l'accroche : sur téléphone il recouvrait la capture du rapport.
      const promo = el.querySelector<HTMLElement>(".lx-top .lx-promo-fade");
      if (promo) { promo.style.opacity = h1.style.opacity; promo.style.visibility = p > 0.15 ? "hidden" : ""; }
      proof.style.transform = `translateY(${(1 - out(seg(p, 0.7, 0.92))) * 60}px) scale(${0.9 + out(seg(p, 0.7, 0.92)) * 0.1})`;
      s2.style.opacity = String(seg(p, 0.74, 0.86));
      s2l.forEach((l, i) => (l.style.transform = `translateX(${(1 - out(seg(p, 0.74 + i * 0.05, 0.9 + i * 0.05))) * -60}vw)`));
      // — cartes
      const cq = prog(cardsSec);
      ct.style.opacity = String(seg(cq, 0, 0.04) * (1 - seg(cq, 0.09, 0.13)));
      const fin = ease(seg(cq, 0.8, 0.93));
      cards.forEach(({ c, pop, l }, i) => {
        const a = 0.2 + i * 0.2;
        const enter = out(seg(cq, 0.1 + i * 0.02, 0.19 + i * 0.02));
        const flip = ease(seg(cq, a, a + 0.08));
        const popT = out(seg(cq, a + 0.06, a + 0.14));
        const leave = ease(seg(cq, a + 0.2, a + 0.26)) * (i < 2 ? 1 : 0);
        let x = leave * -78, rz = leave * -14 + (1 - enter) * (i - 1) * 8, s = 1 - leave * 0.28, yy = (1 - enter) * 90 + leave * 4;
        x = x * (1 - fin) + fin * (i - 1) * 62; rz = rz * (1 - fin) + fin * (i - 1) * 9; s = s * (1 - fin) + fin * 0.62; yy = yy * (1 - fin) + fin * (Math.abs(i - 1) * 5 - 6);
        c.style.transform = `translate(${x}%, ${yy}%) rotate(${rz}deg) scale(${s}) rotateY(${flip * 180}deg)`;
        c.style.zIndex = String(Math.round(20 - i * 2 - leave * 10 + (i === 1 ? fin * 30 : 0)));
        pop.style.transform = `translateY(${-popT * 9}%) scale(${1 + popT * 0.16})`;
        const lt = seg(cq, a + 0.08, a + 0.13) * (1 - seg(cq, a + 0.2, a + 0.24) * (i < 2 ? 1 : 0)) * (1 - seg(cq, 0.78, 0.82));
        l.style.opacity = String(lt);
        l.style.transform = `translateY(${(1 - lt) * 24}px)`;
      });
      // — démo : l'écran se redresse en arrivant
      const r = screen.getBoundingClientRect();
      const e = out(clamp(1 - (r.top - innerHeight * 0.12) / (innerHeight * 0.75)));
      screen.style.transform = `rotateX(${(1 - e) * 28}deg) scale(${0.82 + e * 0.18}) translateY(${(1 - e) * 60}px)`;
      // — bouton flottant : visible après l'accroche, caché sur l'appel final
      const show = p > 0.2 && endSec.getBoundingClientRect().top > innerHeight * 0.7;
      dock.style.opacity = show ? "1" : "0";
      dock.style.transform = `translateY(${show ? 0 : 24}px)`;
      dock.style.pointerEvents = show ? "" : "none";
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Lecture de la démo seulement quand elle est visible.
  useEffect(() => {
    const v = video.current!;
    const io = new IntersectionObserver(([en]) => (en!.isIntersecting ? v.play().catch(() => {}) : v.pause()), { threshold: 0.4 });
    io.observe(v);
    return () => io.disconnect();
  }, [mobile]);

  const onTime = () => {
    const t = video.current?.currentTime ?? 0;
    let k = 0;
    marks.forEach((m, i) => { if (t >= m - 0.05) k = i; });
    setChapter(k);
  };

  return (
    <div ref={root} className="lx">
      <section className="lx-dive">
        <div className="stage">
          <div className="lx-glow" />
          <div className="lx-hero">
            <picture>
              <source media="(max-width: 700px)" srcSet="/landing/yone-m.webp" />
              <img className="layer bg" src="/landing/yone.webp" alt="" fetchPriority="high" />
            </picture>
            <div className="lx-word poster" aria-hidden="true">{"CARRY".split("").map((c, i) => <span key={i}>{c}</span>)}</div>
            <picture>
              <source media="(max-width: 700px)" srcSet="/landing/yone-cut-m.webp" />
              <img className="layer cut" src="/landing/yone-cut.webp" alt="" />
            </picture>
            <div className="lx-shade" />
          </div>
          <header className="lx-top">
            <Link href="/" className="flex items-center gap-2.5" aria-label="CoachGG — accueil">
              <LogoMark uid="lx" />
              <span className="font-display text-lg font-bold tracking-wide">CoachGG</span>
            </Link>
            <div className="lx-promo-fade"><Promo loggedIn={loggedIn} /></div>
            {loggedIn ? <Link className="btn-glass" href="/app">Ouvrir CoachGG</Link> : <Link className="btn-glass" href="/login">Connexion</Link>}
          </header>
          <div className="lx-h1">
            <div className="lx-ping" aria-hidden="true">
              <b>2/10</b>
              <span><em>Mort à 6:22 · seul contre 3</em>Il fallait reculer sous ta tour.</span>
            </div>
            <p className="eyebrow">Coach League of Legends</p>
            <h1 className="poster">Découvre pourquoi<br />tu perds.</h1>
            <p>CoachGG revoit tes games et te montre l&apos;erreur qui t&apos;a coûté la victoire. Et quoi faire à la place.</p>
            <Ctas start={start} loggedIn={loggedIn} />
          </div>
          <div className="lx-s2">
            <img className="lx-proof" src="/landing/proof.webp" alt="Une mort rejouée dans CoachGG : la minimap, la note de la décision et 3 autres options" loading="lazy" />
            <div>
              <p className="eyebrow">Le rapport de match</p>
              <h2 className="poster"><span className="l">Chaque mort,</span><span className="l">rejouée.</span></h2>
              <p>Et 2 ou 3 meilleures façons de la jouer.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="lx-cards">
        <div className="stage">
          <div className="lx-ctitle"><p className="eyebrow">Comment ça marche</p><h2 className="poster">Joue. Comprends.<br />Monte.</h2></div>
          <div className="lx-deck">
            {STEPS.map((s, i) => (
              <div key={s.n} className="lx-card">
                <div className="lx-face lx-back" />
                <div className="lx-face lx-front">
                  <div className="lx-frame"><img src={`/landing/${s.n}.webp`} alt={s.c} loading="lazy" /><span className="lx-num">0{i + 1} / 03</span></div>
                  <img className="lx-pop" src={`/landing/${s.n}-pop.webp`} alt="" loading="lazy" />
                </div>
              </div>
            ))}
          </div>
          {STEPS.map((s) => (
            <div key={s.n} className="lx-label"><span className="lx-tag">{s.c}</span><h3 className="poster">{s.t}</h3><p>{s.d}</p></div>
          ))}
        </div>
      </section>

      <section className="lx-demo">
        <div className="lx-dhead"><p className="eyebrow">De vraies parties, pas une maquette</p><h2 className="poster">Tout voir<br />en 1 minute.</h2></div>
        <div className="lx-dstage">
          <div className="lx-screen">
            <video
              key={mobile ? "m" : "d"}
              ref={video}
              src={mobile ? "/landing/demo-m.mp4" : "/landing/demo.mp4"}
              poster={mobile ? "/landing/demo-m-poster.jpg" : "/landing/demo-poster.jpg"}
              muted
              playsInline
              loop
              preload="metadata"
              onTimeUpdate={onTime}
              aria-label="Démo de CoachGG"
            />
          </div>
        </div>
        <div className="lx-chips" role="group" aria-label="Chapitres de la démo">
          {CHAPTERS.map((c, i) => (
            <button key={c} type="button" aria-pressed={chapter === i} onClick={() => { const v = video.current; if (v) { v.currentTime = marks[i]!; v.play().catch(() => {}); } }}>{c}</button>
          ))}
        </div>
      </section>

      <section className="lx-more">
        <h2 className="poster">Et tout<br />le reste.</h2>
        <div className="grid">
          {GROUPS.map((g) => (
            <div key={g.tag} className="grp">
              <p className="eyebrow">{g.tag}</p>
              <ul>{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          ))}
        </div>
      </section>

      <section className="lx-end">
        <div>
          <h2 className="poster">Arrête de perdre<br />sans comprendre.</h2>
          <Ctas start={start} loggedIn={loggedIn} />
          <p className="lx-safe">Rien ne tourne pendant que tu joues : ton compte ne risque rien.</p>
        </div>
      </section>
      <div className="lx-dock"><Link className="btn-cta" href={start}>{loggedIn ? "Ouvrir CoachGG" : "Analyser mes games · gratuit"}</Link></div>
      <LegalFooter />
    </div>
  );
}
