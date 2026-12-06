import Link from "next/link";
import { notFound } from "next/navigation";
import { DraftPlanner } from "@/components/teams/DraftPlanner";
import { PageHeader } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { prisma } from "@/server/db";
import { HttpError } from "@/server/errors";
import { ddChampions, ddVersion } from "@/server/riot/ddragon";
import { teamDrafts, teamPools } from "@/server/scrims";

export const metadata = { title: "Planificateur de draft" };
export const dynamic = "force-dynamic";

export default async function DraftPlannerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  const { id } = await params;
  let pools, drafts;
  try {
    [pools, drafts] = await Promise.all([teamPools(user.id, id), teamDrafts(user.id, id)]);
  } catch (e) {
    if (e instanceof HttpError) notFound();
    throw e;
  }
  const [team, champs, v] = await Promise.all([prisma.team.findUniqueOrThrow({ where: { id }, select: { name: true } }), ddChampions().catch(() => []), ddVersion().catch(() => null)]);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={`Groupe ${team.name}`} title="Planificateur de draft"
        subtitle="Prépare vos drafts : chaque poste propose les champions que le joueur a vraiment joués à ce poste (et ses favoris). Les champions bannis ou déjà pris sont grisés."
        actions={<><Link href={`/app/teams/${id}`} className="btn-ghost">← Groupe</Link><Link href={`/app/teams/${id}/scrims`} className="btn-ghost">Scrims</Link></>} />
      <DraftPlanner
        teamId={id}
        version={v}
        pools={pools}
        champions={champs.map((c) => ({ id: c.id, name: c.name, image: c.image.full }))}
        drafts={drafts.map((d) => ({ id: d.id, name: d.name, side: d.side, picks: d.picks, bans: d.bans, enemyBans: d.enemyBans, notes: d.notes, updatedAt: d.updatedAt.toISOString() }))}
      />
    </div>
  );
}
