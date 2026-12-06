import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/ActionButton";
import { ChampIcon } from "@/components/explore/Bits";
import { ScrimForm } from "@/components/teams/ScrimForm";
import { EmptyState, PageHeader, SectionHeader, StatTile } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";
import { HttpError } from "@/server/errors";
import { ddChampions, ddVersion, findChampion } from "@/server/riot/ddragon";
import { teamScrims } from "@/server/scrims";
import type { ScrimStats } from "@/lib/riot/proStats";

export const metadata = { title: "Scrims" };
export const dynamic = "force-dynamic";

const pctLabel = (r: { pct: number; winWhen: number | null } | null) => (r ? `${r.pct} %` : "—");

export default async function ScrimsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ vs?: string }> }) {
  const user = await requirePageUser();
  const { id } = await params;
  const { vs } = await searchParams;
  let data;
  try {
    data = await teamScrims(user.id, id, { opponent: vs });
  } catch (e) {
    if (e instanceof HttpError) notFound();
    throw e;
  }
  const [team, me, all, v, champs] = await Promise.all([
    prisma.team.findUniqueOrThrow({ where: { id }, select: { name: true } }),
    prisma.teamMembership.findUniqueOrThrow({ where: { teamId_userId: { teamId: id, userId: user.id } } }),
    vs ? teamScrims(user.id, id) : Promise.resolve(data),
    ddVersion().catch(() => null),
    ddChampions().catch(() => []),
  ]);
  const { rows, summary } = data;
  const champ = (cid: string) => findChampion(champs, cid);
  const Icon = ({ c, size = 26 }: { c: string; size?: number }) => (c ? <ChampIcon version={v} file={champ(c)?.image.full} name={champ(c)?.name ?? c} size={size} /> : <span className="inline-block rounded-lg border border-dashed border-line" style={{ width: size, height: size }} />);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={`Groupe ${team.name}`} title="Scrims" subtitle="Résultats, drafts et objectifs de vos scrims. La relecture synchronisée de vos vidéos reste dans « Vidéos »."
        actions={<><Link href={`/app/teams/${id}`} className="btn-ghost">← Groupe</Link><Link href={`/app/teams/${id}/draft`} className="btn-ghost">Planificateur de draft</Link></>} />
      <ScrimForm teamId={id} opponents={all.summary.opponents.map((o) => o.name)} />

      {all.summary.opponents.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="list" aria-label="Filtrer par adversaire">
          <Link role="listitem" href={`/app/teams/${id}/scrims`} className={`rounded-full border px-3 py-1 text-xs ${!vs ? "border-accent bg-accent/20 text-white" : "border-line text-muted"}`}>Tous</Link>
          {all.summary.opponents.map((o) => (
            <Link key={o.name} role="listitem" href={`/app/teams/${id}/scrims?vs=${encodeURIComponent(o.name)}`} className={`rounded-full border px-3 py-1 text-xs ${vs === o.name ? "border-accent bg-accent/20 text-white" : "border-line text-muted"}`}>
              {o.name} <span className="opacity-60">{o.wins}-{o.games - o.wins}</span>
            </Link>
          ))}
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState icon="trophy" title="Aucun scrim" text="Ajoute votre premier scrim : résultat, draft et objectifs." />
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="scrim-summary">
            <StatTile label="Bilan" value={`${summary.wins}-${summary.games - summary.wins}`} hint={`${summary.winrate} % de victoires`} tone="accent" />
            <StatTile label="Côté bleu" value={summary.blue.winrate != null ? `${summary.blue.winrate} %` : "—"} hint={`${summary.blue.games} partie(s)`} />
            <StatTile label="Côté rouge" value={summary.red.winrate != null ? `${summary.red.winrate} %` : "—"} hint={`${summary.red.games} partie(s)`} />
            <StatTile label="Premier sang" value={pctLabel(summary.firstBlood)} hint={summary.firstBlood?.winWhen != null ? `${summary.firstBlood.winWhen} % de victoires quand on l'a` : undefined} />
            <StatTile label="Première tour" value={pctLabel(summary.firstTower)} hint={summary.firstTower?.winWhen != null ? `${summary.firstTower.winWhen} % de victoires quand on l'a` : undefined} />
            <StatTile label="Premier dragon" value={pctLabel(summary.firstDragon)} hint={`${summary.avgDragons ?? "—"} dragons/partie · ${summary.avgDuration ?? "—"} min`} />
          </section>

          <section className="grid gap-4 lg:grid-cols-3">
            {([["Nos champions", summary.ourPicks, true], ["Leurs choix contre nous", summary.theirPicks, false], ["Bannis contre nous", summary.bansAgainstUs, false]] as const).map(([title, list, wr]) => (
              <div key={title} className="card">
                <SectionHeader icon="rank" title={title} />
                <ul className="space-y-1.5">
                  {list.slice(0, 8).map((c) => (
                    <li key={c.champion} className="flex items-center gap-2 text-sm">
                      <Icon c={c.champion} size={24} />
                      <span className="flex-1">{champ(c.champion)?.name ?? c.champion}</span>
                      <span className="text-xs text-muted">{c.games}×{wr ? ` · ${c.winrate} %` : ""}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>

          <section className="space-y-2" aria-label="Historique des scrims">
            <SectionHeader icon="trophy" title="Historique" />
            {rows.map((r) => {
              const st = r.stats as ScrimStats;
              return (
                <article key={r.id} className={`card flex flex-wrap items-center gap-4 border-l-4 ${r.result === "WIN" ? "border-l-win" : "border-l-loss"}`}>
                  <div className="w-36">
                    <p className={`font-display font-bold ${r.result === "WIN" ? "text-win" : "text-loss"}`}>{r.result === "WIN" ? "Victoire" : "Défaite"}</p>
                    <p className="text-sm">vs {r.opponent}</p>
                    <p className="text-xs text-muted">{r.playedAt.toLocaleDateString("fr-FR")} · côté {r.side === "BLUE" ? "bleu" : "rouge"}{st.durationMin ? ` · ${st.durationMin} min` : ""}</p>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-1">{r.ourPicks.map((c, i) => <Icon key={i} c={c} />)}<span className="ml-2 flex gap-0.5 opacity-50 grayscale">{r.ourBans.map((c, i) => <Icon key={i} c={c} size={18} />)}</span></div>
                    <div className="flex items-center gap-1">{r.theirPicks.map((c, i) => <Icon key={i} c={c} />)}<span className="ml-2 flex gap-0.5 opacity-50 grayscale">{r.theirBans.map((c, i) => <Icon key={i} c={c} size={18} />)}</span></div>
                  </div>
                  <div className="min-w-0 flex-1 text-xs text-muted">
                    <p>
                      {[st.kills != null && st.deaths != null ? `${st.kills}-${st.deaths} kills` : null, st.dragons != null ? `${st.dragons}-${st.oppDragons ?? "?"} dragons` : null, st.towers != null ? `${st.towers}-${st.oppTowers ?? "?"} tours` : null, st.barons ? `${st.barons} nashor` : null,
                        st.firstBlood != null ? `1er sang : ${st.firstBlood ? "nous" : "eux"}` : null].filter(Boolean).join(" · ")}
                    </p>
                    {r.notes && <p className="mt-1 whitespace-pre-line text-text/80">{r.notes}</p>}
                  </div>
                  {(r.createdById === user.id || me.role === "ADMIN") && (
                    <ActionButton url={`/api/teams/${id}/scrims/${r.id}`} method="DELETE" label="Supprimer" className="text-xs text-muted hover:text-loss" confirmText="Supprimer ce scrim ?" />
                  )}
                </article>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
