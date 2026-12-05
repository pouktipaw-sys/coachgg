"use client";
// Espace détente : 4 jeux (culture LoL / esport / Riot, silhouette, champions mélangés, devine le sort),
// seul ou à plusieurs sur le même appareil (chacun son tour, on se passe le téléphone).
import { useEffect, useMemo, useState } from "react";
import { CULTURE, sameName, shuffle, titleQuestion, type ChampLite, type CultureQuestion } from "@/lib/fun/culture";

type Game = "culture" | "silhouette" | "mix" | "spell";
const GAMES: { id: Game; title: string; text: string }[] = [
  { id: "culture", title: "Quiz culture", text: "Riot, esport, univers et règles du jeu." },
  { id: "silhouette", title: "Silhouette", text: "Une ombre floue qui se précise à chaque essai." },
  { id: "mix", title: "Champions mélangés", text: "2 champions superposés : trouve les deux." },
  { id: "spell", title: "Devine le sort", text: "Une icône de sort : à qui est-elle ?" },
];
const ROUNDS = 10;
const CDN = "https://ddragon.leagueoflegends.com/cdn";

export function FunZone() {
  const [champs, setChamps] = useState<ChampLite[]>([]);
  const [version, setVersion] = useState("");
  const [players, setPlayers] = useState<string[]>(["Joueur 1"]);
  const [game, setGame] = useState<Game | null>(null);
  const [round, setRound] = useState(0);
  const [turn, setTurn] = useState(0);
  const [scores, setScores] = useState<number[]>([0]);
  const [seed, setSeed] = useState(1);

  useEffect(() => {
    fetch("/api/fun/champions").then((r) => r.json()).then((d) => { setChamps(d.champions ?? []); setVersion(d.version ?? ""); }).catch(() => {});
  }, []);

  function start(g: Game) {
    setGame(g);
    setRound(0);
    setTurn(0);
    setScores(players.map(() => 0));
    setSeed(Math.floor(Math.random() * 1e9));
  }
  function done(points: number) {
    setScores((s) => s.map((v, k) => (k === turn ? v + points : v)));
    setRound((r) => r + 1);
    setTurn((t) => (t + 1) % players.length);
  }

  if (!game)
    return (
      <div className="space-y-5">
        <section className="card space-y-3">
          <p className="font-display text-lg font-bold">Joueurs</p>
          <p className="text-sm text-muted">Seul, ou jusqu&apos;à 6 sur le même appareil : chacun son tour, on se passe le téléphone.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {players.map((p, k) => (
              <div key={k} className="flex gap-2">
                <input className="input" value={p} maxLength={20} onChange={(e) => setPlayers((ps) => ps.map((x, j) => (j === k ? e.target.value : x)))} aria-label={`Nom du joueur ${k + 1}`} />
                {players.length > 1 && <button className="btn-ghost" onClick={() => setPlayers((ps) => ps.filter((_, j) => j !== k))} aria-label="Retirer">✕</button>}
              </div>
            ))}
          </div>
          {players.length < 6 && <button className="btn-ghost" onClick={() => setPlayers((ps) => [...ps, `Joueur ${ps.length + 1}`])}>+ Ajouter un joueur</button>}
        </section>
        <div className="grid gap-3 sm:grid-cols-2">
          {GAMES.map((g) => (
            <button key={g.id} onClick={() => start(g.id)} disabled={!champs.length && g.id !== "culture"} className="card-hover card text-left">
              <p className="font-display text-xl font-bold"><span className="text-gradient">{g.title}</span></p>
              <p className="mt-1 text-sm text-muted">{g.text}</p>
            </button>
          ))}
        </div>
      </div>
    );

  const total = ROUNDS * players.length;
  if (round >= total) {
    const best = Math.max(...scores);
    return (
      <div className="card-glow space-y-4 text-center" data-testid="fun-results">
        <p className="eyebrow">Fin de partie</p>
        <ol className="mx-auto max-w-sm space-y-1">
          {players.map((p, k) => ({ p, s: scores[k]! })).sort((a, b) => b.s - a.s).map((x, k) => (
            <li key={k} className={`flex justify-between rounded-lg px-3 py-1 ${x.s === best ? "bg-accent/15 font-bold" : ""}`}><span>{k === 0 ? "🏆 " : ""}{x.p}</span><span>{x.s} pts</span></li>
          ))}
        </ol>
        <div className="flex justify-center gap-2">
          <button className="btn-primary" onClick={() => start(game)}>Rejouer</button>
          <button className="btn-ghost" onClick={() => setGame(null)}>Autre jeu</button>
        </div>
      </div>
    );
  }

  const roundSeed = seed + round * 7919;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <button className="text-muted underline" onClick={() => setGame(null)}>← Jeux</button>
        <span className="text-muted">Manche {Math.floor(round / players.length) + 1}/{ROUNDS}</span>
        <span className="flex flex-wrap gap-2">{players.map((p, k) => <span key={k} className={`badge ${k === turn ? "border-accent/60 bg-accent/15 text-accent-2" : "border-line text-muted"}`}>{p} · {scores[k]}</span>)}</span>
      </div>
      {players.length > 1 && <p className="text-center font-display text-lg">À toi, <strong className="text-gradient">{players[turn]}</strong></p>}
      {game === "culture" && <CultureRound key={round} champs={champs} seed={roundSeed} onDone={done} />}
      {game === "silhouette" && <SilhouetteRound key={round} champs={champs} seed={roundSeed} onDone={done} />}
      {game === "mix" && <MixRound key={round} champs={champs} version={version} seed={roundSeed} onDone={done} />}
      {game === "spell" && <SpellRound key={round} champs={champs} onDone={done} />}
    </div>
  );
}

