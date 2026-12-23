import { HttpError } from "@/server/errors";
import { clientIp, handler, json, readJson } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { login } from "@/server/auth/service";
import { setSessionCookie } from "@/server/auth/session";
import { maskEmail, recordSecurityEvent } from "@/server/securityLog";

export const POST = handler(async (req) => {
  const ip = clientIp(req);
  if (!rateLimit(`login:${ip}`, 20, 15 * 60_000)) {
    recordSecurityEvent("login_rate_limited", ip);
    throw new HttpError(429, "rate_limited", "Trop de tentatives, réessayez dans quelques minutes.");
  }
  const body = await readJson(req);
  try {
    const { user, session } = await login(body);
    await setSessionCookie(session.token, session.expiresAt);
    return json({ user: { id: user.id, email: user.email, displayName: user.displayName } });
  } catch (e) {
    const email = maskEmail((body as { email?: unknown } | null)?.email);
    if (e instanceof HttpError && e.code === "invalid_credentials") recordSecurityEvent("login_failed", ip, email);
    if (e instanceof HttpError && e.code === "account_suspended") recordSecurityEvent("login_suspended", ip, email);
    throw e;
  }
});
