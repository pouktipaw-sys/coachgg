import { authed, json } from "@/server/http";
import { deleteScoutReport, getScoutReport } from "@/server/scouting";

type P = { id: string };

export const GET = authed<P>(async (_req, user, { id }) => json({ report: await getScoutReport(user.id, id) }));
export const DELETE = authed<P>(async (_req, user, { id }) => {
  await deleteScoutReport(user.id, id);
  return json({ ok: true });
});
