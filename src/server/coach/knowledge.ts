// Connaissances du jeu pour le coach : chaque fonction renvoie une source citable (texte + lien), construite à
// partir des données officielles (Data Dragon), des statistiques méta collectées, du dernier patch et des parties
// de l'utilisateur. Utilisées comme outils par le mode IA et directement par le mode sans IA.
import { prisma } from "../db";
import { metaBuild, metaVersus } from "../meta";
import { latestChangesFor, patchReport, patchVersions } from "../knowledge";
import { ddChampionDetail, ddChampions, ddItems, ddRunes, ddText, findChampion, isFinishedItem, normChamp, type DdChampion } from "../riot/ddragon";
import { userGames } from "../riot/explorer";
import { byOpponent, summarize } from "@/lib/riot/insights";
import { championHistory, patchLabel, REGIONS } from "@/lib/knowledge/champions";
import { parseRunePageKey } from "@/lib/riot/meta";
import type { Source } from "./context";

export const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;
const ROLE_FR: Record<string, string> = { TOP: "haut", JUNGLE: "jungle", MIDDLE: "milieu", BOTTOM: "tireur", UTILITY: "soutien" };
const VERDICT_FR = { buff: "renforcé", nerf: "affaibli", adjust: "ajusté" } as const;
const n1 = (x: number | null | undefined) => (x == null ? "n.d." : String(x).replace(".", ","));

export class UnknownChampion extends Error {}

async function champ(q: string): Promise<DdChampion> {
  const c = findChampion(await ddChampions(), q.trim());
  if (!c) throw new UnknownChampion(`Champion inconnu : « ${q} ».`);
  return c;
}

/** Fiche officielle : statistiques, sorts (récupérations, coûts, portées), conseils de Riot pour et contre. */
export async function championInfo(q: string): Promise<Source> {
  const base = await champ(q);
  const c = await ddChampionDetail(base.id);
  const h = championHistory(c.id);
  const keys = ["Q", "W", "E", "R"];
  const st = c.stats ?? {};
  const text = [
    `${c.name}, ${c.title}. Classes : ${c.tags.join(", ")}. Région : ${h.region ? REGIONS[h.region].label : "inconnue"}${h.released ? ` ; sorti le ${h.released}` : ""}.`,
    `Difficulté ${c.info.difficulty}/10 ; attaque ${c.info.attack}, défense ${c.info.defense}, magie ${c.info.magic}.`,
    `Statistiques de base : PV ${st.hp} (+${st.hpperlevel}/niv), armure ${st.armor}, RM ${st.spellblock}, dégâts ${st.attackdamage}, portée ${st.attackrange}, vitesse ${st.movespeed}.`,
    `Passif — ${c.passive.name} : ${ddText(c.passive.description).slice(0, 300)}`,
    ...c.spells.map((s, i) => `${keys[i]} — ${s.name} (récupération ${s.cooldownBurn ?? "?"} s, coût ${s.costBurn ?? "?"}, portée ${s.rangeBurn ?? "?"}) : ${ddText(s.description).slice(0, 280)}`),
    c.allytips.length ? `Conseils officiels pour le jouer : ${c.allytips.join(" | ")}` : "",
    c.enemytips.length ? `Conseils officiels pour l'affronter : ${c.enemytips.join(" | ")}` : "",
  ].filter(Boolean).join("\n");
  return { id: `champion:${c.id}`, kind: "champion", title: `Fiche ${c.name}`, link: `/app/champions/${c.id}`, text };
}

