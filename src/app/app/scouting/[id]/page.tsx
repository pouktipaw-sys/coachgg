import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/ActionButton";
import { ChampIcon, RankBadge, ROLE_FR, Winrate } from "@/components/explore/Bits";
import { Heatmap } from "@/components/scouting/Heatmap";
import { PageHeader, SectionHeader, formatDate } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { HttpError } from "@/server/errors";
import { RANKED_QUEUES } from "@/server/riot/client";
import { ddChampions, ddVersion, findChampion } from "@/server/riot/ddragon";
import { getScoutReport, type ScoutPlayer } from "@/server/scouting";

export const metadata = { title: "Rapport de scouting" };
export const dynamic = "force-dynamic";

const n1 = (x: number | null | undefined) => (x == null ? "—" : String(x).replace(".", ","));
const mmss = (s: number | null) => (s == null ? "—" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
const LANE = { TOP: "Haut", MID: "Milieu", BOT: "Bas" } as const;

export default async function ScoutReportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  const { id } = await params;
  let r;
  try {
    r = await getScoutReport(user.id, id);
  } catch (e) {
    if (e instanceof HttpError) notFound();
    throw e;
  }
  const [v, champs] = await Promise.all([ddVersion().catch(() => null), ddChampions().catch(() => [])]);
  const icon = (name: string) => findChampion(champs, name)?.image.full;
  const nm = (name: string) => findChampion(champs, name)?.name ?? name; // « LeeSin » → « Lee Sin »
  const players = r.data.players;
  const jungler = players.find((p) => p.jungle && p.mainRole === "JUNGLE") ?? players.find((p) => p.jungle);

  return (
    <div className="space-y-6">
      <Link href="/app/scouting" className="text-sm text-accent-2 hover:underline">← Tous les rapports</Link>
      <PageHeader
        eyebrow={`Scouting · ${r.platform}${r.team ? ` · groupe ${r.team.name}` : ""}`}
        title={r.name}
        subtitle={`Rapport du ${formatDate(r.createdAt)} — ${players.length} joueur(s), jusqu'à 15 dernières parties sur la Faille par joueur.`}
        actions={r.userId === user.id ? <ActionButton url={`/api/scouting/${r.id}`} method="DELETE" label="Supprimer" className="btn-ghost text-xs" confirmText="Supprimer ce rapport ?" redirectTo="/app/scouting" /> : null}
      />

      {r.data.threats.length > 0 && (
        <section className="card-glow">
          <SectionHeader icon="flame" title="Menaces et bannissements conseillés" sub="Champions de confort : souvent joués et gagnants." />
          <ul className="flex flex-wrap gap-3" data-testid="scout-threats">
            {r.data.threats.map((t) => (
              <li key={`${t.player}:${t.champion}`} className="flex items-center gap-2 rounded-xl border border-loss/40 bg-loss/5 px-3 py-2">
                <ChampIcon version={v} file={icon(t.champion)} name={t.champion} size={36} />
                <div className="text-xs">
                  <p className="text-sm font-semibold">{nm(t.champion)}</p>
                  <p className="text-muted">{t.player.split("#")[0]} · {t.games} parties · {t.winrate} %</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {jungler?.jungle && (
        <section className="card" data-testid="scout-jungle">
          <SectionHeader icon="map" title={`Habitudes du jungler — ${jungler.riotId}`} sub={`${jungler.jungle.games} partie(s) en jungle analysée(s) minute par minute. Tendances, pas certitudes.`} />
          <div className="grid gap-5 lg:grid-cols-[auto_1fr]">
            {v && <Heatmap points={jungler.jungle.heat} version={v} label="Positions du jungler de la 1re à la 8e minute" />}
            <div className="space-y-4">
              <ul className="space-y-1 text-sm">{jungler.jungle.summary.map((s, i) => <li key={i}>• {s}</li>)}</ul>
              <div className="grid gap-3 sm:grid-cols-3">
                <Bars title="Camp de départ" rows={[["Buff bleu", jungler.jungle.startBuff.BLUE], ["Buff rouge", jungler.jungle.startBuff.RED]]} />
                <Bars title={`1er gank (moy. ${mmss(jungler.jungle.avgFirstGankSec)})`} rows={(Object.keys(LANE) as (keyof typeof LANE)[]).map((k) => [LANE[k], jungler.jungle!.gankLane[k]])} />
                <Bars title="1re apparition en voie" rows={(Object.keys(LANE) as (keyof typeof LANE)[]).map((k) => [LANE[k], jungler.jungle!.visitLane[k]])} />
              </div>
              {jungler.jungle.gankSuccess != null && (
                <p className="text-xs text-muted">Premiers ganks réussis : {jungler.jungle.gankSuccess} % ({jungler.jungle.gankGames} partie(s) avec un kill en voie avant 10 min).</p>
              )}
            </div>
          </div>
        </section>
      )}

      <section className="grid gap-4 xl:grid-cols-2">
        {players.map((p) => <PlayerCard key={p.riotId} p={p} v={v} icon={icon} nm={nm} />)}
      </section>
      <p className="text-xs text-muted">Données publiques de l&apos;API Riot. Les positions de la timeline sont relevées une fois par minute : la carte de chaleur et les habitudes sont des tendances.</p>
    </div>
  );
}

function Bars({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <div className="rounded-xl border border-line/70 bg-panel-2/50 p-3">
      <p className="label">{title}</p>
      <ul className="space-y-1.5">
        {rows.map(([label, v]) => (
          <li key={label} className="text-xs">
            <div className="flex justify-between"><span>{label}</span><span className="font-semibold">{v} %</span></div>
            <div className="mt-0.5 h-1.5 rounded-full bg-white/5"><div className="h-full rounded-full bg-gradient-to-r from-accent to-magenta" style={{ width: `${v}%` }} /></div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PlayerCard({ p, v, icon, nm }: { p: ScoutPlayer; v: string | null; icon: (n: string) => string | undefined; nm: (n: string) => string }) {
  if (p.error)
    return (
      <article className="card border-warn/40">
        <p className="font-medium">{p.riotId}</p>
        <p className="text-sm text-warn">{p.error}</p>
      </article>
    );
  const solo = p.rank?.find((x) => x.queue === "RANKED_SOLO_5x5") ?? p.rank?.[0];
  return (
    <article className="card space-y-3" data-testid="scout-player">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href={`/app/players?q=${encodeURIComponent(p.riotId)}`} className="font-display text-lg font-bold hover:underline">{p.riotId}</Link>
          <p className="text-xs text-muted">
            Rôle principal : {p.mainRole ? ROLE_FR[p.mainRole] ?? p.mainRole : "inconnu"}
            {p.roles && p.roles.length > 1 ? ` · aussi ${p.roles.slice(1, 3).map((r) => `${ROLE_FR[r.name] ?? r.name} (${r.games})`).join(", ")}` : ""}
          </p>
        </div>
        <RankBadge r={solo ? { ...solo, label: RANKED_QUEUES[solo.queue] ?? "" } : null} />
      </div>
      <div className="flex flex-wrap items-center gap-1" aria-label="Forme récente (de la plus récente à la plus ancienne)">
        {(p.form ?? []).map((f, i) => (
          <span key={i} title={`${nm(f.champion)} · ${f.kda}`} className={`grid h-6 w-6 place-items-center rounded text-[10px] font-bold ${f.win ? "bg-win/20 text-win" : "bg-loss/20 text-loss"}`}>{f.win ? "V" : "D"}</span>
        ))}
        {p.summary && <span className="ml-2 text-xs text-muted">{p.summary.games} parties · {p.summary.winrate ?? "—"} % · KDA {n1(p.summary.kda)} · {n1(p.summary.csMin)} CS/min</span>}
      </div>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {(p.champions ?? []).map((c) => (
          <li key={c.name} className="flex items-center gap-2 rounded-lg border border-line/60 bg-panel-2/40 p-2">
            <ChampIcon version={v} file={icon(c.name)} name={nm(c.name)} size={32} />
            <div className="min-w-0 text-xs">
              <p className="truncate font-medium">{nm(c.name)}</p>
              <Winrate wr={c.winrate} games={c.games} />
            </div>
          </li>
        ))}
      </ul>
    </article>
  );
}
