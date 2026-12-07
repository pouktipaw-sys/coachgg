// Défis entre amis (Espace détente) : liste et envoi.
import { authed, json, readJson } from "@/server/http";
import { HttpError } from "@/server/errors";
import { rateLimit } from "@/server/rateLimit";
import { createChallenges, listChallenges } from "@/server/funChallenges";

export const GET = authed(async (_req, user) => json(await listChallenges(user.id)));

export const POST = authed(async (req, user) => {
  if (!(await rateLimit(`fun-challenge:${user.id}`, 30, 3600_000))) throw new HttpError(429, "rate_limited", "Trop de défis envoyés, réessaie plus tard.");
  return json(await createChallenges(user.id, await readJson(req)), 201);
});
