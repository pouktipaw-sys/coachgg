// Fin de partie (application PC) : importe tout de suite les dernières parties depuis Riot, puis renvoie le bilan
// de la partie qui vient de se terminer (null tant que Riot ne l'a pas publiée : l'application réessaie).
import { z } from "zod";
import { authedOrDevice, json, readJson } from "@/server/http";
import { HttpError } from "@/server/errors";
import { rateLimit } from "@/server/rateLimit";
import { env } from "@/lib/env";
import { importRecentMatches } from "@/server/riot/import";
import { latestPostGame, postGameText } from "@/server/postgame";

export const POST = authedOrDevice(async (req, user) => {
  const { since } = z.object({ since: z.coerce.date().optional() }).parse((await readJson(req).catch(() => ({}))) ?? {});
  if (!(await rateLimit(`postgame:${user.id}`, 30, 3600_000))) throw new HttpError(429, "rate_limited", "Trop de demandes de bilan récentes.");
  if (env.riotApiKey) await importRecentMatches(user.id, 3).catch(() => []);
  const b = await latestPostGame(user.id, since ? { since } : {});
  return json({ postgame: b, text: b ? postGameText(b) : null });
});
