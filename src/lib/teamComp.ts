// Composition d'équipe pendant la sélection des champions : profil de ton équipe et de l'équipe adverse,
// manques à combler (dégâts physiques / magiques, ligne de front, engagement, portée, contrôle) et choix conseillés.
// Données officielles du jeu (Data Dragon : classes et notes attaque / magie / défense), aucune donnée privée.
// Fonctions pures : le serveur leur passe les champions, et la liste « méta » du rôle quand elle existe.

export type CompChampion = { championId: number; name: string; tags: string[]; info?: { attack: number; defense: number; magic: number; difficulty: number } };

export type CompProfile = {
  count: number;
  magicShare: number | null; // part des dégâts magiques (0 à 1), null sans champion
  frontline: number; // tanks et combattants solides
  engage: number; // tanks et supports d'engagement
  ranged: number; // tireurs et mages
  assassins: number;
  tags: Record<string, number>;
};

export type CompNeed = "ap" | "ad" | "frontline" | "engage" | "ranged" | "peel";

const has = (c: CompChampion, t: string) => c.tags.includes(t);

export function compProfile(team: CompChampion[]): CompProfile {
  const tags: Record<string, number> = {};
  for (const c of team) for (const t of c.tags) tags[t] = (tags[t] ?? 0) + 1;
  // Part magique : notes « magie » et « attaque » de Data Dragon, pondérées par le rôle principal du champion.
  let mag = 0;
  let phys = 0;
  for (const c of team) {
    const a = c.info?.attack ?? (has(c, "Marksman") || has(c, "Fighter") ? 7 : 3);
    const m = c.info?.magic ?? (has(c, "Mage") ? 8 : 2);
    mag += m;
    phys += a;
  }
  return {
    count: team.length,
    magicShare: team.length ? Math.round((mag / Math.max(1, mag + phys)) * 100) / 100 : null,
    frontline: team.filter((c) => has(c, "Tank") || (has(c, "Fighter") && (c.info?.defense ?? 5) >= 6)).length,
    engage: team.filter((c) => has(c, "Tank") || (has(c, "Support") && (c.info?.defense ?? 0) >= 5)).length,
    ranged: team.filter((c) => has(c, "Marksman") || has(c, "Mage")).length,
    assassins: team.filter((c) => has(c, "Assassin")).length,
    tags,
  };
}

/** Manques de ton équipe, du plus important au moins important, avec une phrase claire pour chacun. */
export function compNeeds(allies: CompProfile, enemies: CompProfile): { need: CompNeed; text: string }[] {
  const out: { need: CompNeed; text: string }[] = [];
  if (allies.count >= 2 && allies.magicShare != null) {
    if (allies.magicShare < 0.35) out.push({ need: "ap", text: "Presque que des dégâts physiques : l'adversaire n'aura qu'à acheter de l'armure. Prends des dégâts magiques." });
    else if (allies.magicShare > 0.65) out.push({ need: "ad", text: "Presque que des dégâts magiques : l'adversaire n'aura qu'à acheter de la résistance magique. Prends des dégâts physiques." });
  }
  if (allies.count >= 2 && allies.frontline === 0) out.push({ need: "frontline", text: "Personne pour encaisser devant : il manque un tank ou un combattant solide." });
  if (allies.count >= 3 && allies.engage === 0) out.push({ need: "engage", text: "Personne pour lancer les combats : il manque un champion d'engagement." });
  if (allies.count >= 3 && allies.ranged === 0) out.push({ need: "ranged", text: "Aucun dégât à distance : les combats autour des objectifs seront durs." });
  if (enemies.assassins >= 2) out.push({ need: "peel", text: `${enemies.assassins} assassins en face : protège tes tireurs (support protecteur, objets défensifs).` });
  return out;
}

