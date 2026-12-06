// Espace équipe : scrims (résultat, draft, objectifs) et planificateur de draft d'un groupe.
// Réservé aux membres du groupe ; tout membre peut ajouter, l'auteur ou un administrateur du groupe peut supprimer.
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./db";
import { badRequest, notFound } from "./errors";
import { requireTeamMember } from "./permissions";
import { ddChampions, findChampion } from "./riot/ddragon";
import { userGames } from "./riot/explorer";
import { byChampion, byRole } from "@/lib/riot/insights";
import { scrimSummary, type ScrimRow, type ScrimStats } from "@/lib/riot/proStats";

const champList = (max: number) => z.array(z.string().trim().max(40)).max(max).default([]);
const optInt = z.coerce.number().int().min(0).max(200).optional();
const optBool = z.boolean().optional();

export const scrimSchema = z.object({
  opponent: z.string().trim().min(1).max(60),
  playedAt: z.coerce.date(),
  side: z.enum(["BLUE", "RED"]),
  result: z.enum(["WIN", "LOSS"]),
  ourPicks: champList(5),
  ourBans: champList(5),
  theirPicks: champList(5),
  theirBans: champList(5),
  stats: z
    .object({
      durationMin: optInt, kills: optInt, deaths: optInt, firstBlood: optBool, firstTower: optBool, firstDragon: optBool,
      dragons: optInt, oppDragons: optInt, barons: optInt, heralds: optInt, grubs: optInt, towers: optInt, oppTowers: optInt,
    })
    .default({}),
  notes: z.string().trim().max(2000).nullish(),
});

/** Noms de champions → identifiants Data Dragon ("" conservé pour un emplacement vide). */
async function normalizeChamps(list: string[]) {
  const champs = await ddChampions();
  return list.map((n) => {
    if (!n) return "";
    const c = findChampion(champs, n);
    if (!c) throw badRequest(`Champion inconnu : « ${n} ».`);
    return c.id;
  });
}

export async function createScrim(userId: string, teamId: string, raw: unknown) {
  await requireTeamMember(userId, teamId);
  const s = scrimSchema.parse(raw);
  const [ourPicks, ourBans, theirPicks, theirBans] = await Promise.all([s.ourPicks, s.ourBans, s.theirPicks, s.theirBans].map(normalizeChamps));
  return prisma.scrim.create({
    data: { teamId, createdById: userId, opponent: s.opponent, playedAt: s.playedAt, side: s.side, result: s.result, ourPicks: ourPicks!, ourBans: ourBans!, theirPicks: theirPicks!, theirBans: theirBans!, stats: s.stats as Prisma.InputJsonValue, notes: s.notes ?? null },
  });
}

export async function deleteScrim(userId: string, teamId: string, id: string) {
  const m = await requireTeamMember(userId, teamId);
  const s = await prisma.scrim.findUnique({ where: { id } });
  if (!s || s.teamId !== teamId) throw notFound("Scrim");
  if (s.createdById !== userId && m.role !== "ADMIN") throw notFound("Scrim");
  await prisma.scrim.delete({ where: { id } });
}

export async function teamScrims(userId: string, teamId: string, opts: { opponent?: string } = {}) {
  await requireTeamMember(userId, teamId);
  const rows = await prisma.scrim.findMany({ where: { teamId, ...(opts.opponent ? { opponent: opts.opponent } : {}) }, orderBy: { playedAt: "desc" }, take: 200 });
  const summary = scrimSummary(rows.map((r) => ({ ...r, stats: r.stats as ScrimStats })) as ScrimRow[]);
  return { rows, summary };
}

// ───────────── Planificateur de draft ─────────────

export const draftSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(60),
  side: z.enum(["BLUE", "RED"]),
  picks: z.array(z.string().trim().max(40)).length(5),
  bans: champList(5),
  enemyBans: champList(5),
  notes: z.string().trim().max(2000).nullish(),
});

export async function saveDraft(userId: string, teamId: string, raw: unknown) {
  await requireTeamMember(userId, teamId);
  const d = draftSchema.parse(raw);
  const [picks, bans, enemyBans] = await Promise.all([d.picks, d.bans.filter(Boolean), d.enemyBans.filter(Boolean)].map(normalizeChamps));
  const data = { name: d.name, side: d.side, picks: picks!, bans: bans!, enemyBans: enemyBans!, notes: d.notes ?? null };
  if (d.id) {
    const existing = await prisma.draftPlan.findUnique({ where: { id: d.id } });
    if (!existing || existing.teamId !== teamId) throw notFound("Draft");
    return prisma.draftPlan.update({ where: { id: d.id }, data });
  }
  return prisma.draftPlan.create({ data: { ...data, teamId, createdById: userId } });
}

export async function deleteDraft(userId: string, teamId: string, id: string) {
  await requireTeamMember(userId, teamId);
  const d = await prisma.draftPlan.findUnique({ where: { id } });
  if (!d || d.teamId !== teamId) throw notFound("Draft");
  await prisma.draftPlan.delete({ where: { id } });
}

export async function teamDrafts(userId: string, teamId: string) {
  await requireTeamMember(userId, teamId);
  return prisma.draftPlan.findMany({ where: { teamId }, orderBy: { updatedAt: "desc" }, take: 50 });
}

/**
 * Champions de chaque membre (parties enregistrées) : rôle principal et champions les plus joués par rôle.
 * Sert au planificateur pour proposer, à chaque poste, ce que le joueur maîtrise.
 */
export async function teamPools(userId: string, teamId: string) {
  await requireTeamMember(userId, teamId);
  const members = await prisma.teamMembership.findMany({ where: { teamId }, include: { user: { select: { id: true, displayName: true, profile: { select: { primaryRole: true, favoriteChampions: true } } } } }, orderBy: { joinedAt: "asc" } });
  const champs = await ddChampions().catch(() => []);
  const games = await userGames(members.map((m) => m.userId));
  return members.map((m) => {
    const mine = games.filter((g) => g.userId === m.userId);
    const roles = byRole(mine);
    const mainRole = m.user.profile?.primaryRole ?? roles[0]?.name ?? null;
    const perRole = Object.fromEntries(
      ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"].map((r) => [r, byChampion(mine.filter((g) => g.role === r)).slice(0, 6).map((c) => ({ id: findChampion(champs, c.name)?.id ?? c.name, name: findChampion(champs, c.name)?.name ?? c.name, games: c.games, winrate: c.winrate }))]),
    ) as Record<string, { id: string; name: string; games: number; winrate: number | null }[]>;
    const favorites = (m.user.profile?.favoriteChampions ?? []).map((n) => findChampion(champs, n)).filter((c): c is NonNullable<typeof c> => !!c).map((c) => ({ id: c.id, name: c.name }));
    return { userId: m.userId, name: m.user.displayName, mainRole, games: mine.length, perRole, favorites };
  });
}
