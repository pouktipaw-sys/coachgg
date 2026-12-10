import Link from "next/link";
import { env } from "@/lib/env";
import { EmptyState, IntegrationNotice, PageHeader, SectionHeader, formatDate } from "@/components/ui";
import { ScoutForm } from "@/components/scouting/ScoutForm";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";
import { PLATFORMS } from "@/server/riot/client";
import { listScoutReports } from "@/server/scouting";

export const metadata = { title: "Scouting" };
export const dynamic = "force-dynamic";

export default async function ScoutingPage() {
  const user = await requirePageUser();
  const [reports, ids, teams] = await Promise.all([
    listScoutReports(user.id),
    prisma.gameIdentity.findMany({ where: { userId: user.id }, orderBy: [{ isPrimary: "desc" }], take: 1 }),
    prisma.team.findMany({ where: { memberships: { some: { userId: user.id } } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Compétitif" title="Scouting" subtitle="Prépare un Clash, un tournoi ou un scrim : champions joués, forme récente et habitudes du jungler adverse." />
      {!env.riotApiKey && (
        <IntegrationNotice title="Clé Riot non configurée">Le scouting interroge l&apos;API Riot : ajoute <code>RIOT_API_KEY</code> dans le fichier .env du serveur.</IntegrationNotice>
      )}
      <ScoutForm platforms={PLATFORMS} defaultPlatform={ids[0]?.platform ?? "EUW1"} teams={teams} />
      <section>
        <SectionHeader icon="target" title="Rapports" sub="Les tiens et ceux partagés avec tes groupes." />
        {reports.length === 0 ? (
          <EmptyState icon="target" title="Aucun rapport" text="Entre les Riot ID d'une équipe adverse pour générer ton premier rapport." />
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {reports.map((r) => (
              <li key={r.id}>
                <Link href={`/app/scouting/${r.id}`} className="card-hover flex items-center justify-between gap-3 rounded-xl border border-line/70 bg-panel p-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{r.name}</p>
                    <p className="truncate text-xs text-muted">{r.riotIds.join(" · ")}</p>
                  </div>
                  <div className="shrink-0 text-right text-xs text-muted">
                    <p>{r.platform} · {formatDate(r.createdAt)}</p>
                    {r.team && <p className="text-accent-2">Groupe {r.team.name}</p>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
