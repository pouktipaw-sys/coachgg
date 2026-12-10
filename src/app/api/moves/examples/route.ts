// « Voir ce coup » : exemples vidéo du coup proposé (tes bonnes actions, la communauté, YouTube).
import { authed, json } from "@/server/http";
import { badRequest } from "@/server/errors";
import { isMove } from "@/lib/coaching/moves";
import { moveExamples } from "@/server/moveExamples";

export const GET = authed(async (req, user) => {
  const url = new URL(req.url);
  const move = url.searchParams.get("move");
  if (!isMove(move)) throw badRequest("Coup inconnu.");
  const champion = url.searchParams.get("champion")?.slice(0, 40) || null;
  return json({ examples: await moveExamples(user.id, move, champion) });
});
