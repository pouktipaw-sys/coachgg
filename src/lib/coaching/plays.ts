// Lexique des coups de Liamsi : les vrais noms de coups que les joueurs utilisent (freeze, slow push, cheater recall,
// TP flank, 1-3-1…), avec QUAND les faire, COMMENT, ce qu'ils RAPPORTENT et leur LIMITE. Écrit par CoachGG.
//
// But : qu'un conseil ne dise plus seulement « recule » mais « tu as fait ça ; il fallait faire ça, afin de ça ; ou tu
// pouvais faire ça. Ça s'appelle un… ». Chaque coup indique aussi le trajet à dessiner sur la minimap (`path`).
//
// Utilisation : `choosePlays` choisit 1 à 3 coups pour un moment, à partir des facteurs mesurés (timeline Riot, suivi
// minimap), du rôle et de la phase ; `playsText` part dans le prompt système de l'IA (avec la bible).
import type { Phase, Role } from "./bible";

export type PlayFamily = "vague" | "macro" | "vision" | "combat" | "micro";

/** Où mène le coup sur la minimap : tour alliée, fontaine, allié le plus proche, objectif, voie latérale, sur place. */
export type PlayPath = "tower" | "fountain" | "ally" | "objective" | "sidelane" | "hold";

export type Play = {
  id: string;
  /** Nom tel que les joueurs le disent (souvent l'anglais), puis le français entre parenthèses si utile. */
  name: string;
  family: PlayFamily;
  definition: string;
  when: string;
  how: string;
  gain: string;
  limit: string;
  /** Facteurs mesurés que ce coup corrige, avec leur poids (3 = réponse directe, 1 = utile). */
  fixes: Partial<Record<string, number>>;
  roles?: Role[];
  phases?: Phase[];
  path: PlayPath;
};

const LANERS: Role[] = ["TOP", "MIDDLE", "BOTTOM"];

