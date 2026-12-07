// Un défi : le voir (graine donnée seulement à la personne défiée qui n'a pas encore joué), puis envoyer son score.
import { authed, json, readJson } from "@/server/http";
import { answerChallenge, getChallenge } from "@/server/funChallenges";

type P = { id: string };
export const GET = authed<P>(async (_req, user, { id }) => json(await getChallenge(user.id, id)));
export const POST = authed<P>(async (req, user, { id }) => json(await answerChallenge(user.id, id, await readJson(req))));
