import { z } from "zod";
import { authed, json, readJson } from "@/server/http";
import { requireAdmin } from "@/server/admin";
import { acknowledgeAlert, resolveAlert } from "@/server/pilot/alerts";
import { taskFromAlert } from "@/server/pilot/tasks";

/** « Vu », « Clore » ou « Créer une tâche » depuis une alerte. */
export const POST = authed<{ id: string }>(async (req, user, { id }) => {
  requireAdmin(user);
  const { action } = z.object({ action: z.enum(["ack", "resolve", "task"]) }).parse(await readJson(req));
  if (action === "ack") await acknowledgeAlert(id);
  else if (action === "resolve") await resolveAlert(id);
  else return json({ task: await taskFromAlert(user.id, id) });
  return json({ ok: true });
});
