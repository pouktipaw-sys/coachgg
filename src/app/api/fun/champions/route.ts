// Espace détente : liste officielle des champions (Data Dragon, en français) pour les jeux.
import { authed, json } from "@/server/http";
import { ddChampions, ddVersion } from "@/server/riot/ddragon";

export const GET = authed(async () => {
  const [version, champs] = await Promise.all([ddVersion(), ddChampions()]);
  return json({ version, champions: champs.map((c) => ({ id: c.id, key: c.key, name: c.name, title: c.title })) });
});
