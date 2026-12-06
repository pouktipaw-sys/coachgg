// Relecture pilotée : état (spectateurs, interrogé chaque seconde), mise à jour (pilote), fin (pilote).
import { authed, json, readJson } from "@/server/http";
import { endWatch, updateWatch, watchState } from "@/server/teamReview";

type P = { id: string };
export const GET = authed<P>(async (_req, user, { id }) => {
  const res = json({ state: await watchState(user.id, id) });
  res.headers.set("Cache-Control", "no-store");
  return res;
});
export const PUT = authed<P>(async (req, user, { id }) => json({ ok: !!(await updateWatch(user.id, id, await readJson(req))) }));
export const DELETE = authed<P>(async (_req, user, { id }) => {
  await endWatch(user.id, id);
  return json({ ok: true });
});
