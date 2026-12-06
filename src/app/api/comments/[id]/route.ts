import { authed, json } from "@/server/http";
import { deleteComment } from "@/server/teamReview";

export const DELETE = authed<{ id: string }>(async (_req, user, { id }) => {
  await deleteComment(user.id, id);
  return json({ ok: true });
});