/** Build méta (parties classées collectées) : taux de victoire, objets, runes, ordre des sorts, contres. */
export async function championMeta(q: string, roleIn?: string | null): Promise<Source> {
  const c = await champ(q);
  const role = roleIn && (ROLES as readonly string[]).includes(roleIn) ? roleIn : undefined;
  const m = await metaBuild(Number(c.key), role).catch(() => null);
  if (!m) return { id: `meta:${c.id}`, kind: "meta", title: `Méta ${c.name}`, link: `/app/champions/${c.id}`, text: `Aucune statistique méta collectée pour ${c.name} (la collecte de parties classées est désactivée ou l'échantillon est vide).` };
  const [items, runes, champs] = await Promise.all([ddItems().catch(() => ({}) as Awaited<ReturnType<typeof ddItems>>), ddRunes().catch(() => []), ddChampions()]);
  const runeName = new Map(runes.flatMap((t) => [[t.id, t.name] as const, ...t.slots.flatMap((s) => s.runes.map((r) => [r.id, r.name] as const))]));
  const champName = (id: number) => champs.find((x) => Number(x.key) === id)?.name ?? `#${id}`;
  const itemName = (id: number | string) => items[String(id)]?.name ?? `objet ${id}`;
  const finished = m.items.filter((i) => isFinishedItem(items[String(i.itemId)])).slice(0, 6);
  const page = m.runes[0] ? parseRunePageKey(m.runes[0].pageKey) : null;
  const text = [
    `${c.name} au rôle ${ROLE_FR[m.role] ?? m.role}, patch ${m.patch.split(":")[0]} : ${m.games} parties, ${n1(m.winrate)} % de victoires. Autres rôles : ${m.roles.map((r) => `${ROLE_FR[r.role] ?? r.role} (${r.games})`).join(", ")}.`,
    finished.length ? `Objets finis les plus joués : ${finished.map((i) => `${itemName(i.itemId)} (${i.pickrate} % des parties, ${n1(i.winrate)} % de victoires)`).join(" ; ")}.` : "",
    m.core[0] ? `Ordre d'achat le plus courant : ${m.core[0].key.split(">").map(itemName).join(" → ")} (${n1(m.core[0].winrate)} % de victoires).` : "",
    page ? `Runes les plus jouées : ${page.selectedPerkIds.slice(0, 6).map((id) => runeName.get(id) ?? id).join(", ")} (${n1(m.runes[0]!.winrate)} % de victoires).` : "",
    m.skills[0] ? `Ordre de montée des sorts : ${m.skills[0].key}.` : "",
    m.strongAgainst.length ? `Matchups favorables : ${m.strongAgainst.map((x) => `${champName(x.opponentId)} (${n1(x.winrate)} %, ${x.games} parties)`).join(", ")}.` : "",
    m.weakAgainst.length ? `Matchups difficiles : ${m.weakAgainst.map((x) => `${champName(x.opponentId)} (${n1(x.winrate)} %, ${x.games} parties)`).join(", ")}.` : "",
  ].filter(Boolean).join("\n");
  return { id: `meta:${c.id}:${m.role}`, kind: "meta", title: `Méta ${c.name} (${ROLE_FR[m.role] ?? m.role})`, link: `/app/champions/${c.id}?role=${m.role}`, text };
}

/** Matchup : résultats méta de la confrontation, conseils officiels des deux côtés, historique du joueur. */
export async function matchup(userId: string, q: string, opponentQ: string, roleIn?: string | null): Promise<Source> {
  const [a, b] = await Promise.all([champ(q), champ(opponentQ)]);
  const [da, db] = await Promise.all([ddChampionDetail(a.id), ddChampionDetail(b.id)]);
  const meta = await metaBuild(Number(a.key), roleIn ?? undefined).catch(() => null);
  const vs = meta ? await metaVersus(Number(a.key), meta.role, Number(b.key), meta.patch).catch(() => null) : null;
  const items = vs?.core ? await ddItems().catch(() => ({}) as Awaited<ReturnType<typeof ddItems>>) : null;
  const mine = (await userGames([userId])).filter((g) => normChamp(g.championName) === normChamp(a.name) && g.opponent && normChamp(g.opponent) === normChamp(b.name));
  const s = summarize(mine);
  const text = [
    `${a.name} contre ${b.name}.`,
    vs ? `Parties classées collectées (patch ${meta!.patch.split(":")[0]}, rôle ${ROLE_FR[meta!.role] ?? meta!.role}) : ${vs.games} parties, ${n1(vs.winrate)} % de victoires pour ${a.name}.${vs.core && items ? ` Build le plus joué dans ce matchup : ${vs.core.key.split(">").map((id) => items[id]?.name ?? id).join(" → ")} (${n1(vs.core.winrate)} %).` : ""}` : "Pas assez de parties méta collectées sur ce matchup.",
    db.enemytips.length ? `Conseils officiels pour affronter ${b.name} : ${db.enemytips.join(" | ")}` : "",
    da.allytips.length ? `Conseils officiels pour jouer ${a.name} : ${da.allytips.join(" | ")}` : "",
    `Sorts de ${b.name} : ${db.spells.map((sp, i) => `${["Q", "W", "E", "R"][i]} ${sp.name} (récupération ${sp.cooldownBurn ?? "?"} s)`).join(" ; ")}.`,
    mine.length ? `Tes parties dans ce matchup : ${s.games} (${s.wins} victoires), KDA ${n1(s.kda)}, ${n1(s.csMin)} CS/min.` : "Tu n'as aucune partie enregistrée dans ce matchup.",
  ].filter(Boolean).join("\n");
  return { id: `matchup:${a.id}:${b.id}`, kind: "meta", title: `${a.name} contre ${b.name}`, link: `/app/champions/${a.id}?vs=${b.id}`, text };
}

