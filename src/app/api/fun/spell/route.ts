// Espace détente, « Devine le sort » : icône d'un sort au hasard (Data Dragon) et son champion.
import { authed, json } from "@/server/http";
import { ddChampionDetail, ddChampions, ddVersion } from "@/server/riot/ddragon";

export const GET = authed(async () => {
  const [version, champs] = await Promise.all([ddVersion(), ddChampions()]);
  const c = champs[Math.floor(Math.random() * champs.length)]!;
  const d = await ddChampionDetail(c.id);
  const k = Math.floor(Math.random() * (d.spells.length + 1));
  const spell = k < d.spells.length ? { name: d.spells[k]!.name, key: "QWER"[k]!, image: `https://ddragon.leagueoflegends.com/cdn/${version}/img/spell/${d.spells[k]!.image.full}` } : { name: d.passive.name, key: "Passif", image: `https://ddragon.leagueoflegends.com/cdn/${version}/img/passive/${d.passive.image.full}` };
  return json({ champion: { id: c.id, name: c.name }, spell });
});
