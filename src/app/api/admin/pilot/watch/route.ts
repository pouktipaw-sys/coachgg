import { z } from "zod";
import { authed, json, readJson } from "@/server/http";
import { requireAdmin } from "@/server/admin";
import { rateLimit } from "@/server/rateLimit";
import { HttpError } from "@/server/errors";
import { runWatch } from "@/server/pilot/watch";

/** Vérification immédiate (bouton du centre de pilotage) ; audit des dépendances sur demande. */
export const POST = authed(async (req, user) => {
  requireAdmin(user);
  const { audit } = z.object({ audit: z.boolean().optional() }).parse(await readJson(req));
  if (!rateLimit(`pilot-watch:${user.id}`, audit ? 3 : 20, 10 * 60_000)) throw new HttpError(429, "rate_limited", "Patiente quelques minutes avant de relancer.");
  return json(await runWatch({ audit: audit ? "force" : "never" }));
});
