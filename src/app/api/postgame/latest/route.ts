// Dernier bilan d'après-partie (site et application PC).
import { authedOrDevice, json } from "@/server/http";
import { latestPostGame, postGameText } from "@/server/postgame";

export const GET = authedOrDevice(async (req, user) => {
  const since = new URL(req.url).searchParams.get("since");
  const b = await latestPostGame(user.id, since && !Number.isNaN(Date.parse(since)) ? { since: new Date(since) } : {});
  return json({ postgame: b, text: b ? postGameText(b) : null });
});
