// « Voir ce coup » : exemples vidéo d'une bonne partie où le coup proposé est bien joué.
// Sources, dans l'ordre : tes propres bonnes actions (tes vidéos), les extraits partagés par la communauté
// (bonnes actions publiées en reel), puis une recherche YouTube de parties de haut niveau sur ton champion.
import { prisma } from "./db";
import { MOVE_INFO, type MoveKey, youtubeSearchUrl } from "@/lib/coaching/moves";

export type MoveExample = { source: "own" | "community" | "youtube"; title: string; href: string; detail: string | null };

export async function moveExamples(userId: string, move: MoveKey, champion: string | null): Promise<MoveExample[]> {
  const categories = MOVE_INFO[move].categories;
  const [own, community] = await Promise.all([
    prisma.recommendation.findMany({
      where: { kind: "GOOD_ACTION", category: { in: categories }, status: "PUBLISHED", recording: { ownerId: userId, playbackKey: { not: null } } },
      select: { id: true, title: true, recordingId: true, decisionMs: true, contextStartMs: true, recording: { select: { title: true } } },
      orderBy: { createdAt: "desc" },
      take: 3,
    }),
    prisma.communityPost.findMany({
      where: { kind: "CLIP", hiddenAt: null, clip: { kind: "GOOD_ACTION", exportStatus: "READY", recommendations: { some: { category: { in: categories } } } } },
      select: { id: true, title: true, author: { select: { displayName: true } } },
      orderBy: { createdAt: "desc" },
      take: 3,
    }),
  ]);
  return [
    ...own.map((r) => ({ source: "own" as const, title: r.title, href: `/app/videos/${r.recordingId}?t=${Math.max(0, Math.min(r.contextStartMs, r.decisionMs - 4000))}`, detail: `Ta vidéo : ${r.recording.title}` })),
    ...community.map((p) => ({ source: "community" as const, title: p.title, href: `/app/community/${p.id}`, detail: `Partagé par ${p.author.displayName}` })),
    { source: "youtube", title: `${MOVE_INFO[move].name}${champion ? ` sur ${champion}` : ""} : parties Challenger`, href: youtubeSearchUrl(move, champion), detail: "Recherche YouTube (vidéos externes)" },
  ];
}
