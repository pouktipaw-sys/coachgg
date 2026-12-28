import { HttpError } from "@/server/errors";
import { clientIp, handler, json, readJson } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { verifyEmail } from "@/server/auth/verifyEmail";

export const POST = handler(async (req) => {
  if (!rateLimit(`verify:${clientIp(req)}`, 30, 3600_000)) throw new HttpError(429, "rate_limited", "Trop de tentatives, réessaie plus tard.");
  await verifyEmail(await readJson(req));
  return json({ ok: true });
});
