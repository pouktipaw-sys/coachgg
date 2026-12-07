import { authed, json } from "@/server/http";
import { prisma } from "@/server/db";
import { TERMS_VERSION } from "@/lib/legal";

/** Acceptation de la version actuelle des conditions (après une mise à jour importante des textes). */
export const POST = authed(async (_req, user) => {
  await prisma.user.update({ where: { id: user.id }, data: { termsVersion: TERMS_VERSION, termsAcceptedAt: new Date() } });
  return json({ ok: true, version: TERMS_VERSION });
});
