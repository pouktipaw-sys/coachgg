import { authed, json } from "@/server/http";
import { deleteDraft } from "@/server/scrims";

export const DELETE = authed<{ id: string; draftId: string }>(async (_req, user, { id, draftId }) => {
  await deleteDraft(user.id, id, draftId);
  return json({ ok: true });
});
