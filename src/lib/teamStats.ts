// Statistiques d'équipe sur les parties communes (fonction pure, testée) : premiers objectifs, contrôle des dragons,
// larves, hérauts et nashors, morts avant 15 min, vision, durée, et taux de victoire selon ces faits.
import type { CompactTimeline } from "./riot/timelineFacts";

export type TeamGame = { ourSide: number; win: boolean; durationSec: number; ct: CompactTimeline | null; vision: number | null; present: number };

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);
const avg = (v: number[]) => (v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null);

/** Premier objectif d'un type (ou premier sang) : true si c'est nous, false si eux, null si inconnu ou absent. */
function firstOf(g: TeamGame, kind: "DRAGON" | "TOWER" | "HERALD" | "GRUBS" | "BARON" | "BLOOD"): boolean | null {
  if (!g.ct) return null;
  if (kind === "BLOOD") {
    const k = [...g.ct.kills].sort((a, b) => a.t - b.t)[0];
    if (!k) return null;
    const team = g.ct.participants.find((p) => p.pid === k.killer)?.teamId ?? (g.ct.participants.find((p) => p.pid === k.victim)?.teamId === 100 ? 200 : 100);
    return team === g.ourSide;
  }
  const o = g.ct.objectives.filter((x) => x.kind === kind).sort((a, b) => a.t - b.t)[0];
  return o ? o.team === g.ourSide : null;
}

const count = (g: TeamGame, kind: string, ours: boolean) => (g.ct ? g.ct.objectives.filter((o) => o.kind === kind && (o.team === g.ourSide) === ours).length : 0);

export function teamObjectiveStats(games: TeamGame[]) {
  const withTl = games.filter((g) => g.ct);
  const rate = (kind: Parameters<typeof firstOf>[1]) => {
    const known = withTl.map((g) => ({ g, f: firstOf(g, kind) })).filter((x) => x.f != null);
    const got = known.filter((x) => x.f);
    return { pct: pct(got.length, known.length), winWhen: pct(got.filter((x) => x.g.win).length, got.length), winWhenNot: pct(known.filter((x) => !x.f && x.g.win).length, known.length - got.length), games: known.length };
  };
  const deathsBefore15 = withTl.map((g) => {
    const ours = new Set(g.ct!.participants.filter((p) => p.teamId === g.ourSide).map((p) => p.pid));
    return g.ct!.kills.filter((k) => k.t <= 15 * 60_000 && ours.has(k.victim)).length;
  });
  const per = (kind: string, ours: boolean) => avg(withTl.map((g) => count(g, kind, ours)));
  const bySize = new Map<number, { games: number; wins: number }>();
  for (const g of games) {
    const s = bySize.get(g.present) ?? { games: 0, wins: 0 };
    s.games++;
    if (g.win) s.wins++;
    bySize.set(g.present, s);
  }
  const insights: string[] = [];
  const fd = rate("DRAGON");
  if (fd.pct != null && fd.winWhen != null && fd.winWhenNot != null && fd.games >= 4 && fd.winWhen - fd.winWhenNot >= 20)
    insights.push(`Le premier dragon pèse lourd : ${fd.winWhen} % de victoires quand vous l'avez, ${fd.winWhenNot} % sinon.`);
  const fb = rate("BLOOD");
  if (fb.pct != null && fb.games >= 4 && fb.pct <= 35) insights.push(`Vous concédez souvent le premier sang (${100 - fb.pct} % des parties) : attention aux invasions et aux niveaux 2.`);
  const d15 = avg(deathsBefore15);
  if (d15 != null && d15 >= 6) insights.push(`${String(d15).replace(".", ",")} morts avant 15 min par partie : le début de partie coûte cher.`);
  const drag = per("DRAGON", true);
  const dragOpp = per("DRAGON", false);
  if (drag != null && dragOpp != null && dragOpp - drag >= 1) insights.push(`Contrôle des dragons à revoir : ${String(drag).replace(".", ",")} pris contre ${String(dragOpp).replace(".", ",")} concédés par partie.`);
  return {
    games: games.length,
    withTimeline: withTl.length,
    winrate: pct(games.filter((g) => g.win).length, games.length),
    first: { blood: fb, dragon: fd, tower: rate("TOWER"), herald: rate("HERALD"), grubs: rate("GRUBS") },
    perGame: { dragons: drag, dragonsAgainst: dragOpp, barons: per("BARON", true), baronsAgainst: per("BARON", false), towers: per("TOWER", true), towersAgainst: per("TOWER", false), grubs: per("GRUBS", true) },
    deathsBefore15: d15,
    visionPerMin: avg(games.filter((g) => g.vision != null).map((g) => g.vision! / (g.durationSec / 60))),
    durationMin: avg(games.map((g) => g.durationSec / 60)),
    bySize: [...bySize.entries()].sort((a, b) => a[0] - b[0]).map(([n, s]) => ({ present: n, ...s, winrate: pct(s.wins, s.games) })),
    insights,
  };
}
