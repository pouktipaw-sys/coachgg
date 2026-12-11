import { authed, json, readJson } from "@/server/http";
import { requireAdmin } from "@/server/admin";
import { deleteTask, updateTask } from "@/server/pilot/tasks";

export const PATCH = authed<{ id: string }>(async (req, user, { id }) => {
  requireAdmin(user);
  return json({ task: await updateTask(id, await readJson(req)) });
});

export const DELETE = authed<{ id: string }>(async (_req, user, { id }) => {
  requireAdmin(user);
  await deleteTask(id);
  return json({ ok: true });
});
