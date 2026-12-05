// Aide à la sélection (site et application PC pendant la sélection des champions) :
// contres, meilleurs choix, bannissements (statistiques méta) et composition d'équipe (toujours disponible).
import { z } from "zod";
import { authedOrDevice, json } from "@/server/http";
import { currentPatch, draftAdvice, metaTierList } from "@/server/meta";
import { ddChampions, findChampion } from "@/server/riot/ddragon";
import { teamComp, type CompChampion } from "@/lib/teamComp";

const ids = (s: string | undefined, max = 20) => (s ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, max);

export const GET = authedOrDevice(async (req) => {
  const sp = new URL(req.url).searchParams;
  const q = z
    .object({
      role: z.enum(["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]),
      enemy: z.coerce.number().int().positive().optional(),
      taken: z.string().max(200).optional(),
      allies: z.string().max(100).optional(),
      enemies: z.string().max(100).optional(),
    })
    .parse({ role: sp.get("role"), enemy: sp.get("enemy") ?? undefined, taken: sp.get("taken") ?? undefined, allies: sp.get("allies") ?? undefined, enemies: sp.get("enemies") ?? undefined });
  const taken = ids(q.taken);
  const advice = await draftAdvice({ role: q.role, enemyLaner: q.enemy ?? null, taken });
  const champs = await ddChampions().catch(() => []);
  const named = <T extends { championId: number }>(l: T[]) => l.map((x) => ({ ...x, name: findChampion(champs, x.championId)?.name ?? `#${x.championId}` }));

  // Composition d'équipe : classes et notes officielles des champions ; choix conseillés dans la liste méta du rôle si elle existe.
  const all: CompChampion[] = champs.map((c) => ({ championId: Number(c.key), name: c.name, tags: c.tags, info: c.info }));
  const byId = new Map(all.map((c) => [c.championId, c]));
  const pick = (l: number[]) => l.map((id) => byId.get(id)).filter((c): c is CompChampion => !!c);
  const patch = advice?.patch ?? (await currentPatch().catch(() => null));
  const pool = patch ? (await metaTierList(patch).catch(() => ({ rows: [] as { role: string; championId: number; winrate: number }[] }))).rows.filter((r) => r.role === q.role) : [];
  const comp = all.length ? teamComp({ role: q.role, allies: pick(ids(q.allies, 5)), enemies: pick(ids(q.enemies, 5)), champions: all, taken, pool }) : null;

  return json({ advice: advice && { ...advice, counters: named(advice.counters), best: named(advice.best), bans: named(advice.bans) }, comp });
});
