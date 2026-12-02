import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { LpChart, ROLE_LABELS, Sparkline } from "@/components/stats";
import { prisma } from "@/server/db";
import { ladderPoints, ladderTicks, lpDeltas } from "@/lib/riot/ladder";
import { tierLabel } from "@/components/explore/Bits";
import { requirePageUser } from "@/server/auth/page";
import { impactProfile, progressProfile, reviewSummary, weeklyReview } from "@/server/progress";
import { RadarChart } from "@/components/RadarChart";
import { IMPACT_LABELS, type ImpactKind } from "@/lib/impact";
import { CURRENT_SCORE_CONFIG } from "@/lib/scoring/config";
import { compareWeeks, seasonStart, seasonWeeks } from "@/lib/season";

export const metadata = { title: "Progression" };

const SHORT: Record<string, string> = { resources: "Farm", participation: "Participation", damage: "Dégâts", risk: "Survie", vision: "Vision", objectives: "Objectifs" };

export default async function ProgressPage() {
  const user = await requirePageUser();
  const [p, week, impact, identity] = await Promise.all([
    progressProfile(user.id), weeklyReview(user.id), impactProfile(user.id),
    prisma.gameIdentity.findFirst({ where: { userId: user.id, isPrimary: true }, include: { rankSnapshots: { orderBy: { at: "asc" }, take: 500 } } }),
  ]);
  // Suivi des LP : relevés du compte principal, par file (solo/duo, flexible).
  const lpQueues = ["RANKED_SOLO_5x5", "RANKED_FLEX_SR"].map((q) => {
    const snaps = (identity?.rankSnapshots ?? []).filter((x) => x.queue === q);
    const points = snaps.map((x) => ({ at: x.at.toISOString(), value: ladderPoints(x.tier, x.division, x.lp), label: `${tierLabel(x)} · ${x.lp} PL` }));
    const vals = points.map((x) => x.value);
    const deltas = lpDeltas(snaps);
    return { queue: q, label: q === "RANKED_SOLO_5x5" ? "Classée solo/duo" : "Classée flexible", snaps, points, ticks: vals.length ? ladderTicks(Math.min(...vals), Math.max(...vals)) : [], deltas };
  }).filter((x) => x.snaps.length);
  // Saison : parties classées depuis le début de la saison, semaine par semaine.
  const ranked = await prisma.matchParticipant.findMany({
    where: { userId: user.id, match: { isDemo: false, gameMode: { in: ["RANKED_SOLO", "RANKED_FLEX"] }, gameStartAt: { gte: seasonStart() } } },
    include: { statistics: { select: { deaths: true, creepScore: true } }, match: { select: { gameStartAt: true, durationSec: true } }, scores: { where: { scoreVersionId: CURRENT_SCORE_CONFIG.version }, select: { overall: true } } },
    take: 2000,
  });
  const weeks = seasonWeeks(
    ranked.map((r) => ({ date: r.match.gameStartAt!, win: r.win, champion: r.championName, role: r.role, deaths: r.statistics?.deaths ?? null, csMin: r.statistics?.creepScore != null ? r.statistics.creepScore / (r.match.durationSec / 60) : null, score: r.scores[0]?.overall ?? null })),
    (identity?.rankSnapshots ?? []).filter((x) => x.queue === "RANKED_SOLO_5x5"),
  );
  const seasonCompare = compareWeeks(weeks);
  if (p.total === 0)
    return (
      <div>
        <PageHeader eyebrow="Performance" title="Progression" />
        <EmptyState title="Pas encore de partie notée" text="Ajoutez des matchs pour suivre vos forces, vos difficultés et vos tendances." action={{ href: "/app/matches/new", label: "Ajouter un match" }} />
      </div>
    );
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Performance"
        title="Progression"
        subtitle={`${p.total} partie(s) notée(s) · formule ${CURRENT_SCORE_CONFIG.version} (expérimentale) · comparaison à votre propre historique`}
        actions={<Link href="/app/coach" className="btn-ghost">Demander au coach</Link>}
      />

      <section className="card space-y-4" data-testid="lp-tracking">
        <h2 className="h2">Suivi des LP</h2>
        {lpQueues.length === 0 ? (
          <p className="text-sm text-muted">Aucun relevé de rang pour l&apos;instant. Ton rang est relevé à chaque actualisation (Paramètres → Comptes Riot, ou synchronisation de tes parties).</p>
        ) : (
          lpQueues.map((q) => {
            const last = q.snaps.at(-1)!;
            const total = q.deltas.reduce((a, d) => a + d.delta, 0);
            return (
              <div key={q.queue}>
                <p className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span><span className="text-muted">{q.label} :</span> <span className="font-display font-semibold">{tierLabel(last)} · {last.lp} PL</span></span>
                  {q.deltas.length > 0 && <span className={`font-display tabular-nums ${total >= 0 ? "text-win" : "text-loss"}`}>{total >= 0 ? "+" : "−"}{Math.abs(total)} PL depuis le {new Date(q.snaps[0]!.at).toLocaleDateString("fr-FR")}</span>}
                </p>
                <LpChart points={q.points} ticks={q.ticks} />
              </div>
            );
          })
        )}
      </section>

      <section className="card space-y-3" data-testid="season">
        <h2 className="h2">Ta saison, semaine par semaine</h2>
        {weeks.length === 0 ? (
          <p className="text-sm text-muted">Aucune partie classée depuis le début de la saison ({seasonStart().toLocaleDateString("fr-FR")}).</p>
        ) : (
          <>
            <div className="flex h-28 items-end gap-1" role="list" aria-label="Semaines de la saison">
              {weeks.map((w) => {
                const max = Math.max(...weeks.map((x) => x.games));
                return (
                  <div key={w.start.toISOString()} role="listitem" className="group flex flex-1 flex-col items-center justify-end gap-1" title={`Semaine du ${w.start.toLocaleDateString("fr-FR")} : ${w.games} parties, ${w.winrate} % de victoires${w.lpDelta != null ? `, ${w.lpDelta >= 0 ? "+" : ""}${w.lpDelta} PL` : ""}`}>
                    <span className={`text-[9px] tabular-nums ${w.lpDelta == null ? "text-muted" : w.lpDelta >= 0 ? "text-win" : "text-loss"}`}>{w.lpDelta == null ? "" : `${w.lpDelta >= 0 ? "+" : ""}${w.lpDelta}`}</span>
                    <span className="w-full rounded-t" style={{ height: `${(w.games / max) * 70}%`, background: `linear-gradient(to top, rgb(52 211 153 / ${w.winrate / 100}), rgb(248 113 113 / ${1 - w.winrate / 100}))` }} />
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-muted">Hauteur = nombre de parties classées ; couleur = taux de victoire (vert : beaucoup de victoires) ; chiffre = PL gagnés ou perdus dans la semaine (si ton rang a été relevé).</p>
            {seasonCompare && (
              <div className="grid gap-3 md:grid-cols-[auto_1fr]">
                <div className="space-y-1 text-sm">
                  <p><span className="text-win">▲ Meilleure semaine</span> : {seasonCompare.best.start.toLocaleDateString("fr-FR")} — {seasonCompare.best.wins}V/{seasonCompare.best.games - seasonCompare.best.wins}D{seasonCompare.best.lpDelta != null ? `, ${seasonCompare.best.lpDelta >= 0 ? "+" : ""}${seasonCompare.best.lpDelta} PL` : ""}</p>
                  <p><span className="text-loss">▼ Pire semaine</span> : {seasonCompare.worst.start.toLocaleDateString("fr-FR")} — {seasonCompare.worst.wins}V/{seasonCompare.worst.games - seasonCompare.worst.wins}D{seasonCompare.worst.lpDelta != null ? `, ${seasonCompare.worst.lpDelta >= 0 ? "+" : ""}${seasonCompare.worst.lpDelta} PL` : ""}</p>
                </div>
                <div>
                  <p className="label">Ce qui a changé entre les deux</p>
                  {seasonCompare.changes.length ? <ul className="space-y-1 text-sm">{seasonCompare.changes.map((c, i) => <li key={i}>• {c}</li>)}</ul> : <p className="text-sm text-muted">Pas de différence nette dans tes habitudes : l&apos;écart vient sans doute d&apos;ailleurs (adversaires, coéquipiers, forme).</p>}
                  <p className="mt-1 text-[11px] text-muted">Des constats, pas des causes certaines.</p>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section className="card" data-testid="weekly-review">
        <h2 className="h2">Bilan des 7 derniers jours</h2>
        {week ? <p className="mt-2 text-sm">{reviewSummary(week)}.</p> : <p className="mt-2 text-sm text-muted">Aucune activité cette semaine.</p>}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-3" data-testid="impact">
          <h2 className="h2">Porteur ou porté ?</h2>
          <p className={`text-lg font-semibold ${impact.verdict.kind === "CARRY" ? "text-win" : impact.verdict.kind === "CARRIED" ? "text-warn" : ""}`} data-testid="impact-verdict">
            {impact.verdict.title}
          </p>
          <p className="text-sm">{impact.verdict.detail}</p>
          {impact.n > 0 && (
            <ul className="grid grid-cols-2 gap-2 text-sm">
              {(Object.keys(IMPACT_LABELS) as ImpactKind[]).map((k) => (
                <li key={k} className="rounded-lg bg-panel-2 px-3 py-2">
                  <span className="font-mono text-lg">{impact.counts[k]}</span> <span className="text-xs text-muted">{IMPACT_LABELS[k]}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted">
            Sur tes {impact.n} dernières parties où au moins 2 coéquipiers sont notés : ta note CoachGG comparée à leur moyenne (écart d&apos;1 point ou plus = différence nette).
            {impact.mvpVotes > 0 && ` Tes coéquipiers t'ont aussi donné ${impact.mvpVotes} vote(s) MVP.`}
          </p>
        </section>
        <section className="card">
          <h2 className="h2">Profil de joueur</h2>
          <RadarChart
            axes={p.trends.map((t) => ({ key: t.key, label: SHORT[t.key] ?? t.label, now: t.avg, before: t.previous }))}
          />
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <h2 className="h2">Historique des notes</h2>
          <div className="mt-3"><Sparkline values={p.history} height={90} /></div>
        </section>
        <section className="card space-y-3">
          <div>
            <h2 className="h2">Forces</h2>
            {p.strengths.length ? (
              <ul className="mt-1 text-sm">{p.strengths.map((s) => <li key={s.key} className="text-win">• <span className="text-text">{s.label} — {s.avg}/10</span></li>)}</ul>
            ) : <p className="text-sm text-muted">Aucune dimension durablement ≥ 7/10.</p>}
          </div>
          <div>
            <h2 className="h2">Difficultés</h2>
            {p.weaknesses.length ? (
              <ul className="mt-1 text-sm">{p.weaknesses.map((s) => <li key={s.key} className="text-warn">• <span className="text-text">{s.label} — {s.avg}/10</span></li>)}</ul>
            ) : <p className="text-sm text-muted">Aucune dimension durablement ≤ 5/10.</p>}
          </div>
        </section>
      </div>

      <section className="card overflow-x-auto">
        <h2 className="h2">Tendances par dimension</h2>
        <table className="mt-2 w-full min-w-[520px] text-sm">
          <thead className="text-left text-xs uppercase text-muted"><tr><th className="py-1">Dimension</th><th>10 dernières</th><th>10 précédentes</th><th>Évolution</th><th>Parties</th></tr></thead>
          <tbody className="divide-y divide-line">
            {p.trends.map((t) => (
              <tr key={t.key}>
                <td className="py-1.5">{t.label}</td>
                <td className="font-mono">{t.avg}</td>
                <td className="font-mono">{t.previous ?? "—"}</td>
                <td className={t.delta == null ? "text-xs text-muted" : `font-mono ${t.delta >= 0.5 ? "text-win" : t.delta <= -0.5 ? "text-warn" : ""}`}>
                  {t.delta == null ? "historique insuffisant" : `${t.delta >= 0 ? "+" : ""}${t.delta}`}
                </td>
                <td>{t.n}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card overflow-x-auto">
          <h2 className="h2">Par rôle</h2>
          <table className="mt-2 w-full text-sm">
            <thead className="text-left text-xs uppercase text-muted"><tr><th className="py-1">Rôle</th><th>Parties</th><th>Note moy.</th><th>Victoires</th></tr></thead>
            <tbody className="divide-y divide-line">
              {p.byRole.map((r) => <tr key={r.key}><td className="py-1.5">{ROLE_LABELS[r.key] ?? "Inconnu"}</td><td>{r.n}</td><td className="font-mono">{r.avgScore}</td><td>{r.winrate} %</td></tr>)}
            </tbody>
          </table>
        </section>
        <section className="card overflow-x-auto">
          <h2 className="h2">Par champion</h2>
          <table className="mt-2 w-full text-sm">
            <thead className="text-left text-xs uppercase text-muted"><tr><th className="py-1">Champion</th><th>Parties</th><th>Note moy.</th><th>Victoires</th></tr></thead>
            <tbody className="divide-y divide-line">
              {p.byChampion.map((r) => <tr key={r.key}><td className="py-1.5">{r.key}</td><td>{r.n}</td><td className="font-mono">{r.avgScore}</td><td>{r.winrate} %</td></tr>)}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted">Sur peu de parties, ces moyennes varient beaucoup : interprétez-les avec prudence.</p>
        </section>
      </div>

      <section className="card">
        <h2 className="h2">Objectifs accomplis ({p.goalsAchieved.length})</h2>
        {p.goalsAchieved.length ? (
          <ul className="mt-2 list-disc pl-5 text-sm">{p.goalsAchieved.map((g) => <li key={g.id}>{g.title}{g.review ? ` — ${g.review}` : ""}</li>)}</ul>
        ) : <p className="mt-2 text-sm text-muted">Aucun pour l&apos;instant. <Link className="underline" href="/app/goals">Voir mes objectifs</Link>.</p>}
        <p className="mt-2 text-xs text-muted">{p.momentsCount} moment(s) de coaching publiés sur vos vidéos.</p>
      </section>
    </div>
  );
}
