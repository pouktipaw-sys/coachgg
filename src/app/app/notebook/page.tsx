import { PageHeader } from "@/components/ui";
import { Notebook } from "@/components/notebook/Notebook";
import { requirePageUser } from "@/server/auth/page";
import { listNotes } from "@/server/notebook";
import { ddChampions, ddVersion } from "@/server/riot/ddragon";

export const metadata = { title: "Carnet de matchups" };
export const dynamic = "force-dynamic";

export default async function NotebookPage() {
  const user = await requirePageUser();
  const [notes, champs, v] = await Promise.all([listNotes(user.id), ddChampions().catch(() => []), ddVersion().catch(() => null)]);
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Compétitif"
        title="Carnet de matchups"
        subtitle="Tes notes par matchup. Avec l'application PC, elles s'affichent toutes seules pendant la sélection des champions, dès que ton adversaire de voie verrouille son champion."
      />
      <Notebook
        version={v}
        champions={champs.map((c) => ({ id: c.id, name: c.name, image: c.image.full }))}
        notes={notes.map((n) => ({ id: n.id, champion: n.champion, opponent: n.opponent, text: n.text, updatedAt: n.updatedAt.toISOString() }))}
      />
    </div>
  );
}
