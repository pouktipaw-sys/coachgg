import { HttpError } from "@/server/errors";
import { clientIp, handler, json, readJson } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { login } from "@/server/auth/service";
import { setSessionCookie } from "@/server/auth/session";
import { recordSecurityEvent } from "@/server/pilot/security";

export const POST = handler(async (req) => {
  const ip = clientIp(req);
  if (!rateLimit(`login:${ip}`, 20, 15 * 60_000)) {
    await recordSecurityEvent("login_rate_limited", { ip });
    throw new HttpError(429, "rate_limited", "Trop de tentatives, réessayez dans quelques minutes.");
  }
  const { user, session } = await login(await readJson(req), { ip });
  await setSessionCookie(session.token, session.expiresAt);
  return json({ user: { id: user.id, email: user.email, displayName: user.displayName } });
});