function Next({ ok, text, onNext }: { ok: boolean; text: string; onNext: () => void }) {
  return (
    <div className="space-y-2 text-center">
      <p className={ok ? "text-win" : "text-loss"}>{ok ? "Bien joué !" : "Raté."} {text}</p>
      <button className="btn-primary" onClick={onNext} autoFocus>Suivant</button>
    </div>
  );
}

function CultureRound({ champs, seed, onDone }: { champs: ChampLite[]; seed: number; onDone: (p: number) => void }) {
  const q: CultureQuestion = useMemo(() => {
    const generated = seed % 4 === 0 ? titleQuestion(champs, seed) : null;
    return generated ?? CULTURE[seed % CULTURE.length]!;
  }, [champs, seed]);
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <section className="card space-y-3" data-testid="culture-round">
      <p className="eyebrow">{q.theme}</p>
      <p className="font-display text-xl font-bold">{q.q}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {q.choices.map((c, k) => (
          <button key={k} disabled={picked != null} onClick={() => setPicked(k)} className={`rounded-xl border px-4 py-3 text-left ${picked == null ? "border-white/10 hover:border-accent" : k === q.answer ? "border-win bg-win/10" : k === picked ? "border-loss bg-loss/10" : "border-white/10 opacity-50"}`}>{c}</button>
        ))}
      </div>
      {picked != null && <Next ok={picked === q.answer} text={`Réponse : ${q.choices[q.answer]}`} onNext={() => onDone(picked === q.answer ? 1 : 0)} />}
    </section>
  );
}

function GuessInput({ champs, onGuess, disabled, placeholder = "Nom du champion" }: { champs: ChampLite[]; onGuess: (name: string) => void; disabled?: boolean; placeholder?: string }) {
  const [v, setV] = useState("");
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onGuess(v.trim()); setV(""); } }}>
      <input className="input" list="fun-champs" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} disabled={disabled} autoFocus />
      <datalist id="fun-champs">{champs.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      <button className="btn-primary" disabled={disabled}>Valider</button>
    </form>
  );
}

const BLUR = [9, 5, 2];

