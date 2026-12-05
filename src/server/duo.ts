// Coach de duo : parties jouées dans la même équipe qu'un ami (compte CoachGG) ou un coéquipier suivi (Riot ID).
import { prisma } from "./db";
import type { CompactTimeline } from "@/lib/riot/timelineFacts";
import { duoReport, type DuoGame } from "@/lib/duo";
import { friendIds } from "./riot/explorer";

type Partner = { kind: "user" | "mate"; id: string; name: string; puuids: string[]; userId: string | null };

async function myParts(userId: string) {
  return prisma.matchParticipant.findMany({
    where: { userId, match: { isDemo: false } },
    orderBy: { match: { gameStartAt: "desc" } },
    take: 300,
    select: { matchId: true, teamSide: true, puuid: true, win: true, championName: true, role: true },
  });
}

/** Partenaires possibles (amis et coéquipiers suivis) avec le nombre de parties jouées ensemble. */
export async function duoPartners(userId: string): Promise<(Partner & { shared: number })[]> {
  const [mine, friends, mates] = await Promise.all([
    myParts(userId),
    friendIds(userId).then((ids) => prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })),
    prisma.teammate.findMany({ where: { ownerId: userId, puuid: { not: null } }, select: { id: true, gameName: true, tagLine: true, nickname: true, puuid: true } }),
  ]);
  const others = await prisma.matchParticipant.findMany({
    where: { matchId: { in: mine.map((m) => m.matchId) }, NOT: { userId } },
    select: { matchId: true, teamSide: true, userId: true, puuid: true },
  });
  const side = new Map(mine.map((m) => [m.matchId, m.teamSide]));
  const sameTeam = others.filter((o) => side.get(o.matchId) === o.teamSide);
  const partners: (Partner & { shared: number })[] = [
    ...friends.map((f) => ({ kind: "user" as const, id: f.id, name: f.displayName, puuids: [], userId: f.id, shared: sameTeam.filter((o) => o.userId === f.id).length })),
    ...mates.map((m) => ({ kind: "mate" as const, id: m.id, name: m.nickname || `${m.gameName}#${m.tagLine}`, puuids: [m.puuid!], userId: null, shared: sameTeam.filter((o) => o.puuid === m.puuid).length })),
  ];
  return partners.filter((p) => p.shared > 0).sort((a, b) => b.shared - a.shared);
}

export async function duoAnalysis(userId: string, kind: "user" | "mate", id: string) {
  const me = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true } });
  let partner: { name: string; where: { userId: string } | { puuid: string } } | null = null;
  if (kind === "user") {
    if (!(await friendIds(userId)).includes(id)) return null;
    const u = await prisma.user.findUnique({ where: { id }, select: { displayName: true } });
    if (u) partner = { name: u.displayName, where: { userId: id } };
  } else {
    const m = await prisma.teammate.findFirst({ where: { id, ownerId: userId, puuid: { not: null } } });
    if (m) partner = { name: m.nickname || `${m.gameName}#${m.tagLine}`, where: { puuid: m.puuid! } };
  }
  if (!partner) return null;
  const mine = await myParts(userId);
  const theirs = await prisma.matchParticipant.findMany({
    where: { matchId: { in: mine.map((m) => m.matchId) }, ...partner.where },
    select: { matchId: true, teamSide: true, puuid: true, championName: true, role: true },
  });
  const shared = theirs.filter((t) => mine.find((m) => m.matchId === t.matchId)?.teamSide === t.teamSide);
  const timelines = await prisma.match.findMany({ where: { id: { in: shared.map((s) => s.matchId) } }, select: { id: true, timelineFacts: true } });
  const tl = new Map(timelines.map((t) => [t.id, (t.timelineFacts as unknown as CompactTimeline | null) ?? null]));
  const games: DuoGame[] = shared.map((t) => {
    const m = mine.find((x) => x.matchId === t.matchId)!;
    return { win: m.win, timeline: tl.get(t.matchId) ?? null, puuidA: m.puuid ?? "", puuidB: t.puuid ?? "", championA: m.championName, championB: t.championName, roleA: m.role, roleB: t.role };
  });
  return { partner: partner.name, report: duoReport(games, { a: me.displayName, b: partner.name }) };
}
