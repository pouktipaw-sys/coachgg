import { authed, json, readJson } from "@/server/http";
import { activeChallenge, startChallenge, suggestChallenge } from "@/server/challenges";

export const GET = authed(async (_req, user) => json({ active: await activeChallenge(user.id), suggestion: await suggestChallenge(user.id) }));
export const POST = authed(async (req, user) => json({ challenge: await startChallenge(user.id, await readJson(req).catch(() => ({}))) }, 201));
