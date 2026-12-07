// Défis entre amis (Espace détente) : on joue une partie seul, on l'envoie à des amis ; ils rejouent les mêmes
// manches (même graine) et le résultat est annoncé aux deux. Réservé aux amis acceptés.
import { prisma } from "./db";
import { HttpError, notFound } from "./errors";
import { notify } from "./notifications";
import { GAME_TITLES, answerChallengeSchema, createChallengeSchema, isChallengeGame, maxScore, verdict } from "@/lib/fun/challenge";

async function acceptedFriendIds(userId: string): Promise<Set<string>> {
  const fs = await prisma.friendship.findMany({ where: { status: "ACCEPTED", OR: [{ requesterId: userId }, { addresseeId: userId }] }, select: { requesterId: true, addresseeId: true } });
  return new Set(fs.map((f) => (f.requesterId === userId ? f.addresseeId : f.requesterId)));
}

export async function createChallenges(userId: string, raw: unknown) {
  const v = createChallengeSchema.parse(raw);
  const friends = await acceptedFriendIds(userId);
  const targets = [...new Set(v.friendIds)].filter((id) => friends.has(id));
  if (!targets.length) throw new HttpError(400, "not_friends", "Choisis au moins un ami.");
  const me = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true } });
  const created = await Promise.all(
    targets.map((opponentId) => prisma.funChallenge.create({ data: { game: v.game, seed: v.seed, creatorId: userId, opponentId, creatorScore: v.score } })),
  );
  await Promise.all(
    created.map((c) =>
      notify(c.opponentId, {
        type: "fun_challenge",
        title: `${me.displayName} te défie : ${GAME_TITLES[v.game]}`,
        body: `${v.score} pts à battre sur ${maxScore(v.game)}. Mêmes questions pour vous deux !`,
        link: `/app/fun?defi=${c.id}`,
      }),
    ),
  );
  return { sent: created.length };
}

const view = (userId: string) => (c: { id: string; game: string; seed: number; creatorId: string; creatorScore: number; opponentScore: number | null; createdAt: Date; playedAt: Date | null; creator: { displayName: string }; opponent: { displayName: string } }) => ({
  id: c.id,
  game: c.game,
  gameTitle: isChallengeGame(c.game) ? GAME_TITLES[c.game] : c.game,
  max: isChallengeGame(c.game) ? maxScore(c.game) : null,
  mine: c.creatorId === userId,
  creator: c.creator.displayName,
  opponent: c.opponent.displayName,
  creatorScore: c.creatorScore,
  opponentScore: c.opponentScore,
  createdAt: c.createdAt,
  playedAt: c.playedAt,
  // La graine (les réponses en découlent) n'est donnée qu'à la personne défiée, tant qu'elle n'a pas joué.
  seed: c.creatorId !== userId && c.playedAt == null ? c.seed : null,
});

const names = { creator: { select: { displayName: true } }, opponent: { select: { displayName: true } } } as const;

export async function listChallenges(userId: string) {
  const [toPlay, recent] = await Promise.all([
    prisma.funChallenge.findMany({ where: { opponentId: userId, playedAt: null }, include: names, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.funChallenge.findMany({ where: { OR: [{ creatorId: userId }, { opponentId: userId, playedAt: { not: null } }] }, include: names, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  return { toPlay: toPlay.map(view(userId)), recent: recent.map(view(userId)) };
}

export async function getChallenge(userId: string, id: string) {
  const c = await prisma.funChallenge.findUnique({ where: { id }, include: names });
  if (!c || (c.creatorId !== userId && c.opponentId !== userId)) throw notFound("Défi");
  return view(userId)(c);
}

export async function answerChallenge(userId: string, id: string, raw: unknown) {
  const { score } = answerChallengeSchema.parse(raw);
  const c = await prisma.funChallenge.findUnique({ where: { id }, include: names });
  if (!c || c.opponentId !== userId) throw notFound("Défi");
  if (c.playedAt) throw new HttpError(409, "already_played", "Tu as déjà relevé ce défi.");
  if (!isChallengeGame(c.game) || score > maxScore(c.game)) throw new HttpError(400, "bad_score", "Score impossible pour ce jeu.");
  // Mise à jour conditionnelle : deux envois simultanés ne comptent qu'une fois.
  const done = await prisma.funChallenge.updateMany({ where: { id, playedAt: null }, data: { opponentScore: score, playedAt: new Date() } });
  if (!done.count) throw new HttpError(409, "already_played", "Tu as déjà relevé ce défi.");
  const r = verdict(c.creatorScore, score);
  const title = GAME_TITLES[c.game];
  await notify(c.creatorId, {
    type: "fun_challenge_result",
    title: r === "win" ? `${c.opponent.displayName} a battu ton défi (${title})` : r === "loss" ? `Tu as gagné ton défi contre ${c.opponent.displayName} (${title})` : `Égalité avec ${c.opponent.displayName} (${title})`,
    body: `${c.creatorScore} – ${score}`,
    link: "/app/fun",
  });
  return { result: r, creatorScore: c.creatorScore, opponentScore: score, creator: c.creator.displayName };
}