export const PLAYS: Play[] = [
  // ───────────── vague ─────────────
  {
    id: "freeze",
    name: "Freeze (geler la vague)",
    family: "vague",
    definition: "Garder la vague juste devant ta tour, hors de sa portée, en ne donnant que le dernier coup aux sbires.",
    when: "Tu es en retard ou menacé de gank, ou tu veux priver l'adversaire de sbires.",
    how: "Laisse 3-4 sbires ennemis de plus que les tiens ; ne tape que pour achever ; si la vague avance trop, tanke les sbires ennemis quelques secondes pour la ramener.",
    gain: "Tu farmes en sécurité près de ta tour, et l'adversaire doit s'avancer sans vision pour farmer : c'est lui qui devient gankable.",
    limit: "Impossible à tenir si la vague adverse est plus petite que la tienne ; casse si tu dois rentrer.",
    fixes: { isolated: 3, level: 3, blind: 1, risky_position: 2 },
    roles: LANERS,
    phases: ["early", "mid"],
    path: "tower",
  },
  {
    id: "slow-push",
    name: "Slow push",
    family: "vague",
    definition: "Tuer seulement les sbires à distance pour que ta vague grossisse sur 2-3 vagues avant d'arriver à la tour adverse.",
    when: "45 à 60 s avant de rentrer, d'aller sur un objectif ou de plonger sous la tour.",
    how: "Tue les 3 sbires lanceurs dès qu'ils arrivent, laisse les mêlées ; la vague suivante s'ajoute ; elle écrase sous la tour au moment où tu pars.",
    gain: "La grosse vague occupe l'adversaire sous sa tour (ou lui fait perdre des sbires) pendant que tu rentres ou que tu vas à l'objectif.",
    limit: "Prend du temps : à préparer à l'avance, pas 10 s avant l'objectif.",
    fixes: { objective_lost: 3, absent_objective: 3, bad_back: 3, missed_back: 2, gold: 1 },
    roles: LANERS,
    path: "objective",
  },
  {
    id: "crash",
    name: "Fast push (crash)",
    family: "vague",
    definition: "Nettoyer la vague le plus vite possible pour qu'elle s'écrase sous la tour adverse.",
    when: "Juste avant de quitter ta voie : rentrer, roam, rejoindre un combat ou un objectif.",
    how: "Sorts de zone et attaques sur toute la vague ; pars dès que tes sbires tapent la tour.",
    gain: "L'adversaire doit nettoyer sous sa tour : tu as ~25-30 s gratuites, sans perdre d'or ni d'expérience.",
    limit: "Te laisse avancé quelques secondes : à faire quand le jungler adverse est vu ailleurs.",
    fixes: { absent_fight: 3, absent_objective: 2, bad_back: 2, cs_drop: 2 },
    roles: LANERS,
    path: "sidelane",
  },
  {
    id: "cheater-recall",
    name: "Cheater recall",
    family: "vague",
    definition: "Écraser la vague sous la tour adverse puis rentrer tout de suite : quand tu reviens, la vague revient vers toi.",
    when: "Tu as l'or d'un objet (≥ 1 300 environ) ou peu de vie, et ta vague peut écraser.",
    how: "Crash la vague, recule hors de vue, rentre ; reviens par ta tour pendant que la vague rebondit vers toi.",
    gain: "Tu achètes sans perdre presque aucun sbire, et tu reviens avec l'objet avant l'adversaire.",
    limit: "Si la vague ne s'écrase pas, tu perds une vague entière sous ta tour.",
    fixes: { gold: 3, missed_back: 3, level: 1 },
    roles: LANERS,
    path: "fountain",
  },
  {
    id: "wave-bounce",
    name: "Wave bounce (rebond de vague)",
    family: "vague",
    definition: "Une grosse vague qui s'écrase sous une tour revient d'elle-même vers l'autre côté de la voie.",
    when: "Après un slow push qui écrase, ou quand l'adversaire a écrasé une grosse vague sous ta tour.",
    how: "Laisse ta tour nettoyer la grosse vague adverse en ne donnant que les derniers coups : la suivante poussera vers lui.",
    gain: "Tu récupères la priorité de voie sans prendre de risque, et tu sais où sera la vague dans 30 s.",
    limit: "Demande de compter les sbires ; un adversaire qui gèle bloque le rebond.",
    fixes: { cs_drop: 2, missed_back: 1, gold: 1 },
    roles: LANERS,
    path: "tower",
  },
  {
    id: "side-farm",
    name: "Farm des voies latérales",
    family: "macro",
    definition: "Aller chercher les vagues qui arrivent sur les voies latérales entre deux objectifs, plutôt que de rester au milieu.",
    when: "Milieu de partie, aucun objectif dans la minute, ta vague mid est poussée.",
    how: "Prends la vague latérale du côté où le prochain objectif apparaîtra, avec ta vision posée, puis reviens 45 s avant.",
    gain: "Or et expérience gratuits, et tu restes du bon côté de la carte pour l'objectif suivant.",
    limit: "Pas sur une voie sans vision quand 3 ennemis ou plus sont invisibles.",
    fixes: { cs_drop: 3, level: 2 },
    phases: ["mid", "late"],
    path: "sidelane",
  },
  // ───────────── vision et jungler ─────────────
  {
    id: "jungle-tracking",
    name: "Track du jungler (suivre le jungler adverse)",
    family: "vision",
    definition: "Déduire où est le jungler adverse à partir de son début de partie, de ses camps et de sa dernière apparition.",
    when: "Dès que tu es avancé dans ta voie ou dans la jungle, et toujours en début de partie (3:15-3:45 : premier gank possible).",
    how: "Note sa dernière apparition ; compte ~15 s pour traverser la moitié de la carte ; s'il était de l'autre côté il y a moins de 20 s, tu peux pousser.",
    gain: "Tu sais quand tu peux t'avancer et quand reculer, au lieu de deviner.",
    limit: "Une estimation : à confirmer avec une balise.",
    fixes: { isolated: 3, blind: 2, risky_position: 3 },
    phases: ["early", "mid"],
    path: "tower",
  },
  {
    id: "no-facecheck",
    name: "Vision avant le brouillard (pas de face-check)",
    family: "vision",
    definition: "Le face-check, c'est entrer dans un buisson ou une zone sombre sans vision : le coup à éviter. On pose une balise, on balaie ou on envoie un sort d'abord.",
    when: "Avant d'entrer dans la jungle adverse, la rivière ou un buisson quand des ennemis sont invisibles.",
    how: "Balise ou Lentille d'oracle avant d'entrer ; sinon un sort qui révèle ; sinon tu fais le tour.",
    gain: "Tu vois le piège avant d'y entrer : l'ennemi perd sa surprise.",
    limit: "Une balise ne voit pas tout ; garde ta Flash pour sortir.",
    fixes: { blind: 3, isolated: 2, risky_position: 2 },
    path: "hold",
  },
  {
    id: "sweep-objective",
    name: "Vision denial (balayer avant l'objectif)",
    family: "vision",
    definition: "Retirer les balises ennemies autour d'un objectif et poser les tiennes 60 à 90 s avant qu'il apparaisse.",
    when: "Une minute avant le dragon, le Nashor ou le Héraut.",
    how: "Lentille d'oracle + balise de contrôle dans le buisson de l'objectif ; les balises dans les entrées de jungle côté ennemi.",
    gain: "L'ennemi arrive à l'objectif à l'aveugle, toi tu le vois arriver : tu choisis le combat.",
    limit: "Il faut la priorité des voies pour entrer dans la zone en sécurité.",
    fixes: { objective_lost: 3, absent_objective: 2, blind: 1 },
    path: "objective",
  },
  {
    id: "counter-gank",
    name: "Counter-gank",
    family: "combat",
    definition: "Arriver sur un gank adverse au moment où il se lance, pour transformer son 2 contre 1 en 2 contre 2.",
    when: "Ton jungler (ou un roamer) est proche et l'ennemi engage sur toi.",
    how: "Recule vers ton allié au lieu de fuir en ligne droite : l'ennemi te suit dans son piège.",
    gain: "Le gank adverse coûte des morts à l'ennemi au lieu de toi.",
    limit: "Ne marche que si ton allié est vraiment à portée : sinon, recule vers ta tour.",
    fixes: { outnumbered: 2, isolated: 1 },
    path: "ally",
  },
  // ───────────── macro et rotations ─────────────
  {
    id: "setup-objective",
    name: "Setup d'objectif (préparer 60 s avant)",
    family: "macro",
    definition: "Écraser les vagues de mid et bot (ou top), rentrer, poser la vision et arriver groupés avant l'apparition de l'objectif.",
    when: "Dans la minute qui précède un dragon, le Nashor, le Héraut ou les larves.",
    how: "Vers −60 s : crash des vagues ; vers −45 s : retour base si besoin ; vers −30 s : vision et placement groupé autour de la fosse.",
    gain: "L'équipe qui arrive la première choisit le combat ; l'autre doit engager à l'aveugle.",
    limit: "Si l'ennemi a la priorité des voies, cède l'objectif et prends autre chose (cross-map).",
    fixes: { objective_lost: 3, absent_objective: 3, bad_back: 2, outnumbered: 1 },
    path: "objective",
  },
  {
    id: "crossmap",
    name: "Cross-map (échange d'objectifs)",
    family: "macro",
    definition: "Prendre un objectif à l'opposé de la carte pendant que l'ennemi prend le sien, au lieu de se battre perdant.",
    when: "L'ennemi a le nombre ou la priorité sur l'objectif ; toi, tu as une voie poussée de l'autre côté.",
    how: "Annonce l'échange, pousse la tour ou prends le camp opposé, sans t'engager sur l'objectif perdu.",
    gain: "Tu repars avec une tour ou des plaques au lieu de morts gratuites.",
    limit: "Le Nashor vaut plus qu'une tour : échange-le seulement contre beaucoup (inhibiteur, plusieurs tours).",
    fixes: { objective_lost: 2, absent_objective: 2, outnumbered: 2 },
    phases: ["mid", "late"],
    path: "sidelane",
  },
  {
    id: "shove-roam",
    name: "Shove and roam",
    family: "macro",
    definition: "Pousser ta vague puis partir aider une autre voie ou ton jungler.",
    when: "Ta vague peut écraser et une voie voisine a un adversaire avancé, ou ton jungler engage près de toi.",
    how: "Crash, puis traverse par la rivière ; préviens ton équipe ; reviens si le gank n'est plus possible.",
    gain: "Un kill ou une Flash adverse gratuite, sans perdre de sbires.",
    limit: "Sans crash avant de partir, tu perds la vague et la plaque.",
    fixes: { absent_fight: 3, cs_drop: 1 },
    roles: ["MIDDLE", "UTILITY", "TOP"],
    path: "ally",
  },
  {
    id: "tp-flank",
    name: "TP flank",
    family: "macro",
    definition: "Se téléporter derrière l'équipe adverse (balise, sbire allié) au début d'un combat, pour la prendre de dos.",
    when: "Un combat se prépare loin de toi et tu as la Téléportation ; une balise ou un sbire est derrière l'ennemi.",
    how: "Garde ta TP à l'approche des objectifs ; lance-la quand ton équipe engage, pas avant.",
    gain: "4 contre 5 devient 5 contre 5, et l'ennemi doit se battre sur deux fronts.",
    limit: "Une TP canalisée trop tôt se voit : l'ennemi recule ou te prend à l'arrivée.",
    fixes: { absent_fight: 3, outnumbered: 2, absent_objective: 1 },
    roles: ["TOP", "MIDDLE"],
    path: "ally",
  },
  {
    id: "split-131",
    name: "Split push (1-3-1)",
    family: "macro",
    definition: "Un joueur fort en duel pousse une voie latérale pendant que le reste de l'équipe tient le milieu, souvent en 1-3-1.",
    when: "Milieu et fin de partie, si tu gagnes ton duel et que ton équipe peut tenir sans toi.",
    how: "Pousse avec vision dans la jungle voisine ; recule ou TP dès que 2 ennemis viennent ; ton équipe ne se bat pas sans toi.",
    gain: "L'ennemi doit envoyer 2 joueurs sur toi : ton équipe a le nombre ailleurs, ou tu prends des tours.",
    limit: "Ce n'est pas un 1-4 seul : sans vision et sans plan de repli, c'est une mort isolée.",
    fixes: { isolated: 1, absent_fight: 1 },
    roles: ["TOP", "MIDDLE"],
    phases: ["mid", "late"],
    path: "sidelane",
  },
  {
    id: "regroup",
    name: "Regroup (se regrouper avant d'engager)",
    family: "macro",
    definition: "Attendre que l'équipe soit réunie avant de prendre un combat ou d'entrer dans la jungle adverse.",
    when: "Un ou plusieurs alliés sont encore en chemin, ou l'ennemi a plus de joueurs visibles autour de l'objectif.",
    how: "Recule vers le plus proche allié, montre la position sur la minimap (signal « regroupement »), engage quand vous êtes au même nombre.",
    gain: "Tu te bats à 5 contre 5 au lieu de 3 contre 5.",
    limit: "Attendre trop longtemps donne l'objectif à l'ennemi : dans ce cas, cross-map.",
    fixes: { outnumbered: 3, isolated: 2, objective_lost: 1 },
    path: "ally",
  },
  {
    id: "reset-timing",
    name: "Reset au bon moment",
    family: "macro",
    definition: "Rentrer à la base quand la vague est poussée et qu'aucun objectif n'arrive dans les 60-90 s.",
    when: "Or d'un objet important, vie ou mana bas, et pas d'objectif imminent.",
    how: "Crash, rentre, achète, reviens par ta voie ou par l'objectif suivant.",
    gain: "Ton objet arrive avant le prochain combat au lieu d'après.",
    limit: "Rentrer 30 s avant un objectif le donne à l'ennemi : prépare-le avant.",
    fixes: { gold: 3, missed_back: 3, bad_back: 3 },
    path: "fountain",
  },
  // ───────────── combat ─────────────
  {
    id: "disengage",
    name: "Disengage (désengager)",
    family: "combat",
    definition: "Refuser un combat perdu : reculer, couper la poursuite avec tes sorts de contrôle ou de vitesse.",
    when: "Tu es en infériorité numérique, en retard de niveaux, ou l'ennemi a ses sorts importants et pas toi.",
    how: "Recule avant que le premier ennemi soit à portée ; garde tes contrôles pour celui qui saute sur toi ; Flash si tu es attrapé, pas avant.",
    gain: "Pas de mort, l'ennemi a dépensé ses sorts pour rien et tu reviens à 5.",
    limit: "Trop tard une fois contrôlé : la décision se prend avant le contact.",
    fixes: { outnumbered: 3, level: 3, isolated: 2, risky_position: 2 },
    path: "tower",
  },
  {
    id: "peel",
    name: "Peel (protéger ton carry)",
    family: "combat",
    definition: "Rester près de ton carry pour repousser ceux qui sautent sur lui, au lieu de partir en avant.",
    when: "Combat d'équipe où les assassins ou les plongeurs ennemis visent ton tireur ou ton mage.",
    how: "Place-toi entre ton carry et l'ennemi ; garde tes contrôles pour le premier qui plonge.",
    gain: "Ton carry fait ses dégâts pendant tout le combat : c'est lui qui le gagne.",
    limit: "Ne marche que si ton carry est déjà en vie et à portée de toi.",
    fixes: { outnumbered: 1 },
    roles: ["UTILITY", "TOP", "JUNGLE"],
    path: "ally",
  },
  {
    id: "dive-aggro",
    name: "Dive (plongée sous tour) avec reset d'aggro",
    family: "combat",
    definition: "Tuer un adversaire sous sa tour : le joueur le plus solide prend le premier tir, puis sort de la portée pour que la tour change de cible.",
    when: "L'adversaire a peu de vie et pas de Flash, ta vague est sous sa tour et tu as un allié.",
    how: "Ta vague entre d'abord (la tour tape les sbires) ; le plus solide engage ; dès qu'il prend l'aggro, il sort et l'autre achève.",
    gain: "Un kill et souvent la tour ou des plaques ensuite.",
    limit: "Seul et sans vague, la tour te tue : un dive raté coûte deux morts.",
    fixes: { trade: 1 },
    path: "hold",
  },
  {
    id: "spacing",
    name: "Spacing (gérer ta distance)",
    family: "micro",
    definition: "Rester juste hors de la portée de menace de l'ennemi (son saut, son grab, son contrôle) tout en restant utile.",
    when: "Laning et combats, surtout contre un champion qui engage (grab, saut, charge).",
    how: "Repère la portée de son sort d'engagement ; tiens-toi à cette distance + un pas ; avance seulement quand le sort est en recharge.",
    gain: "Il ne peut pas t'engager gratuitement ; tu tapes quand son sort est utilisé.",
    limit: "Demande de connaître les portées des champions en face.",
    fixes: { risky_position: 3, isolated: 1 },
    path: "hold",
  },
  {
    id: "kiting",
    name: "Kiting (orb walk)",
    family: "micro",
    definition: "Alterner attaque et déplacement entre chaque attaque, pour taper sans laisser l'ennemi s'approcher.",
    when: "Champions à distance contre un ennemi au corps à corps qui te poursuit ou que tu poursuis.",
    how: "Attaque, puis clic de déplacement dès que l'animation d'attaque part, puis attaque à nouveau ; vers l'arrière pour fuir, vers lui pour poursuivre.",
    gain: "Tu fais tes dégâts sans te faire toucher.",
    limit: "Inutile contre un ennemi qui saute sur toi : là, c'est le spacing et ton sort de fuite qui comptent.",
    fixes: { risky_position: 1 },
    roles: ["BOTTOM", "MIDDLE", "TOP"],
    path: "hold",
  },
  {
    id: "bait",
    name: "Bait (appât)",
    family: "combat",
    definition: "Faire croire à l'ennemi qu'il peut te tuer pour l'attirer vers ton équipe ou ta tour cachée dans le brouillard.",
    when: "Ton équipe est cachée tout près ; l'ennemi ne la voit pas.",
    how: "Montre-toi à portée, recule lentement vers tes alliés ; ils engagent quand l'ennemi te suit.",
    gain: "L'ennemi engage à ta place, dans ton piège.",
    limit: "Sans allié vraiment à portée, un bait est juste une mort.",
    fixes: { trade: 2 },
    path: "ally",
  },
];