function SilhouetteRound({ champs, seed, onDone }: { champs: ChampLite[]; seed: number; onDone: (p: number) => void }) {
  const c = useMemo(() => shuffle(champs, seed)[0]!, [champs, seed]);
  const [tries, setTries] = useState(0);
  const [result, setResult] = useState<boolean | null>(null);
  const guess = (name: string) => {
    if (sameName(name, c.name) || sameName(name, c.id)) setResult(true);
    else if (tries + 1 >= BLUR.length) setResult(false);
    else setTries((t) => t + 1);
  };
  const filter = result != null ? "none" : `grayscale(1) contrast(2.5) brightness(0.6) blur(${BLUR[tries]}px)`;
  return (
    <section className="card space-y-3" data-testid="silhouette-round">
      <div className="mx-auto w-48 overflow-hidden rounded-xl ring-1 ring-accent/30">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${CDN}/img/champion/loading/${c.id}_0.jpg`} alt="Champion à deviner" className="w-full transition-[filter] duration-700" style={{ filter }} />
      </div>
      <p className="text-center text-sm text-muted">Essai {Math.min(tries + 1, BLUR.length)}/{BLUR.length} · {BLUR.length - tries} point(s) si tu trouves maintenant</p>
      {result == null ? <GuessInput champs={champs} onGuess={guess} /> : <Next ok={result} text={`C'était ${c.name}.`} onNext={() => onDone(result ? BLUR.length - tries : 0)} />}
    </section>
  );
}

function MixRound({ champs, version, seed, onDone }: { champs: ChampLite[]; version: string; seed: number; onDone: (p: number) => void }) {
  const pair = useMemo(() => shuffle(champs, seed).slice(0, 2), [champs, seed]);
  const [found, setFound] = useState<string[]>([]);
  const [tries, setTries] = useState(0);
  const finished = found.length === 2 || tries >= 4;
  const guess = (name: string) => {
    const hit = pair.find((c) => (sameName(name, c.name) || sameName(name, c.id)) && !found.includes(c.id));
    if (hit) setFound((f) => [...f, hit.id]);
    setTries((t) => t + 1);
  };
  return (
    <section className="card space-y-3" data-testid="mix-round">
      <div className="relative mx-auto h-40 w-40 overflow-hidden rounded-xl ring-1 ring-accent/30">
        {pair.map((c, k) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={c.id} src={`${CDN}/${version}/img/champion/${c.id}.png`} alt="" className="absolute inset-0 h-full w-full" style={{ opacity: finished ? 1 : k === 0 ? 1 : 0.5, mixBlendMode: k === 0 ? "normal" : "difference", width: finished ? "50%" : "100%", left: finished ? `${k * 50}%` : 0 }} />
        ))}
      </div>
      <p className="text-center text-sm text-muted">Trouvés : {found.length}/2 · essais restants : {Math.max(0, 4 - tries)}</p>
      {!finished ? <GuessInput champs={champs} onGuess={guess} placeholder="Un des deux champions" /> : <Next ok={found.length === 2} text={`C'étaient ${pair.map((c) => c.name).join(" et ")}.`} onNext={() => onDone(found.length)} />}
    </section>
  );
}

function SpellRound({ champs, onDone }: { champs: ChampLite[]; onDone: (p: number) => void }) {
  const [data, setData] = useState<{ champion: { id: string; name: string }; spell: { name: string; key: string; image: string } } | null>(null);
  const [result, setResult] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("/api/fun/spell").then((r) => r.json()).then(setData).catch(() => {});
  }, []);
  if (!data) return <p className="text-center text-muted">Chargement…</p>;
  return (
    <section className="card space-y-3" data-testid="spell-round">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={data.spell.image} alt="Sort à deviner" className="mx-auto h-24 w-24 rounded-xl ring-1 ring-accent/30" />
      <p className="text-center text-sm text-muted">À quel champion appartient ce sort ?</p>
      {result == null ? (
        <GuessInput champs={champs} onGuess={(n) => setResult(sameName(n, data.champion.name) || sameName(n, data.champion.id))} />
      ) : (
        <Next ok={result} text={`${data.spell.name} (${data.spell.key}) de ${data.champion.name}.`} onNext={() => onDone(result ? 2 : 0)} />
      )}
    </section>
  );
}
