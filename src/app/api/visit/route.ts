// Compteur de visites (console Morjex) : chemin de la page seulement.
import { z } from "zod";
import { clientIp, handler, json, readJson } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { recordVisit } from "@/server/visits";

export const POST = handler(async (req) => {
  const ip = clientIp(req);
  if (!rateLimit(`visit:${ip}`, 120, 60_000)) return json({ ok: false }, 429);
  const { path } = z.object({ path: z.string().max(300) }).parse(await readJson(req));
  await recordVisit(path, ip, req.headers.get("user-agent") ?? "");
  return json({ ok: true }, 202);
});
