// Statistiques d'équipe sur toutes les parties communes d'un groupe (au moins deux membres dans la même équipe).
import { prisma } from "../db";
import { requireTeamMember } from "../permissions";
import { CURRENT_SCORE_CONFIG } from "@/lib/scoring/config";
import { teamObjectiveStats, type TeamGame } from "@/lib/teamStats";
import type { CompactTimeline } from "@/lib/riot/timelineFacts";

export async function teamStats(userId: string, teamId: string) {
  await requireTeamMember(userId, teamId);
  const reports = await prisma.teamMatchReport.findMany({
    where: { teamId, scoreVersionId: CURRENT_SCORE_CONFIG.version },
    include: { match: { select: { durationSec: true, timelineFacts: true, gameMode: true, participants: { select: { userId: true, teamSide: true, win: true, statistics: { select: { visionScore: true } } } } } } },
    take: 300,
  });
  const games: TeamGame[] = reports
    .filter((r) => r.match.gameMode !== "ARAM" && r.match.gameMode !== "ARENA")
    .map((r) => {
      const present = r.match.participants.filter((p) => p.userId && r.presentUserIds.includes(p.userId));
      const side = present[0]?.teamSide ?? 100;
      const vis = present.map((p) => p.statistics?.visionScore).filter((x): x is number => x != null);
      return { ourSide: side, win: present[0]?.win ?? false, durationSec: r.match.durationSec, ct: r.match.timelineFacts as CompactTimeline | null, vision: vis.length ? vis.reduce((a, b) => a + b, 0) / vis.length : null, present: present.length };
    });
  return teamObjectiveStats(games);
}
