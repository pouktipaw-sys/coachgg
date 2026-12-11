import { authed, json, readJson } from "@/server/http";
import { requireAdmin } from "@/server/admin";
import { createTask, listTasks } from "@/server/pilot/tasks";

export const GET = authed(async (_req, user) => {
  requireAdmin(user);
  return json({ tasks: await listTasks() });
});

export const POST = authed(async (req, user) => {
  requireAdmin(user);
  return json({ task: await createTask(user.id, await readJson(req)) }, 201);
});
