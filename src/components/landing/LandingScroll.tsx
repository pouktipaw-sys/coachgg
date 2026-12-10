"use client";
// Page d'accueil « scrollytelling » (proposition validée) :
// 1. plongée dans le splash de Yone → fondu au noir → Riven « Chaque mort, rejouée. » ;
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
  { n: "akali", t: "Tu joues.", d: "Joue normalement. Tes games arrivent toutes seules depuis Riot. Avec l'appli PC, ta vidéo est enregistrée aussi.", c: "Akali Fleur spirituelle" },
  { n: "thresh", t: "On décortique.", d: "Chaque mort revue : ce que tu voyais, ce que tu as fait, et 2 ou 3 façons de mieux la jouer. Une note sur 10 par décision.", c: "Thresh Fleur spirituelle" },
  { n: "vayne", t: "Tu montes.", d: "Tes 3 priorités pour le rang au-dessus, ta saison semaine par semaine, et un coach qui répond avec tes games.", c: "Vayne Fleur spirituelle" },
];

// Chapitres de la démo (secondes) : ordinateur, puis téléphone.
const CHAPTERS = ["Bilan", "Historique", "Rapport", "Morts rejouées", "Or vs adversaire", "MVP", "Saison", "Champions", "Rang suivant", "Coach"];
const MARKS_D = [0, 8.6, 16.5, 25.5, 35.6, 40.4, 45.0, 53.5, 60.2, 68.2];
const MARKS_M = [0, 7.8, 15.8, 24.5, 34.5, 39.3, 43.9, 52.1, 58.4, 66.3];

const GROUPS = [
  { tag: "Social", title: "Avec tes potes", items: [
    ["Ta squad", "Ajoute tes potes avec leur Riot ID, compare vos formes et grimpe dans le classement de la semaine."],
    ["MVP de la game", "Après chaque partie ensemble, vous votez pour le meilleur joueur."],
    ["Coach de duo", "Vos games dans la même équipe : ce qui marche à deux, et vos erreurs de synchro."],
    ["Communauté", "Les meilleurs (et pires) moments des joueurs, et un forum pour partager tes exploits ou demander conseil."],
  ] },
  { tag: "Jeux", title: "Pour s'amuser", items: [
    ["Quiz culture", "LoL et esport. Fini ? Défie tes potes : ils rejouent exactement les mêmes manches."],
    ["Silhouette", "Une ombre floue qui se précise à chaque essai."],
    ["Champions mélangés", "Deux champions superposés : trouve les deux."],
    ["Devine le sort", "Une icône de sort : à qui est-elle ?"],
  ] },
  { tag: "Entraînement", title: "Pour progresser", items: [
    ["Exercices", "Tirés de tes vraies erreurs, et vérifiés tout seuls sur tes parties suivantes."],
    ["Objectifs", "Un comportement précis à corriger, mesuré game après game."],
    ["Comparaison haut niveau", "Ta phase de voie à 5, 10, 15 et 20 min face aux meilleurs joueurs sur ton champion."],
    ["Carnet de matchups", "Tes notes contre chaque champion, affichées pendant la sélection."],
  ] },
  { tag: "Outils", title: "En équipe et en live", items: [
    ["Scouting", "Avant un clash : les champions adverses, leur forme et le premier gank de leur jungler."],
    ["Scrims & draft", "Tes scrims notés, et un planificateur de draft avec les champions de chacun."],
    ["Partie en cours", "Les 10 joueurs de ta game en direct : rang, winrate et maîtrise du champion."],
    ["Overlay stream", "Ton rang et tes LP de la session en direct dans OBS."],
  ] },
];

