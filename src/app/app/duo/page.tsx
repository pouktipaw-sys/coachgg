import Link from "next/link";
import { EmptyState, PageHeader, SectionHeader, StatTile } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { duoAnalysis, duoPartners } from "@/server/duo";

export const metadata = { title: "Coach de duo" };
export const dynamic = "force-dynamic";

export default async function DuoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePageUser();
  const sp = await searchParams;
  const partners = await duoPartners(user.id);
  const pick = sp.with && (sp.kind === "user" || sp.kind === "mate") ? { kind: sp.kind, id: sp.with } : partners[0] ? { kind: partners[0].kind, id: partners[0].id } : null;
  const data = pick ? await duoAnalysis(user.id, pick.kind as "user" | "mate", pick.id) : null;
  const r = data?.report;
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader eyebrow="Social" title="Coach de duo" subtitle="Vos parties jouées dans la même équipe : ce qui marche à deux, et vos erreurs de synchronisation." />
      {partners.length === 0 ? (
        <EmptyState icon="friends" title="Aucune partie en duo trouvée" text="Ajoute un ami CoachGG ou suis un coéquipier par son Riot ID, puis jouez ensemble : vos parties communes apparaîtront ici." action={{ href: "/app/teammates", label: "Suivre un coéquipier" }} />
      ) : (
        <>
          <nav className="flex flex-wrap gap-2" aria-label="Partenaire">
            {partners.map((p) => (
              <Link key={`${p.kind}:${p.id}`} href={`/app/duo?kind=${p.kind}&with=${p.id}`} className={`badge ${pick?.id === p.id ? "border-accent/60 bg-accent/15 text-accent-2" : "border-line text-muted"}`}>
                {p.name} · {p.shared} partie(s)
              </Link>
            ))}
          </nav>
          {r && data && (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <StatTile label="Parties ensemble" value={r.games} />
                <StatTile label="Victoires" value={r.winrate == null ? "—" : `${r.winrate} %`} tone={r.winrate != null && r.winrate >= 50 ? "win" : "loss"} />
                <StatTile label="Éliminations à deux" value={r.analysed ? String(Math.round((r.jointKills / r.analysed) * 10) / 10).replace(".", ",") : "—"} hint="par partie" />
                <StatTile label="Morts à deux" value={r.analysed ? String(Math.round((r.doubleDeaths / r.analysed) * 10) / 10).replace(".", ",") : "—"} hint="par partie, à moins de 10 s" tone="warn" />
              </div>
              <section className="card" data-testid="duo-advice">
                <SectionHeader icon="coach" title={`Conseils pour toi et ${data.partner}`} sub={`${r.analysed} partie(s) analysée(s) avec la timeline Riot`} />
                <ul className="list-disc space-y-1 pl-5">{r.advice.map((a) => <li key={a}>{a}</li>)}</ul>
              </section>
              <section className="card">
                <SectionHeader icon="sword" title="Vos duos de champions" />
                <ul className="space-y-1 text-sm">
                  {r.bestPairs.map((p) => (
                    <li key={p.champions} className="flex justify-between"><span>{p.champions}</span><span className="text-muted">{p.games} partie(s) · {Math.round((p.wins / p.games) * 100)} %</span></li>
                  ))}
                </ul>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
