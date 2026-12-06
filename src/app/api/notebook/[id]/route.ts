import { authed, json } from "@/server/http";
import { deleteNote } from "@/server/notebook";

export const DELETE = authed<{ id: string }>(async (_req, user, { id }) => {
  await deleteNote(user.id, id);
  return json({ ok: true });
});
