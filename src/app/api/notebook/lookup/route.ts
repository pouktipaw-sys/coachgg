// Notes du carnet pour une sélection des champions (site et application PC) : champion et/ou adversaire,
// par identifiant numérique Riot ou par nom.
import { z } from "zod";
import { authedOrDevice, json } from "@/server/http";
import { notesFor } from "@/server/notebook";

export const GET = authedOrDevice(async (req, user) => {
  const sp = new URL(req.url).searchParams;
  const q = z.object({ champion: z.string().max(40).optional(), opponent: z.string().max(40).optional() }).parse({ champion: sp.get("champion") ?? undefined, opponent: sp.get("opponent") ?? undefined });
  return json({ notes: await notesFor(user.id, q.champion, q.opponent) });
});