const BY_ID = new Map(PLAYS.map((p) => [p.id, p]));
export function playById(id: string): Play | undefined {
  return BY_ID.get(id);
}

/**
 * 1 à `n` coups pour un moment : facteurs mesurés d'abord (poids, cause principale ×2), puis rôle et phase. Deux coups de la même famille
 * et du même trajet ne sont pas proposés ensemble (le second n'apporterait rien).
 */
export function choosePlays(ctx: { flags?: string[]; role?: Role | null; phase?: Phase | null; primary?: string | null }, n = 3): Play[] {
  const flags = new Set(ctx.flags ?? []);
  if (ctx.primary) flags.add(ctx.primary);
  const scored = PLAYS.map((p, i) => {
    if (p.roles && ctx.role && !p.roles.includes(ctx.role)) return { p, s: -1, i };
    if (p.phases && ctx.phase && !p.phases.includes(ctx.phase)) return { p, s: -1, i };
    let s = 0;
    // La cause principale du diagnostic compte double : le coup doit corriger d'abord ce qui a tué.
    for (const [flag, w] of Object.entries(p.fixes)) if (flags.has(flag)) s += (w ?? 0) * (flag === ctx.primary ? 2 : 1);
    return { p, s, i };
  })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i);
  const out: Play[] = [];
  for (const { p } of scored) {
    if (out.some((q) => q.family === p.family && q.path === p.path)) continue;
    out.push(p);
    if (out.length >= n) break;
  }
  return out;
}

