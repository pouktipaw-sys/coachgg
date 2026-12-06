// Détecteur de conseils « évidents » : un conseil que n'importe qui pourrait donner sans avoir vu la partie.
// Règle : un bon conseil s'accroche à au moins un élément PRÉCIS de cette mort (timing, chiffre, sort,
// état de vague, objectif, champion, lieu). Une phrase toute faite sans accroche est refusée et renvoyée
// à l'IA pour être réécrite.

/** `\b` de JavaScript ignore les lettres accentuées (« écrase », « étourdi ») : frontière de mot Unicode à la place. */
const B = String.raw`(?:(?<![\p{L}\p{N}_])(?=[\p{L}\p{N}_])|(?<=[\p{L}\p{N}_])(?![\p{L}\p{N}_]))`;
const u = (re: RegExp) => new RegExp(re.source.replace(/\\b/g, B), re.flags.includes("u") ? re.flags : re.flags + "u");

const GENERIC: [RegExp, string][] = ([
  [/\b(regarde|surveille|check)(r|s)?\b.{0,20}\bminimap\b/i, "« regarde ta minimap »"],
  [/\butilise(r|s)?\b.{0,12}\bminimap\b/i, "« utilise la minimap »"],
  [/\bjoue(r|s)?\b.{0,10}\b(plus )?(safe|prudemment|prudent|sûr)\b/i, "« joue plus safe »"],
  [/\b(sois|reste|être)\b.{0,10}\bprudent/i, "« sois prudent »"],
  [/\bfais(\s|-)?(plus )?attention\b/i, "« fais attention »"],
  [/\bpose(r|s)?\b.{0,10}\b(plus de |des )?(balises|wards)\b/i, "« pose plus de balises »"],
  [/\b(ne )?(t'|te )?(avance|surexpose|overextend)(r|s)? pas( trop)?\b/i, "« ne t'avance pas »"],
  [/\breste(r)?\b.{0,10}\bavec (ton|ton équipe|tes alliés|l'équipe)\b/i, "« reste avec ton équipe »"],
  [/\b(communique|ping)(r|s)?\b.{0,15}\b(plus|avec)\b/i, "« communique plus »"],
  [/\bmeurs? moins\b/i, "« meurs moins »"],
  [/\bplace(-| )toi mieux\b/i, "« place-toi mieux »"],
  [/\bgarde(r|s)? (ton|un|tes) (sort|sorts) de (fuite|survie)\b/i, "« garde ton sort de fuite »"],
] as [RegExp, string][]).map(([re, l]) => [u(re), l]);

/** Accroches : ce qui rend un conseil propre à CETTE mort. */
const ANCHORS: RegExp[] = [
  /\d/, // chiffre : timing (12:40), secondes, niveaux, or, distance, nombre d'ennemis
  /\b(vague|sbires?|gel(er|é)?|freeze|écras|crash|slow push|poussée lente|canon)\w*/i,
  /\b(flash|embrasement|ignite|téléportation|tp|fatigue|exhaust|barrière|soins?|châtiment|smite|purge)\b/i,
  /\b(ultime|ulti|son r\b|ton r\b|recharge|cooldown|grappin|saut|stun|étourdi|contrôle|engagement)\w*/i,
  /\b(dragon|drake|nashor|baron|héraut|larves?|carapateur|scuttle|buff|raptors?|loups|krugs|gromp)\b/i,
  /\b(tribrush|buisson|fleuve|rivière|tour|inhibiteur|jungle (haute|basse|adverse|alliée)|entrée|mur)\w*/i,
  /\b(niveau|palier|objet|or non dépensé)\b/i,
].map(u);

export type Specificity = { specific: boolean; generic: string[]; anchors: number };

/** Le conseil est-il précis ? `names` : champions de la partie (comptent comme accroche). */
export function adviceSpecificity(text: string, names: string[] = []): Specificity {
  const t = String(text || "");
  const generic = GENERIC.filter(([re]) => re.test(t)).map(([, label]) => label);
  let anchors = ANCHORS.filter((re) => re.test(t)).length;
  const low = t.toLowerCase();
  if (names.some((n) => n && n.length > 2 && low.includes(n.toLowerCase()))) anchors++;
  // Évident : aucune accroche, ou une phrase toute faite avec une seule accroche (souvent « la minimap »…).
  const specific = anchors >= 2 || (anchors === 1 && generic.length === 0 && t.length >= 40);
  return { specific, generic, anchors };
}

/** Message de relance envoyé à l'IA quand son conseil est trop générique. */
export function sharpenRequest(advice: string, s: Specificity) {
  return [
    `Ton conseil « ${advice} » est trop générique${s.generic.length ? ` (${s.generic.join(", ")})` : ""} : un joueur pourrait le lire sans avoir vu cette partie.`,
    "Test du coach : un coach Diamant le dirait-il en revoyant CETTE mort ? Sinon, creuse.",
    "Réécris ta réponse complète (même format). Le conseil et l'alternative doivent nommer au moins deux éléments précis vus ou mesurés : timing (mm:ss), sort et son état de recharge, état de la vague, niveau ou palier, objectif et son délai, champion, lieu exact. Explique le pourquoi au moment précis de la mort, en t'appuyant sur la fiche de la bible qui s'applique.",
    "Si les images ne permettent vraiment rien de précis, dis-le dans « uncertainties » et donne le conseil le plus précis que les faits permettent, en confiance LOW.",
  ].join("\n");
}
