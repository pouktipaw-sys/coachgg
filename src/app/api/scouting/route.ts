import { authed, json, readJson } from "@/server/http";
import { createScoutReport, listScoutReports } from "@/server/scouting";

// Un rapport interroge Riot pour chaque joueur (parties, timelines du jungler) : peut prendre une minute.
export const maxDuration = 300;

export const GET = authed(async (_req, user) => json({ reports: await listScoutReports(user.id) }));
export const POST = authed(async (req, user) => {
  const r = await createScoutReport(user.id, await readJson(req));
  return json({ report: { id: r.id } }, 201);
});
