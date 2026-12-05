// Coach de duo : analyse des parties jouées ensemble (même équipe), à partir de la timeline Riot.
// Actions communes, morts à deux, morts loin de l'autre, distance moyenne en début de partie. Fonctions pures.
import { type CompactTimeline, dist, isDeadAt, positionAt } from "@/lib/riot/timelineFacts";

export type DuoGame = { win: boolean; timeline: CompactTimeline | null; puuidA: string; puuidB: string; championA: string; championB: string; roleA: string | null; roleB: string | null };

export type DuoReport = {
  games: number;
  wins: number;
  winrate: number | null;
  analysed: number; // parties avec timeline
  jointKills: number; // éliminations où vous êtes tous les deux impliqués
  doubleDeaths: number; // morts à moins de 10 s d'écart
  farDeathsA: number; // A meurt pendant que B est loin (> 5 000 unités) et en vie
  farDeathsB: number;
  earlyDistance: number | null; // distance moyenne entre vous de 2 à 14 min (unités)
  bestPairs: { champions: string; games: number; wins: number }[];
  advice: string[];
};

const FAR = 5000;

export function duoReport(games: DuoGame[], names: { a: string; b: string }): DuoReport {
  let jointKills = 0;
  let doubleDeaths = 0;
  let farA = 0;
  let farB = 0;
  let analysed = 0;
  const dists: number[] = [];
  let bothBotLane = 0;
  for (const g of games) {
    const tl = g.timeline;
    const a = tl?.participants.find((p) => p.puuid === g.puuidA);
    const b = tl?.participants.find((p) => p.puuid === g.puuidB);
    if (!tl || !a || !b) continue;
    analysed++;
    if (["BOTTOM", "UTILITY"].includes(g.roleA ?? "") && ["BOTTOM", "UTILITY"].includes(g.roleB ?? "")) bothBotLane++;
    const inv = (k: CompactTimeline["kills"][number], pid: number) => k.killer === pid || k.assists.includes(pid);
    jointKills += tl.kills.filter((k) => inv(k, a.pid) && inv(k, b.pid)).length;
    const deathsA = tl.kills.filter((k) => k.victim === a.pid);
    const deathsB = tl.kills.filter((k) => k.victim === b.pid);
    doubleDeaths += deathsA.filter((da) => deathsB.some((db) => Math.abs(db.t - da.t) <= 10_000)).length;
    const far = (death: CompactTimeline["kills"][number], other: number) => {
      if (isDeadAt(tl, other, death.t)) return false;
      const p = positionAt(tl, other, death.t);
      return !!p && dist(p, death.pos) > FAR;
    };
    farA += deathsA.filter((d) => far(d, b.pid)).length;
    farB += deathsB.filter((d) => far(d, a.pid)).length;
    for (const f of tl.frames) {
      if (f.t < 120_000 || f.t > 840_000) continue;
      const pa = f.pos[String(a.pid)];
      const pb = f.pos[String(b.pid)];
      if (pa && pb) dists.push(dist(pa, pb));
    }
  }
  const wins = games.filter((g) => g.win).length;
  const pairs = new Map<string, { games: number; wins: number }>();
  for (const g of games) {
    const k = `${g.championA} + ${g.championB}`;
    const cur = pairs.get(k) ?? { games: 0, wins: 0 };
    pairs.set(k, { games: cur.games + 1, wins: cur.wins + (g.win ? 1 : 0) });
  }
  const earlyDistance = dists.length ? Math.round(dists.reduce((s, x) => s + x, 0) / dists.length) : null;
  const r: DuoReport = {
    games: games.length,
    wins,
    winrate: games.length ? Math.round((wins / games.length) * 100) : null,
    analysed,
    jointKills,
    doubleDeaths,
    farDeathsA: farA,
    farDeathsB: farB,
    earlyDistance,
    bestPairs: [...pairs.entries()].map(([champions, v]) => ({ champions, ...v })).sort((x, y) => y.games - x.games || y.wins - x.wins).slice(0, 5),
    advice: [],
  };
  r.advice = duoAdvice(r, names, bothBotLane >= Math.max(1, analysed / 2));
  return r;
}

export function duoAdvice(r: DuoReport, names: { a: string; b: string }, botLane: boolean): string[] {
  const out: string[] = [];
  if (!r.analysed) return ["Pas encore de timeline pour vos parties communes : importez-en quelques-unes avec la clé Riot."];
  const per = (n: number) => String(Math.round((n / r.analysed) * 10) / 10).replace(".", ",");
  if (r.doubleDeaths / r.analysed >= 1) out.push(`Vous mourez souvent ensemble (${per(r.doubleDeaths)} fois par partie) : quand l'un est engagé dans un mauvais combat, l'autre doit couvrir de loin plutôt que suivre.`);
  if (r.farDeathsA / r.analysed >= 1.5) out.push(`${names.a} meurt souvent loin de ${names.b} (${per(r.farDeathsA)} par partie) : prévenez-vous avant de partir seul.`);
  if (r.farDeathsB / r.analysed >= 1.5) out.push(`${names.b} meurt souvent loin de ${names.a} (${per(r.farDeathsB)} par partie) : prévenez-vous avant de partir seul.`);
  if (botLane && r.earlyDistance != null && r.earlyDistance > 2500) out.push(`En voie du bas, vous êtes en moyenne à ${r.earlyDistance.toLocaleString("fr-FR")} unités l'un de l'autre avant 14 min : restez plus proches pour échanger à deux.`);
  if (r.jointKills / r.analysed >= 3) out.push(`Point fort : ${per(r.jointKills)} éliminations ensemble par partie, votre coordination marche.`);
  else out.push("Cherchez plus d'actions à deux : appelez vos sorts de contrôle et suivez l'engagement de l'autre.");
  return out;
}
