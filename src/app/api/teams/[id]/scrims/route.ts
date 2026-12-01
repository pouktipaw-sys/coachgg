import { authed, json, readJson } from "@/server/http";
import { createScrim, teamScrims } from "@/server/scrims";

type P = { id: string };
export const GET = authed<P>(async (_req, user, { id }) => json(await teamScrims(user.id, id)));
export const POST = authed<P>(async (req, user, { id }) => json({ scrim: await createScrim(user.id, id, await readJson(req)) }, 201));