function Ctas({ start, loggedIn }: { start: string; loggedIn: boolean }) {
  return (
    <div className="lx-ctas">
      <Link className="btn-cta" href={start}>{loggedIn ? "Ouvrir CoachGG" : "Créer mon compte gratuit"}</Link>
      {!loggedIn && <Link className="btn-glass" href="/login">Connexion</Link>}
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
    const hero = q<HTMLElement>(".lx-hero"), dark = q<HTMLElement>(".lx-dark"), riven = q<HTMLElement>(".lx-riven"), rshade = q<HTMLElement>(".lx-rshade");
    const bg = q<HTMLElement>(".lx-dive .bg"), cut = q<HTMLElement>(".lx-dive .cut");
    const word = qa<HTMLElement>(".lx-word span"), h1 = q<HTMLElement>(".lx-h1"), s2 = q<HTMLElement>(".lx-s2"), s2l = qa<HTMLElement>(".lx-s2 .l");
    const ct = q<HTMLElement>(".lx-ctitle"), screen = q<HTMLElement>(".lx-screen");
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
      dark.style.opacity = String(1 - seg(p, 0.5, 0.66));
      word.forEach((w, i) => {
        const k = i - 2;
        w.style.transform = `translate(${k * z * 70}vw, ${-z * 10}vh) rotate(${k * z * 14}deg) scale(${1 + z * 0.6})`;
        w.style.opacity = String(1 - seg(p, 0.2, 0.4));
      });
      h1.style.opacity = String(1 - seg(p, 0.02, 0.16));
      h1.style.transform = `translateY(${seg(p, 0, 0.16) * 40}px)`;
      h1.style.pointerEvents = p > 0.1 ? "none" : "";
      rshade.style.opacity = String(seg(p, 0.66, 0.8));
      riven.style.transform = `scale(${1.08 - out(seg(p, 0.46, 0.95)) * 0.08})`;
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
          <picture>
            <source media="(max-width: 700px)" srcSet="/landing/riven-m.webp" />
            <img className="layer lx-riven" src="/landing/riven.webp" alt="" />
          </picture>
          <div className="lx-dark" />
          <div className="lx-rshade" />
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
            {loggedIn ? <Link className="btn-glass" href="/app">Ouvrir CoachGG</Link> : <Link className="btn-glass" href="/login">Connexion</Link>}
          </header>
          <div className="lx-h1">
            <p className="eyebrow">Coach League of Legends</p>
            <h1 className="poster">Ta prochaine défaite<br />te fait monter.</h1>
            <p><b>CoachGG analyse tes parties de League of Legends</b> et te montre tes erreurs : chaque mort revue, ce qu&apos;il fallait faire à la place, et quoi travailler pour monter de rang.</p>
            <p style={{ marginTop: 8, fontSize: ".85em", opacity: 0.8 }}>Tu entres ton pseudo Riot, tes games arrivent toutes seules. Rien à installer pour commencer.</p>
            <Ctas start={start} loggedIn={loggedIn} />
          </div>
          <div className="lx-s2">
            <p className="eyebrow">Le rapport de match</p>
            <h2 className="poster"><span className="l">Chaque mort,</span><span className="l">rejouée.</span></h2>
            <p>Ta position et celle des 9 autres joueurs, tirées des données Riot. Tu revois l&apos;action sur la minimap, puis la même scène jouée de 2 ou 3 autres façons, avec une note sur 10 pour ta décision.</p>
          </div>
        </div>
      </section>

      <section className="lx-cards">
        <div className="stage">
          <div className="lx-ctitle"><p className="eyebrow">Comment ça marche</p><h2 className="poster">Trois cartes.<br />Un rang de plus.</h2></div>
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
        <div className="lx-dhead"><p className="eyebrow">La démo, sur de vraies parties</p><h2 className="poster">Regarde ce qu&apos;il<br />y a dedans.</h2></div>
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
        {GROUPS.map((g) => (
          <div key={g.title} className="grp">
            <p className="eyebrow">{g.tag}</p>
            <h2 className="poster">{g.title}</h2>
            <div className="grid">
              {g.items.map(([t, d]) => <div key={t}><h3 className="poster">{t}</h3><p>{d}</p></div>)}
            </div>
          </div>
        ))}
      </section>

      <section className="lx-end">
        <div>
          <h2 className="poster">Arrête de perdre<br />sans comprendre.</h2>
          <Ctas start={start} loggedIn={loggedIn} />
          <p className="lx-safe">Après la game uniquement. Uniquement les API officielles de Riot : rien ne tourne pendant que tu joues, ton compte ne risque rien.</p>
        </div>
      </section>
      <LegalFooter />
    </div>
  );
}
