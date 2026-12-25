// Worker vidéo de la machine temporaire (deploy/video-worker.sh) : vide la file des tâches vidéo, fait de la place
// dans le stockage, puis s'arrête. Lancé par src/server/video/remote.ts.
import { prisma } from "../server/db";
import { drain } from "./index";
import { VIDEO_JOBS } from "../server/video/remote";
import { trimBlobVideos } from "../server/video/space";

const END = Date.now() + 40 * 60_000; // la machine est coupée à 45 min
const IDLE_MS = 20_000; // attente d'une suite éventuelle (analyse → récap, autre vidéo)

async function main() {
  let idleSince = Date.now();
  while (Date.now() < END && Date.now() - idleSince < IDLE_MS) {
    if (await drain(1, { only: VIDEO_JOBS })) {
      idleSince = Date.now();
      continue;
    }
    await new Promise((r) => setTimeout(r, 4000));
  }
  const newest = await prisma.recording.findFirst({ where: { playbackKey: { not: null } }, orderBy: { updatedAt: "desc" }, select: { id: true } });
  const n = await trimBlobVideos(newest?.id);
  if (n) console.log(`[video] ${n} ancienne(s) vidéo(s) retirée(s) du stockage`);
}

main()
  .catch((e) => {
    console.error("[video]", e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect().then(() => process.exit()));