/** Conseils de jeu et d'achat selon la composition adverse. */
export function enemyTips(enemies: CompProfile): string[] {
  const tips: string[] = [];
  if (enemies.count >= 3 && enemies.magicShare != null) {
    if (enemies.magicShare < 0.35) tips.push("Équipe adverse très physique : l'armure rapporte beaucoup.");
    else if (enemies.magicShare > 0.65) tips.push("Équipe adverse très magique : la résistance magique rapporte beaucoup.");
  }
  if (enemies.frontline >= 3) tips.push("Beaucoup de tanks en face : prévois des dégâts en % des PV et de la pénétration.");
  if (enemies.engage >= 2) tips.push("Beaucoup d'engagement en face : reste groupé et garde tes sorts de fuite.");
  if (enemies.ranged >= 3 && enemies.frontline <= 1) tips.push("Équipe adverse fragile et à distance : un engagement rapide la punit.");
  return tips;
}

/** Un champion comble-t-il ce manque ? */
export function fills(c: CompChampion, need: CompNeed): boolean {
  switch (need) {
    case "ap":
      return (c.info?.magic ?? 0) >= 7 || has(c, "Mage");
    case "ad":
      return (c.info?.attack ?? 0) >= 7 || has(c, "Marksman");
    case "frontline":
      return has(c, "Tank") || (has(c, "Fighter") && (c.info?.defense ?? 5) >= 6);
    case "engage":
      return has(c, "Tank");
    case "ranged":
      return has(c, "Marksman") || has(c, "Mage");
    case "peel":
      return has(c, "Support") || has(c, "Tank");
  }
}

/** Classes habituelles par rôle (quand il n'y a pas encore de statistiques méta pour le rôle). */
export const ROLE_TAGS: Record<string, string[]> = {
  TOP: ["Fighter", "Tank"],
  JUNGLE: ["Fighter", "Assassin", "Tank"],
  MIDDLE: ["Mage", "Assassin"],
  BOTTOM: ["Marksman"],
  UTILITY: ["Support"],
};

/**
 * Choix conseillés pour ton rôle : champions qui comblent le plus de manques, puis les plus forts du patch.
 * `pool` = liste méta du rôle (taux de victoire) si elle existe, sinon tous les champions dont la classe convient au rôle.
 */
export function compPicks(
  needs: CompNeed[],
  role: string,
  champions: CompChampion[],
  taken: Set<number>,
  pool: { championId: number; winrate: number }[] = [],
  take = 5,
) {
  if (!needs.length) return [];
  const byId = new Map(champions.map((c) => [c.championId, c]));
  const candidates = pool.length
    ? pool.map((p) => ({ c: byId.get(p.championId), winrate: p.winrate })).filter((x): x is { c: CompChampion; winrate: number } => !!x.c)
    : champions.filter((c) => c.tags[0] && (ROLE_TAGS[role] ?? []).includes(c.tags[0])).map((c) => ({ c, winrate: null as number | null }));
  return candidates
    .filter((x) => !taken.has(x.c.championId))
    .map((x) => {
      const filled = needs.filter((n) => fills(x.c, n));
      return { championId: x.c.championId, name: x.c.name, fills: filled, winrate: x.winrate };
    })
    .filter((x) => x.fills.length > 0)
    .sort((a, b) => b.fills.length - a.fills.length || (b.winrate ?? 0) - (a.winrate ?? 0) || a.name.localeCompare(b.name, "fr"))
    .slice(0, take);
}

export const NEED_FR: Record<CompNeed, string> = {
  ap: "dégâts magiques",
  ad: "dégâts physiques",
  frontline: "ligne de front",
  engage: "engagement",
  ranged: "portée",
  peel: "protection",
};

export function teamComp(input: { role: string | null; allies: CompChampion[]; enemies: CompChampion[]; champions: CompChampion[]; taken: number[]; pool?: { championId: number; winrate: number }[] }) {
  const allies = compProfile(input.allies);
  const enemies = compProfile(input.enemies);
  const needs = compNeeds(allies, enemies);
  return {
    allies,
    enemies,
    needs,
    enemyTips: enemyTips(enemies),
    picks: input.role ? compPicks(needs.map((n) => n.need), input.role, input.champions, new Set(input.taken), input.pool ?? []).map((p) => ({ ...p, fills: p.fills.map((f) => NEED_FR[f]) })) : [],
  };
}
