import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, PageHeader, SectionHeader } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { HttpError } from "@/server/errors";
import { schoolRoster } from "@/server/school";
import { SUCCESSES_TO_COMPLETE } from "@/lib/training";

export const metadata = { title: "Espace coach" };
export const dynamic = "force-dynamic";

const n1 = (x: number | null) => (x == null ? "—" : String(x).replace(".", ","));

export default async function SchoolPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  const { id } = await params;
  let data;
  try {
    data = await schoolRoster(user.id, id);
  } catch (e) {
    if (e instanceof HttpError && (e.status === 404 || e.status === 403)) notFound();
    throw e;
  }
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Espace école / coach"
        title={data.team}
        subtitle="Suivi de chaque joueur : forme de la semaine, défis, tilt, régularité. Réservé aux administrateurs du groupe."
        actions={<Link href={`/app/teams/${id}`} className="btn-ghost">← Groupe</Link>}
      />
      <section className="card" data-testid="school-alerts">
        <SectionHeader icon="bell" title="Points d'attention" />
        {data.alerts.length ? <ul className="list-disc space-y-1 pl-5">{data.alerts.map((a) => <li key={a}>{a}</li>)}</ul> : <p className="text-sm text-muted">Rien à signaler cette semaine.</p>}
      </section>
      <section className="card overflow-x-auto" data-testid="school-roster">
        <SectionHeader icon="teams" title="Joueurs" sub="Semaine en cours (depuis lundi) ; morts : moyenne des 10 dernières parties" />
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-left text-xs text-muted">
            <tr><th className="py-2">Joueur</th><th>Parties</th><th>Victoires</th><th>Note</th><th>Évolution</th><th>Morts</th><th>Défis</th><th>Forme</th></tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.userId} className="border-t border-white/5 align-top">
                <td className="py-2">{r.name} {r.role === "ADMIN" && <Badge>Coach</Badge>}</td>
                {!r.shared ? (
                  <td colSpan={7} className="py-2 text-muted">Statistiques non partagées avec les groupes (réglage du joueur).</td>
                ) : (
                  <>
                    <td>{r.gamesWeek}</td>
                    <td>{r.winrateWeek == null ? "—" : `${r.winrateWeek} %`}</td>
                    <td>{n1(r.scoreWeek)}</td>
                    <td className={r.delta == null ? "text-muted" : r.delta >= 0 ? "text-win" : "text-loss"}>{r.delta == null ? "—" : `${r.delta >= 0 ? "+" : ""}${n1(r.delta)}`}</td>
                    <td>{n1(r.deathsAvg)}</td>
                    <td>{r.exercises.length ? r.exercises.map((e) => <div key={e.title} className="text-xs">{e.done ? "✅" : `${e.successes}/${SUCCESSES_TO_COMPLETE}`} {e.title}</div>) : <span className="text-muted">—</span>}</td>
                    <td>{r.tilt === "pause" ? <Badge tone="bad">Pause</Badge> : r.tilt === "attention" ? <Badge tone="warn">Attention</Badge> : r.tilt === "ok" ? <Badge tone="ok">En session</Badge> : <span className="text-muted">—</span>}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="text-xs text-muted">Pour fixer un objectif à toute l&apos;équipe, utilise les objectifs collectifs du groupe. Les vidéos des joueurs restent privées tant qu&apos;ils ne les partagent pas.</p>
    </div>
  );
}
