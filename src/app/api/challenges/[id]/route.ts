import { authed, json } from "@/server/http";
import { cancelChallenge } from "@/server/challenges";

export const DELETE = authed<{ id: string }>(async (_req, user, { id }) => {
  await cancelChallenge(user.id, id);
  return json({ ok: true });
});
