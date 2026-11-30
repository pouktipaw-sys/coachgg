// Changements chiffrés entre deux versions des données officielles (fonctions pures, testées) :
// • champions : statistiques de base, et pour chaque sort récupération, coût, portée, valeurs et texte ;
// • objets : nouveaux, retirés, prix et statistiques.
// Chaque changement porte un sens (+1 renforcement, −1 affaiblissement, 0 neutre ou mixte) ; le verdict d'un
// champion en découle. Les données officielles ne contiennent pas tout (certains changements ne sont que dans les
// notes de patch) : c'est une mesure, pas un résumé exhaustif.
type Spell = { name: string; cooldownBurn?: string; costBurn?: string; rangeBurn?: string; tooltip?: string; effectBurn?: (string | null)[] };
type Champ = { name: string; stats?: Record<string, number>; spells: Spell[]; passive?: { name?: string; description?: string } };

export type Dir = 1 | -1 | 0;
export type Change = { text: string; dir: Dir };
export type Verdict = "buff" | "nerf" | "adjust";

const STAT_FR: Record<string, string> = {
  hp: "PV de base", hpperlevel: "PV par niveau", mp: "Mana de base", mpperlevel: "Mana par niveau", movespeed: "Vitesse de déplacement",
  armor: "Armure", armorperlevel: "Armure par niveau", spellblock: "Résistance magique", spellblockperlevel: "Résistance magique par niveau",
  attackrange: "Portée d'attaque", hpregen: "Régénération de PV", mpregen: "Régénération de mana", attackdamage: "Dégâts d'attaque",
  attackdamageperlevel: "Dégâts d'attaque par niveau", attackspeed: "Vitesse d'attaque", attackspeedperlevel: "Vitesse d'attaque par niveau",
};
const KEYS = ["Q", "W", "E", "R"];
const fr = (x: number | string) => String(x).replace(/\./g, ",");

/** « 10/9/8 » → [10, 9, 8] ; null si une valeur n'est pas numérique. */
function nums(burn: string): number[] | null {
  const v = burn.split("/").map((x) => Number(x));
  return v.every((x) => Number.isFinite(x)) ? v : null;
}

/** Sens d'une évolution de série : +1 si toutes les valeurs augmentent ou restent, −1 si elles baissent, 0 si mixte. */
export function trend(a: string, b: string): Dir {
  const x = nums(a);
  const y = nums(b);
  if (!x || !y) return 0;
  const n = Math.max(x.length, y.length);
  let up = false;
  let down = false;
  for (let i = 0; i < n; i++) {
    const p = x[Math.min(i, x.length - 1)]!;
    const q = y[Math.min(i, y.length - 1)]!;
    if (q > p) up = true;
    if (q < p) down = true;
  }
  return up && !down ? 1 : down && !up ? -1 : 0;
}

export function championChangeList(before: Champ, after: Champ): Change[] {
  const out: Change[] = [];
  for (const [k, label] of Object.entries(STAT_FR)) {
    const a = before.stats?.[k];
    const b = after.stats?.[k];
    if (a != null && b != null && Math.abs(a - b) > 1e-9) out.push({ text: `${label} : ${fr(a)} → ${fr(b)}`, dir: b > a ? 1 : -1 });
  }
  after.spells.forEach((sp, i) => {
    const old = before.spells[i];
    if (!old) return;
    const k = `${KEYS[i]} (${sp.name})`;
    // [libellé, avant, après, unité, sens favorable (+1 : plus c'est haut, mieux c'est)]
    const parts: [string, string | undefined, string | undefined, string, Dir][] = [
      ["récupération", old.cooldownBurn, sp.cooldownBurn, " s", -1],
      ["coût", old.costBurn, sp.costBurn, "", -1],
      ["portée", old.rangeBurn, sp.rangeBurn, "", 1],
    ];
    let numeric = false;
    for (const [label, a, b, unit, good] of parts) {
      if (a && b && a !== b && a !== "0" && b !== "0") {
        numeric = true;
        out.push({ text: `${k} : ${label} ${fr(a)} → ${fr(b)}${unit}`, dir: (trend(a, b) * good) as Dir });
      }
    }
    const ea = (old.effectBurn ?? []).join("|");
    const eb = (sp.effectBurn ?? []).join("|");
    if (ea && eb && ea !== eb) {
      numeric = true;
      out.push({ text: `${k} : valeurs du sort modifiées`, dir: 0 });
    }
    if (!numeric && old.tooltip && sp.tooltip && old.tooltip !== sp.tooltip) out.push({ text: `${k} : description du sort modifiée`, dir: 0 });
  });
  if (before.passive?.description && after.passive?.description && before.passive.description !== after.passive.description)
    out.push({ text: `Passif (${after.passive.name ?? "—"}) : description modifiée`, dir: 0 });
  return out;
}

