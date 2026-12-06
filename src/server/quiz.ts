// Quiz : données du jeu (Data Dragon, histoire des champions, dernier patch) → 10 questions ; scores enregistrés.
import { z } from "zod";
import { prisma } from "./db";
import { ddChampionDetail, ddChampions } from "./riot/ddragon";
import { patchReport, patchVersions } from "./knowledge";
import { championHistory, patchLabel, REGIONS } from "@/lib/knowledge/champions";
import { buildQuiz, rng, type QuizSpell } from "@/lib/quiz";

export async function newQuiz(seed = Math.floor(Math.random() * 2 ** 31)) {
  const champs = await ddChampions();
  const list = champs.map((c) => {
    const h = championHistory(c.id);
    return { id: c.id, name: c.name, title: c.title, region: h.region, year: h.released ? Number(h.released.slice(0, 4)) : null };
  });
  // Sorts de 6 champions tirés au hasard (fiches mises en cache).
  const r = rng(seed ^ 0x5bd1e995);
  const sample = Array.from({ length: 6 }, () => champs[Math.floor(r() * champs.length)]!);
  const keys = ["Q", "W", "E", "R"];
  const spells: QuizSpell[] = (await Promise.all(sample.map((c) => ddChampionDetail(c.id).catch(() => null))))
    .filter((d): d is NonNullable<typeof d> => !!d)
    .flatMap((d) => d.spells.map((s, i) => ({ champion: d.id, key: keys[i]!, name: s.name, cooldown: s.cooldownBurn ?? "" })));
  const v = (await patchVersions().catch(() => []))[0];
  const rep = v ? await patchReport(v).catch(() => null) : null;
  const changedIds = new Set(rep?.champions.map((c) => c.id) ?? []);
  const patch = rep
    ? { version: patchLabel(rep.version), changes: rep.champions.map((c) => ({ name: c.name, verdict: c.verdict })), unchanged: champs.filter((c) => !changedIds.has(c.id)).map((c) => c.name) }
    : null;
  const regions = Object.fromEntries(Object.entries(REGIONS).map(([k, x]) => [k, x.label]));
  return { seed, questions: buildQuiz(seed, { champions: list, regions, spells, patch }) };
}

export async function saveQuizResult(userId: string, raw: unknown) {
  const { score, total } = z.object({ score: z.number().int().min(0).max(50), total: z.number().int().min(1).max(50) }).refine((x) => x.score <= x.total).parse(raw);
  await prisma.quizResult.create({ data: { userId, score, total } });
  return quizStats(userId);
}

export async function quizStats(userId: string) {
  const [best, count, friends] = await Promise.all([
    prisma.quizResult.findFirst({ where: { userId }, orderBy: [{ score: "desc" }, { createdAt: "asc" }] }),
    prisma.quizResult.count({ where: { userId } }),
    friendsBest(userId),
  ]);
  return { best: best ? { score: best.score, total: best.total } : null, played: count, friends };
}

/** Meilleur score de chaque ami (classement entre amis). */
async function friendsBest(userId: string) {
  const f = await prisma.friendship.findMany({ where: { status: "ACCEPTED", OR: [{ requesterId: userId }, { addresseeId: userId }] }, select: { requesterId: true, addresseeId: true } });
  const ids = [...f.map((x) => (x.requesterId === userId ? x.addresseeId : x.requesterId)), userId];
  const rows = await prisma.quizResult.groupBy({ by: ["userId"], where: { userId: { in: ids } }, _max: { score: true } });
  const users = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, displayName: true } });
  return rows.map((r) => ({ name: users.find((u) => u.id === r.userId)?.displayName ?? "?", best: r._max.score ?? 0, me: r.userId === userId })).sort((a, b) => b.best - a.best);
}
