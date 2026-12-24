import Link from "next/link";
import { requirePageUser } from "@/server/auth/page";
import { syncStatuses } from "@/server/riot/import";
import { wrappedFor } from "@/server/wrapped";
import { WrappedStory } from "@/components/wrapped/WrappedStory";

export const metadata = { title: "Wrapped" };

export default async function WrappedPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const user = await requirePageUser();
  const y = Number((await searchParams).year);
  const year = Number.isInteger(y) && y >= 2015 && y <= new Date().getFullYear() ? y : new Date().getFullYear();
  const w = await wrappedFor(user.id, year);
  const importing = (await syncStatuses(user.id)).find((a) => a.job?.status === "PENDING" || a.job?.status === "RUNNING");
  if (!w)
    return (
      <div className="card mx-auto max-w-lg space-y-3 text-center">
        <h1 className="h2">Pas encore de Wrapped {year}</h1>
        <p className="text-muted">Il faut au moins une partie importée de Riot cette année. Associe ton Riot ID et lance l&apos;import de ton historique.</p>
        <Link className="btn-primary inline-flex" href="/app/matches">Mes parties</Link>
      </div>
    );
  return (
    <>
      {importing && <p className="mx-auto mb-3 max-w-lg text-center text-sm text-warn">Import de tes parties en cours ({importing.games.toLocaleString("fr-FR")} pour l&apos;instant) : ton Wrapped va encore se compléter. <Link className="underline" href="/app/matches">Suivre l&apos;import</Link></p>}
      <WrappedStory w={w} />
    </>
  );
}
