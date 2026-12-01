import { authed, json } from "@/server/http";
import { deleteScrim } from "@/server/scrims";

export const DELETE = authed<{ id: string; scrimId: string }>(async (_req, user, { id, scrimId }) => {
  await deleteScrim(user.id, id, scrimId);
  return json({ ok: true });
});