/** Dernier patch : changements d'un champion, ou résumé global (avec les champions de l'utilisateur). */
export async function patchNews(userId: string, q?: string | null): Promise<Source> {
  if (q) {
    const c = await champ(q);
    const r = await latestChangesFor(c.id);
    if (!r) throw new Error("Patch indisponible.");
    const text = r.isNew
      ? `${c.name} est un nouveau champion du patch ${r.version}.`
      : r.change
        ? `Patch ${r.version} (comparé au ${r.previous}) : ${c.name} est ${VERDICT_FR[r.change.verdict]}. Changements mesurés : ${r.change.changes.map((x) => x.text).join(" ; ")}.`
        : `Patch ${r.version} : aucun changement chiffré pour ${c.name} dans les données officielles (un changement purement textuel reste possible).`;
    return { id: `patch:${r.version}:${c.id}`, kind: "patch", title: `Patch ${r.version} — ${c.name}`, link: `/app/knowledge?tab=patchs&v=${r.version}`, text };
  }
  const v = (await patchVersions())[0];
  if (!v) throw new Error("Patch indisponible.");
  const r = await patchReport(v);
  const mine = await myChampionIds(userId);
  const mineChanges = r.champions.filter((c) => mine.has(c.id));
  const list = (verdict: "buff" | "nerf" | "adjust") => r.champions.filter((c) => c.verdict === verdict).map((c) => c.name).slice(0, 15).join(", ") || "aucun";
  const label = patchLabel(r.version);
  const text = [
    `Patch ${label}${r.previous ? ` (comparé au ${patchLabel(r.previous)})` : ""}${r.date ? `, sorti vers le ${r.date}` : ""}.`,
    r.newChampions.length ? `Nouveau(x) champion(s) : ${r.newChampions.map((c) => `${c.name}, ${c.title}`).join(" ; ")}.` : "",
    `Renforcés : ${list("buff")}. Affaiblis : ${list("nerf")}. Ajustés : ${list("adjust")}.`,
    r.items.length ? `Objets : ${r.items.slice(0, 12).map((i) => `${i.name} (${i.kind === "new" ? "nouveau" : i.kind === "removed" ? "retiré" : i.changes.map((x) => x.text).join(", ")})`).join(" ; ")}.` : "",
    mineChanges.length ? `Champions du joueur concernés : ${mineChanges.map((c) => `${c.name} ${VERDICT_FR[c.verdict]} (${c.changes.map((x) => x.text).join(", ")})`).join(" ; ")}.` : "Aucun champion du joueur n'a de changement chiffré.",
  ].filter(Boolean).join("\n");
  return { id: `patch:${label}`, kind: "patch", title: `Patch ${label}`, link: `/app/knowledge?tab=patchs&v=${label}`, text };
}