/** Version texte (notifications de patch). */
export function championChanges(before: Champ, after: Champ): string[] {
  return championChangeList(before, after).map((c) => c.text);
}

export function verdict(changes: Change[]): Verdict {
  const pos = changes.some((c) => c.dir > 0);
  const neg = changes.some((c) => c.dir < 0);
  if (pos && !neg) return "buff";
  if (neg && !pos) return "nerf";
  return "adjust";
}

// ───────────── Objets ─────────────
type Item = { name: string; gold: { total: number; purchasable: boolean }; stats?: Record<string, number>; maps?: Record<string, boolean>; tags?: string[] };

const ITEM_STAT_FR: Record<string, string> = {
  FlatHPPoolMod: "PV", FlatMPPoolMod: "Mana", FlatPhysicalDamageMod: "Dégâts d'attaque", FlatMagicDamageMod: "Puissance",
  FlatArmorMod: "Armure", FlatSpellBlockMod: "Résistance magique", PercentAttackSpeedMod: "Vitesse d'attaque",
  FlatCritChanceMod: "Coups critiques", PercentMovementSpeedMod: "Vitesse de déplacement (%)", FlatMovementSpeedMod: "Vitesse de déplacement",
  PercentLifeStealMod: "Vol de vie", FlatHPRegenMod: "Régénération de PV",
};

/** Objet de la Faille de l'invocateur, achetable : les seuls qu'on compare. */
const onRift = (it: Item) => it.gold.purchasable && it.maps?.["11"] !== false && !(it.tags ?? []).includes("Trinket");

export type ItemChange = { id: string; name: string; kind: "new" | "removed" | "changed"; changes: Change[] };

export function itemChanges(before: Record<string, Item>, after: Record<string, Item>): ItemChange[] {
  const out: ItemChange[] = [];
  const names = (m: Record<string, Item>) => new Set(Object.values(m).filter(onRift).map((i) => i.name));
  const beforeNames = names(before);
  const afterNames = names(after);
  for (const [id, it] of Object.entries(after)) {
    if (!onRift(it)) continue;
    const old = before[id];
    if (!old || !onRift(old)) {
      if (!beforeNames.has(it.name)) out.push({ id, name: it.name, kind: "new", changes: [{ text: `Prix : ${it.gold.total} PO`, dir: 0 }] });
      continue;
    }
    const changes: Change[] = [];
    if (old.gold.total !== it.gold.total) changes.push({ text: `Prix : ${old.gold.total} → ${it.gold.total} PO`, dir: it.gold.total < old.gold.total ? 1 : -1 });
    const keys = new Set([...Object.keys(old.stats ?? {}), ...Object.keys(it.stats ?? {})]);
    for (const k of keys) {
      const a = old.stats?.[k] ?? 0;
      const b = it.stats?.[k] ?? 0;
      if (Math.abs(a - b) > 1e-9) changes.push({ text: `${ITEM_STAT_FR[k] ?? k} : ${fr(Math.round(a * 1000) / 1000)} → ${fr(Math.round(b * 1000) / 1000)}`, dir: b > a ? 1 : -1 });
    }
    if (changes.length) out.push({ id, name: it.name, kind: "changed", changes });
  }
  for (const [id, it] of Object.entries(before)) {
    if (!onRift(it)) continue;
    const now = after[id];
    if ((!now || !onRift(now)) && !afterNames.has(it.name)) out.push({ id, name: it.name, kind: "removed", changes: [] });
  }
  // Doublons d'identifiants (variantes d'un même objet) : un seul par nom et par type.
  const seen = new Set<string>();
  return out.filter((c) => (seen.has(`${c.kind}:${c.name}`) ? false : (seen.add(`${c.kind}:${c.name}`), true)));
}
