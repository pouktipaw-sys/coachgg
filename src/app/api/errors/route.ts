// Erreurs JavaScript du navigateur (pages du site) : message, pile et page, rien d'autre. Limité par adresse.
import { z } from "zod";
import { clientIp, handler, json, readJson } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { reportError } from "@/server/errorReports";

const NOISE = /ResizeObserver loop|Script error\.?$|chrome-extension:|moz-extension:|Load failed|NetworkError|Failed to fetch/i;

export const POST = handler(async (req) => {
  if (!(await rateLimit(`client-errors:${clientIp(req)}`, 20, 3600_000))) return json({ ok: false }, 429);
  const e = z.object({ message: z.string().max(1000), stack: z.string().max(4000).nullish(), path: z.string().max(300).nullish() }).parse(await readJson(req));
  if (NOISE.test(e.message) || NOISE.test(e.stack ?? "")) return json({ ok: true, ignored: true });
  const err = Object.assign(new Error(e.message), { stack: e.stack ?? `Error: ${e.message}` });
  await reportError("client", err, { path: e.path });
  return json({ ok: true }, 201);
});
