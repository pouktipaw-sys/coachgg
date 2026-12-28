// Avancement seul (2 requêtes) : interrogé pendant le traitement, à la place de toutes les données du lecteur.
import { after } from "next/server";
import { authed, json } from "@/server/http";
import { prisma } from "@/server/db";
import { queueAhead } from "@/server/jobs";
import { requireRecordingOwner } from "@/server/permissions";
import { kickVideoWorker } from "@/server/video/remote";

export const maxDuration = 120;
type P = { id: string };

export const GET = authed<P>(async (_req, user, { id }) => {
  await requireRecordingOwner(user.id, id);
  const rec = await prisma.recording.findUniqueOrThrow({
    where: { id },
    select: {
      status: true, errorMessage: true, recapStatus: true,
      jobs: {
        where: { type: { in: ["PROCESS_RECORDING", "ANALYZE_RECORDING"] } },
        select: { id: true, type: true, status: true, progress: true, attempts: true, maxAttempts: true, error: true, processingMs: true, result: true, finishedAt: true, costMicros: true, updatedAt: true, runAfter: true },
      },
    },
  });
  const { jobs, ...recording } = rec;
  // Filet de sécurité : la machine a disparu ou n'a pas pu démarrer → on retente pendant que la page est ouverte.
  if (jobs.some((j) => ["PENDING", "RUNNING"].includes(j.status) && Date.now() - j.updatedAt.getTime() > (j.status === "PENDING" ? 60_000 : 15 * 60_000))) after(() => kickVideoWorker());
  const of = (t: string) => jobs.find((j) => j.type === t) ?? null;
  const analysis = of("ANALYZE_RECORDING");
  const ahead = analysis?.status === "PENDING" ? await queueAhead(analysis) : null;
  return json({ recording, processingJob: of("PROCESS_RECORDING"), analysisJob: analysis && { ...analysis, ahead } });
});
