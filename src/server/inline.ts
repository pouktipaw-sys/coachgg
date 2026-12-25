// Hébergement sans worker (Vercel) : les tâches de fond avancent après la réponse (after()), pendant les visites.
// Les parties du joueur d'abord ; les statistiques méta seulement quand personne n'attend. Sans effet ailleurs.
import { kickVideoWorker } from "./video/remote";
import { runMetaCrawlInline } from "./meta";
import { runRiotSyncInline } from "./riot/import";

export async function runInlineJobs(opts: { metaPage?: boolean } = {}) {
  if (!process.env.VERCEL) return;
  await kickVideoWorker(); // une vidéo attend peut-être une machine
  try {
    if (opts.metaPage && (await runMetaCrawlInline(undefined, { bootstrap: true }))) return;
    if (!(await runRiotSyncInline())) await runMetaCrawlInline();
  } catch (e) {
    console.error("[inline]", e instanceof Error ? e.message : e);
  }
}
