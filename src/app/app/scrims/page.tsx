import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";

export const metadata = { title: "Scrims & draft" };
export const dynamic = "force-dynamic";

export default async function ScrimsHome() {
  const user = await requirePageUser();
  const teams = await prisma.team.findMany({
    where: { memberships: { some: { userId: user.id } } },
    include: { _count: { select: { scrims: true, draftPlans: true, memberships: true } } },
    orderBy: { name: "asc" },
  });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Compétitif" title="Scrims & draft" subtitle="Suivi des scrims (résultats, drafts, objectifs) et planificateur de draft, pour chacun de tes groupes." />
      {teams.length === 0 ? (
        <EmptyState icon="teams" title="Aucun groupe" text="Crée un groupe avec ton équipe pour suivre vos scrims et préparer vos drafts." action={{ href: "/app/teams", label: "Créer un groupe" }} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {teams.map((t) => (
            <li key={t.id} className="card flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-display text-lg font-bold">{t.name}</p>
                <p className="text-xs text-muted">{t._count.memberships} membre(s) · {t._count.scrims} scrim(s) · {t._count.draftPlans} draft(s)</p>
              </div>
              <div className="flex gap-2">
                <Link href={`/app/teams/${t.id}/scrims`} className="btn-primary text-sm">Scrims</Link>
                <Link href={`/app/teams/${t.id}/draft`} className="btn-ghost text-sm">Draft</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
