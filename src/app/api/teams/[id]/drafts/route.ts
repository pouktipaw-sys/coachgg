import { authed, json, readJson } from "@/server/http";
import { saveDraft, teamDrafts } from "@/server/scrims";

type P = { id: string };
export const GET = authed<P>(async (_req, user, { id }) => json({ drafts: await teamDrafts(user.id, id) }));
export const POST = authed<P>(async (req, user, { id }) => json({ draft: await saveDraft(user.id, id, await readJson(req)) }, 201));
