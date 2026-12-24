import { EmptyState } from "@/components/ui";
import { env } from "@/lib/env";
import { metaConfig } from "@/server/meta";

/** Aucune statistique méta collectée : dit où on en est (rien n'est inventé). */
export function MetaEmpty({ mode = "RANKED" }: { mode?: "RANKED" | "ARAM" | "ARENA" }) {
  const cfg = metaConfig();
  const collecting = !!env.riotApiKey && cfg.platforms.length > 0 && cfg.modes.includes(mode);
  return collecting ? (
    <EmptyState icon="stats" title="Les statistiques arrivent" text="Elles viennent de vraies parties classées récupérées chez Riot. La collecte est en cours : reviens dans quelques minutes." />
  ) : (
    <EmptyState icon="stats" title="Pas encore de statistiques ici" text={mode === "RANKED" ? "Les statistiques globales ne sont pas disponibles pour le moment." : "Ce mode n'est pas encore collecté. Les statistiques des parties classées sont dans l'onglet « Classée solo/duo »."} />
  );
}