/** Phrase « il fallait » d'un coup : le nom, ce qu'on fait, ce que ça rapporte. */
export function playLine(p: Play): string {
  return `${p.name} : ${p.how.replace(/\s*;\s*/g, ", ").replace(/\.$/, "")}. Afin que : ${lower(p.gain)}`;
}

/** Phrase de conseil qui nomme le coup principal et l'option de repli (« ou tu pouvais… »). */
export function playsAdvice(plays: Play[]): string {
  if (!plays.length) return "";
  const [main, ...rest] = plays;
  const alt = rest[0];
  return `Le coup à faire : ${main!.name}${alt ? `. Ou bien : ${alt.name}` : ""}.`;
}

function lower(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

/** Lexique complet pour le prompt système (mis en cache avec la bible). */
export function playsText(): string {
  return PLAYS.map(
    (p) => `### ${p.name} [${p.id}] — ${p.family}\nC'est : ${p.definition}\nQuand : ${p.when}\nComment : ${p.how}\nCe que ça rapporte : ${p.gain}\nLimite : ${p.limit}`,
  ).join("\n\n");
}

/** Nom à porter sur une flèche « à faire » : le premier coup dont le trajet va dans ce sens, sinon le texte générique. */
export function routeLabel(plays: Play[], paths: PlayPath[], fallback: string): string {
  return (plays.find((p) => paths.includes(p.path))?.name ?? fallback).slice(0, 40);
}
