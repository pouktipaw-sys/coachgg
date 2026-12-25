import { Skeleton } from "@/components/ui";

// Même silhouette que les pages : le bandeau illustré s'affiche tout de suite, le contenu arrive dessous.
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Chargement">
      <div className="mb-6 flex min-h-32 items-end pb-2 md:min-h-40">
        <Skeleton className="h-11 w-72 max-w-full" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 w-full rounded-2xl" />)}
      </div>
    </div>
  );
}
