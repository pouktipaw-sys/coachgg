// Données publiques de l'overlay OBS (jeton secret dans l'URL, aucune session requise).
import { handler, json } from "@/server/http";
import { overlayData } from "@/server/overlay";

export const GET = handler<{ token: string }>(async (_req, { token }) => {
  const res = json(await overlayData(token));
  res.headers.set("Cache-Control", "no-store");
  return res;
});
