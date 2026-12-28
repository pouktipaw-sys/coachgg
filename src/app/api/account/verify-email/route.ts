// Renvoie l'email de confirmation à l'adresse du compte connecté.
import { HttpError } from "@/server/errors";
import { authed, json } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { resendVerification } from "@/server/auth/verifyEmail";

export const POST = authed(async (_req, user) => {
  if (!rateLimit(`verify-send:${user.id}`, 1, 60_000)) throw new HttpError(429, "rate_limited", "Attends une minute avant de redemander un email.");
  if (!rateLimit(`verify-send-day:${user.id}`, 8, 86400_000)) throw new HttpError(429, "rate_limited", "Trop d'emails demandés aujourd'hui.");
  return json(await resendVerification(user.id));
});
