import { authed, json, readJson } from "@/server/http";
import { listNotes, saveNote } from "@/server/notebook";

export const GET = authed(async (_req, user) => json({ notes: await listNotes(user.id) }));
export const POST = authed(async (req, user) => json({ note: await saveNote(user.id, await readJson(req)) }, 201));
