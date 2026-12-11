import { authed, json, readJson } from "@/server/http";
import { requireAdmin } from "@/server/admin";
import { getPilotSettings, savePilotSettings } from "@/server/pilot/settings";

export const GET = authed(async (_req, user) => {
  requireAdmin(user);
  return json(await getPilotSettings());
});

export const PUT = authed(async (req, user) => {
  requireAdmin(user);
  return json(await savePilotSettings(await readJson(req)));
});
