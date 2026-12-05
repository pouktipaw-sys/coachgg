import { PageHeader } from "@/components/ui";
import { FunZone } from "@/components/fun/FunZone";

export const metadata = { title: "Espace détente" };

export default function FunPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader eyebrow="Détente" title="Espace détente" subtitle="Quiz de culture LoL et esport, silhouettes, champions mélangés, sorts : seul ou à plusieurs." />
      <FunZone />
    </div>
  );
}