/** Statistiques du joueur sur un champion (ou sur tout son vivier) : résultats, KDA, farm, adversaires. */
export async function playerChampionStats(userId: string, q?: string | null): Promise<Source> {
  const games = await userGames([userId]);
  if (q) {
    const c = await champ(q);
    const mine = games.filter((g) => normChamp(g.championName) === normChamp(c.name) || normChamp(g.championName) === normChamp(c.id));
    const s = summarize(mine);
    const opp = byOpponent(mine, 1).slice(0, 8);
    const text = mine.length
      ? [
          `Parties du joueur sur ${c.name} : ${s.games} (${s.wins} victoires, ${s.winrate} %). KDA ${n1(s.kda)} ; ${n1(s.killsAvg)}/${n1(s.deathsAvg)} éliminations/morts en moyenne ; ${n1(s.csMin)} CS/min.`,
          opp.length ? `Par adversaire de voie : ${opp.map((o) => `${o.name} ${o.wins}/${o.games}`).join(", ")}.` : "",
        ].filter(Boolean).join("\n")
      : `Le joueur n'a aucune partie enregistrée sur ${c.name}.`;
    return { id: `mystats:${c.id}`, kind: "pool", title: `Tes stats sur ${c.name}`, link: `/app/champions/${c.id}`, text };
  }
  return poolSource(games);
}

/** Vivier de champions (tous ses matchs) : utilisé dans le contexte permanent du coach. */
export function poolSource(games: Awaited<ReturnType<typeof userGames>>): Source {
  const by = new Map<string, typeof games>();
  for (const g of games) by.set(g.championName, [...(by.get(g.championName) ?? []), g]);
  const rows = [...by.entries()].map(([name, gs]) => ({ name, s: summarize(gs) })).sort((a, b) => b.s.games - a.s.games).slice(0, 10);
  const all = summarize(games);
  const roles = new Map<string, number>();
  for (const g of games) if (g.role) roles.set(g.role, (roles.get(g.role) ?? 0) + 1);
  const text = games.length
    ? [
        `${all.games} partie(s) enregistrée(s) : ${all.winrate} % de victoires, KDA ${n1(all.kda)}, ${n1(all.deathsAvg)} morts/partie, ${n1(all.csMin)} CS/min.`,
        roles.size ? `Rôles : ${[...roles.entries()].sort((a, b) => b[1] - a[1]).map(([r, n]) => `${ROLE_FR[r] ?? r} ${n}`).join(", ")}.` : "",
        `Champions les plus joués : ${rows.map((r) => `${r.name} ${r.s.games} parties (${r.s.winrate} %, KDA ${n1(r.s.kda)}, ${n1(r.s.csMin)} CS/min)`).join(" ; ")}.`,
      ].filter(Boolean).join("\n")
    : "Aucune partie enregistrée.";
  return { id: "pool", kind: "pool", title: "Ton vivier de champions", link: "/app/matches", text };
}

async function myChampionIds(userId: string) {
  const [profile, played, champs] = await Promise.all([
    prisma.playerProfile.findUnique({ where: { userId }, select: { favoriteChampions: true } }),
    prisma.matchParticipant.groupBy({ by: ["championName"], where: { userId, match: { isDemo: false } }, _count: { _all: true } }),
    ddChampions(),
  ]);
  return new Set([...(profile?.favoriteChampions ?? []), ...played.map((p) => p.championName)].map((n) => findChampion(champs, n)?.id).filter((x): x is string => !!x));
}

/** Champions cités dans une question (« Comment jouer Ahri contre Zed ? » → [Ahri, Zed]), dans l'ordre. */
export async function championsInText(text: string): Promise<DdChampion[]> {
  const champs = await ddChampions().catch(() => [] as DdChampion[]);
  const t = ` ${text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ")} `;
  const hits: { c: DdChampion; at: number }[] = [];
  for (const c of champs) {
    const names = new Set([c.name, c.id].map((n) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()));
    for (const n of names) {
      if (n.length < 2) continue;
      const at = t.indexOf(` ${n} `);
      if (at >= 0) {
        hits.push({ c, at });
        break;
      }
    }
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.c);
}
