import { authed, json } from "@/server/http";
import { requireAdmin } from "@/server/admin";
import { resolveError } from "@/server/errorReports";

/** Marquer une erreur comme résolue (elle sera signalée de nouveau si elle revient). */
export const POST = authed<{ id: string }>(async (_req, user, { id }) => {
  requireAdmin(user);
  await resolveError(id);
  return json({ ok: true });
});
