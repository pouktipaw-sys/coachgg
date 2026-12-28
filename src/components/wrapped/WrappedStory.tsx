"use client";
// Wrapped : écrans plein écran façon « story » (tape à droite / à gauche, glisse, flèches du clavier),
// avance tout seul, et une image à partager (1080×1920) générée dans le navigateur.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TIER_FR, type Tier } from "@/lib/nextRank";
import { monthName } from "@/lib/wrapped";
import type { WrappedView } from "@/server/wrapped";

const AUTO_MS = 6500;
const tierFr = (t: string, d: string) => `${TIER_FR[t as Tier] ?? t}${["MASTER", "GRANDMASTER", "CHALLENGER"].includes(t) ? "" : ` ${d}`}`;
const n = (x: number) => x.toLocaleString("fr-FR");

type Slide = { key: string; bg: string | null; tint: string; body: React.ReactNode };

function Big({ children }: { children: React.ReactNode }) {
  return <p className="font-poster text-[22vw] uppercase leading-[0.9] text-white sm:text-[150px]">{children}</p>;
}
function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-bold uppercase tracking-[0.3em] text-white/80">{children}</p>;
}
function Title({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-3 font-poster text-5xl uppercase leading-[0.95] text-white sm:text-7xl">{children}</h2>;
}

export function WrappedStory({ w }: { w: WrappedView }) {
  const slides = useMemo<Slide[]>(() => {
    const s: Slide[] = [];
    s.push({ key: "intro", bg: w.splash.top, tint: "from-[#2a0f4d]/70 via-[#080812]/70 to-[#080812]", body: (
      <>
        <Eyebrow>CoachGG Wrapped</Eyebrow>
        <Big>{w.year}</Big>
        <Title>Ton année sur la Faille.</Title>
        {w.player && <p className="mt-4 text-white/80">{w.player}</p>}
        <p className="mt-8 text-sm text-white/60">Touche à droite pour avancer →</p>
      </>
    ) });
    s.push({ key: "year", bg: null, tint: "from-[#3b0f6b] via-[#160a2c] to-[#080812]", body: (
      <>
        <Eyebrow>Cette année</Eyebrow>
        <Big>{n(w.games)}</Big>
        <Title>parties jouées.</Title>
        <ul className="mt-6 space-y-2 text-lg text-white/90">
          <li><strong>{n(w.hours)} h</strong> sur la Faille</li>
          <li><strong>{n(w.wins)} victoires</strong>, {w.winrate} % de victoires</li>
          {w.bestStreak >= 2 && <li>Plus longue série : <strong>{w.bestStreak} victoires d&apos;affilée</strong></li>}
          {w.topMonth && <li>Ton mois le plus actif : <strong>{monthName(w.topMonth.month)}</strong> ({w.topMonth.games} parties)</li>}
        </ul>
      </>
    ) });
    const top = w.champions[0];
    if (top) s.push({ key: "champ", bg: w.splash.top, tint: "from-transparent via-[#080812]/60 to-[#080812]", body: (
      <>
        <Eyebrow>Ton champion de l&apos;année</Eyebrow>
        <Big>{top.name}</Big>
        <p className="mt-4 text-lg text-white/90"><strong>{top.games} parties</strong> · {Math.round((top.wins / top.games) * 100)} % de victoires · KDA {String(top.kda).replace(".", ",")}</p>
        {w.champions.length > 1 && <p className="mt-3 text-white/70">Puis {w.champions.slice(1).map((c) => `${c.name} (${c.games})`).join(" et ")}.</p>}
      </>
    ) });
    if (w.bestGame) s.push({ key: "best", bg: w.splash.best, tint: "from-transparent via-[#06281a]/70 to-[#080812]", body: (
      <>
        <Eyebrow>Ta meilleure partie</Eyebrow>
        <Big>{w.bestGame.kda}</Big>
        <Title>{w.bestGame.champion}{w.bestGame.score != null ? `, ${String(w.bestGame.score).replace(".", ",")}/10` : ""}</Title>
        <p className="mt-4 text-white/80">Le {new Date(w.bestGame.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}.</p>
        <Link href={`/app/matches/${w.bestGame.matchId}`} className="btn-glass mt-6 inline-flex" onClick={(e) => e.stopPropagation()}>Revoir la partie</Link>
      </>
    ) });
    if (w.worstDeath) s.push({ key: "worst", bg: w.splash.worst, tint: "from-[#3a0a12]/60 via-[#140508]/80 to-[#080812]", body: (
      <>
        <Eyebrow>La mort qui t&apos;a le plus coûté</Eyebrow>
        <Big>{String(w.worstDeath.score).replace(".", ",")}/10</Big>
        <Title>{w.worstDeath.champion}, à {w.worstDeath.at}</Title>
        {w.worstDeath.killer && <p className="mt-4 text-white/80">Tué par {w.worstDeath.killer}.</p>}
        {w.worstDeath.fix && <p className="mt-2 text-lg text-white">Il fallait : <strong>{w.worstDeath.fix.toLowerCase()}</strong>.</p>}
        <Link href={`/app/matches/${w.worstDeath.matchId}`} className="btn-glass mt-6 inline-flex" onClick={(e) => e.stopPropagation()}>Rejouer la mort</Link>
      </>
    ) });
    if (w.rank) s.push({ key: "rank", bg: null, tint: "from-[#0b2a5c] via-[#0c1430] to-[#080812]", body: (
      <>
        <Eyebrow>Ton rang</Eyebrow>
        {w.rank.start && <p className="mt-3 text-xl text-white/70 line-through decoration-white/40">{tierFr(w.rank.start.tier, w.rank.start.division)} · {w.rank.start.lp} PL</p>}
        <Big>{tierFr(w.rank.now.tier, w.rank.now.division)}</Big>
        <p className="mt-4 text-lg text-white/90">{w.rank.now.lp} PL en classée solo/duo{w.rank.now.wins != null ? ` · ${w.rank.now.wins}V / ${w.rank.now.losses}D` : ""}</p>
        {!w.rank.start && <p className="mt-3 text-sm text-white/60">CoachGG suit ton rang depuis peu : l&apos;an prochain, tu verras tout le chemin parcouru.</p>}
      </>
    ) });
    if (w.duo) s.push({ key: "duo", bg: null, tint: "from-[#4a0f3a] via-[#1a0a20] to-[#080812]", body: (
      <>
        <Eyebrow>Ton duo de l&apos;année</Eyebrow>
        <Big>{w.duo.name}</Big>
        <p className="mt-4 text-lg text-white/90"><strong>{w.duo.games} parties</strong> ensemble · {Math.round((w.duo.wins / w.duo.games) * 100)} % de victoires</p>
      </>
    ) });
    s.push({ key: "type", bg: w.splash.top, tint: "from-[#2a0f4d]/80 via-[#080812]/85 to-[#080812]", body: (
      <>
        <Eyebrow>Ton profil de joueur</Eyebrow>
        <Title>{w.type.name}</Title>
        <p className="mt-5 text-lg text-white/90">{w.type.line}</p>
      </>
    ) });
    s.push({ key: "next", bg: null, tint: "from-[#3b0f6b] via-[#160a2c] to-[#080812]", body: (
      <>
        <Eyebrow>Pour {w.year + 1}</Eyebrow>
        <Title>Ton objectif numéro un.</Title>
        <p className="mt-5 text-lg text-white/90">{w.focus ?? "Continue d'importer tes parties : CoachGG trouvera ta priorité."}</p>
        <ShareButton w={w} />
      </>
    ) });
    return s;
  }, [w]);

  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const startX = useRef<number | null>(null);
  const go = useCallback((d: number) => setI((k) => Math.max(0, Math.min(slides.length - 1, k + d))), [slides.length]);

  useEffect(() => {
    if (paused || i >= slides.length - 1) return;
    const t = setTimeout(() => go(1), AUTO_MS);
    return () => clearTimeout(t);
  }, [i, paused, go, slides.length]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "ArrowRight" || e.key === " ") go(1); if (e.key === "ArrowLeft") go(-1); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [go]);

  // Rendu directement dans <body> : plein écran au-dessus de la barre et du menu de l'appli.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  const sl = slides[i]!;
  if (!mounted) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[100] select-none overflow-hidden bg-[#080812] text-white"
      onPointerDown={(e) => { startX.current = e.clientX; setPaused(true); }}
      onPointerUp={(e) => {
        setPaused(false);
        const dx = startX.current != null ? e.clientX - startX.current : 0;
        startX.current = null;
        if ((e.target as HTMLElement).closest("a,button")) return;
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
        else go(e.clientX > window.innerWidth / 3 ? 1 : -1);
      }}
      data-testid="wrapped"
    >
      {sl.bg && <img key={sl.bg} src={sl.bg} alt="" className="wr-bg absolute inset-0 h-full w-full object-cover object-[60%_20%]" />}
      <div className={`absolute inset-0 bg-gradient-to-b ${sl.tint}`} />
      <div className="absolute inset-x-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-10 flex gap-1" aria-hidden>
        {slides.map((x, k) => (
          <span key={x.key} className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
            <span className={`block h-full bg-white ${k === i && !paused ? "wr-bar" : ""}`} style={{ width: k < i ? "100%" : k === i ? undefined : "0%", animationDuration: `${AUTO_MS}ms` }} />
          </span>
        ))}
      </div>
      <Link href="/app" aria-label="Fermer" className="absolute right-4 top-[calc(1.75rem+env(safe-area-inset-top))] z-20 grid h-9 w-9 place-items-center rounded-full bg-black/40 text-xl" onPointerUp={(e) => e.stopPropagation()}>×</Link>
      <section key={sl.key} className="wr-in absolute inset-x-0 bottom-0 z-10 mx-auto max-w-2xl px-6 pb-[12svh]" aria-live="polite">
        {sl.body}
      </section>
      <p className="sr-only">Écran {i + 1} sur {slides.length}</p>
      <style>{`
        .wr-in { animation: wr-in .6s cubic-bezier(.16,1,.3,1) both; }
        @keyframes wr-in { from { opacity: 0; transform: translateY(40px); } to { opacity: 1; transform: none; } }
        .wr-bg { animation: wr-zoom 7s ease-out both; }
        @keyframes wr-zoom { from { transform: scale(1.12); } to { transform: scale(1); } }
        .wr-bar { animation: wr-bar linear both; }
        @keyframes wr-bar { from { width: 0%; } to { width: 100%; } }
      `}</style>
    </div>,
    document.body,
  );
}

/** Image 1080×1920 à partager (stories) : générée avec un canvas, partagée ou téléchargée. */
function ShareButton({ w }: { w: WrappedView }) {
  const [busy, setBusy] = useState(false);
  async function share(e: React.MouseEvent) {
    e.stopPropagation();
    setBusy(true);
    try {
      // Si l'image du champion bloque l'export (CORS), on refait l'image sans elle.
      const blob = (await draw(true).catch(() => null)) ?? (await draw(false));
      const file = new File([blob], `coachgg-wrapped-${w.year}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: `Mon CoachGG Wrapped ${w.year}` }).catch(() => null);
      else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }
    } finally {
      setBusy(false);
    }
  }
  async function draw(withSplash: boolean): Promise<Blob> {
    {
      const c = document.createElement("canvas");
      c.width = 1080; c.height = 1920;
      const x = c.getContext("2d")!;
      const g = x.createLinearGradient(0, 0, 0, 1920);
      g.addColorStop(0, "#3b0f6b"); g.addColorStop(0.55, "#160a2c"); g.addColorStop(1, "#080812");
      x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
      if (withSplash && w.splash.top) {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = w.splash.top;
        await new Promise((r) => { img.onload = r; img.onerror = r; });
        if (img.naturalWidth) {
          const h = 1080 * (img.naturalHeight / img.naturalWidth) * 1.6;
          x.globalAlpha = 0.55;
          x.drawImage(img, -(1080 * 1.6 - 1080) / 2, 0, 1080 * 1.6, h);
          x.globalAlpha = 1;
          const f = x.createLinearGradient(0, 300, 0, 1300);
          f.addColorStop(0, "rgba(8,8,18,0)"); f.addColorStop(1, "#080812");
          x.fillStyle = f; x.fillRect(0, 0, 1080, 1920);
        }
      }
      await document.fonts.load("120px Anton").catch(() => null);
      x.fillStyle = "#fff";
      x.font = "700 34px Inter, sans-serif";
      x.fillText(`COACHGG WRAPPED ${w.year}`, 80, 140);
      if (w.player) { x.font = "400 34px Inter, sans-serif"; x.globalAlpha = 0.8; x.fillText(w.player, 80, 195); x.globalAlpha = 1; }
      x.font = "150px Anton, Impact, sans-serif";
      x.fillText(w.type.name.toUpperCase(), 80, 1080, 920);
      const rows: [string, string][] = [
        ["Parties", n(w.games)],
        ["Victoires", `${w.winrate} %`],
        ["Champion", w.champions[0]?.name ?? "—"],
        ["Rang", w.rank ? tierFr(w.rank.now.tier, w.rank.now.division) : "—"],
      ];
      rows.forEach(([k, v], j) => {
        const y = 1260 + j * 140;
        x.font = "400 36px Inter, sans-serif"; x.globalAlpha = 0.7; x.fillText(k.toUpperCase(), 80, y); x.globalAlpha = 1;
        x.font = "90px Anton, Impact, sans-serif"; x.fillText(v.toUpperCase(), 80, y + 90, 920);
      });
      x.font = "700 32px Inter, sans-serif"; x.globalAlpha = 0.8; x.fillText("coachgg · ton coach League of Legends", 80, 1850); x.globalAlpha = 1;
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
      if (!blob) throw new Error("image");
      return blob;
    }
  }
  return (
    <button type="button" className="btn-cta mt-8" onClick={share} onPointerUp={(e) => e.stopPropagation()} disabled={busy}>
      {busy ? "Création de l'image…" : "Partager mon Wrapped"}
    </button>
  );
}
