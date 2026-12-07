// Habitudes : les erreurs mesurées qui reviennent d'une partie à l'autre (pas seulement dans une partie).
// Entrée : les facteurs mesurés (`autoEvidence.flags`) de chaque moment de chaque partie analysée.
// Sortie : les 2-3 habitudes qui coûtent le plus, avec leur tendance, et la vérification d'un objectif
// « pas plus de N fois par partie » partie après partie. Fonctions pures, testées sans base.

export type HabitDef = {
  flag: string;
  /** Nom court de l'habitude. */
  label: string;
  /** Phrase avec le nombre de fois dans une partie. */
  count: (n: number) => string;
  /** Objectif proposé (une seule chose à surveiller pendant la partie). */
  goal: string;
  /** Repère concret à appliquer pendant la partie. */
  howTo: string;
  /** Nombre maximal toléré par partie pour que l'objectif soit tenu. */
  target: number;
  /** Poids : ce que l'habitude coûte en moyenne (une mort isolée coûte plus qu'un retour tardif). */
  weight: number;
};

export const HABITS: Record<string, HabitDef> = {
  isolated: {
    flag: "isolated",
    label: "Mort seul face à plusieurs",
    count: (n) => `${n} mort${n > 1 ? "s" : ""} seul face à plusieurs ennemis`,
    goal: "Aucune mort seul face à plusieurs ennemis",
    howTo: "Avant de dépasser le milieu de la carte seul, compte les ennemis visibles sur la minimap : s'il en manque 2 ou plus, tu restes du côté de ta tour.",
    target: 0,
    weight: 1.2,
  },
  blind: {
    flag: "blind",
    label: "Mort sans vision chez l'ennemi",
    count: (n) => `${n} mort${n > 1 ? "s" : ""} sans balise dans la moitié adverse`,
    goal: "Aucune mort sans balise dans la moitié adverse",
    howTo: "Pas de pas dans la moitié adverse sans une balise posée devant toi dans les 60 dernières secondes (balise jaune ou rose, ou celle d'un allié).",
    target: 0,
    weight: 1,
  },
  level: {
    flag: "level",
    label: "Combat avec 2 niveaux de retard",
    count: (n) => `${n} combat${n > 1 ? "s" : ""} avec 2 niveaux de retard ou plus`,
    goal: "Aucun combat engagé avec 2 niveaux de retard",
    howTo: "Regarde le niveau de ton adversaire (Tab) avant chaque échange : 2 niveaux d'écart = tu farmes en sécurité et tu attends ton jungler.",
    target: 0,
    weight: 1,
  },
  outnumbered: {
    flag: "outnumbered",
    label: "Combat en infériorité numérique",
    count: (n) => `${n} combat${n > 1 ? "s" : ""} en infériorité numérique`,
    goal: "Au plus un combat en infériorité numérique",
    howTo: "Avant d'engager, compte : tes alliés à l'écran contre les ennemis visibles ou disparus de la minimap. Moins nombreux = tu recules et tu attends le regroupement.",
    target: 1,
    weight: 1,
  },
  gold: {
    flag: "gold",
    label: "Mort avec de l'or en poche",
    count: (n) => `${n} mort${n > 1 ? "s" : ""} avec plus de 1 500 or non dépensé`,
    goal: "Aucune mort avec plus de 1 500 or en poche",
    howTo: "Dès que tu dépasses 1 300 or, écrase ta vague et rentre acheter : l'or en poche ne te protège pas.",
    target: 0,
    weight: 0.8,
  },
  objective_lost: {
    flag: "objective_lost",
    label: "Mort juste avant un objectif",
    count: (n) => `${n} mort${n > 1 ? "s" : ""} juste avant un objectif perdu`,
    goal: "Aucune mort dans la minute avant un dragon ou un Nashor",
    howTo: "60 s avant chaque dragon ou Nashor (minuteur Tab), plus de prise de risque : tu te places côté objectif avec ton équipe.",
    target: 0,
    weight: 1.2,
  },
  absent_fight: {
    flag: "absent_fight",
    label: "Absent des combats",
    count: (n) => `${n} combat${n > 1 ? "s" : ""} perdu${n > 1 ? "s" : ""} pendant que tu étais loin`,
    goal: "Au plus un combat perdu sans toi",
    howTo: "Quand 3 alliés ou plus se regroupent sur la minimap, écrase ta vague et rejoins-les tout de suite.",
    target: 1,
    weight: 0.9,
  },
  absent_objective: {
    flag: "absent_objective",
    label: "Loin des objectifs",
    count: (n) => `${n} objectif${n > 1 ? "s" : ""} pris par l'ennemi pendant que tu étais loin`,
    goal: "Au plus un objectif pris par l'ennemi sans toi",
    howTo: "À 1:00 de chaque dragon ou Nashor, tu commences à écraser ta vague ; à 0:30 tu marches vers l'objectif.",
    target: 1,
    weight: 0.9,
  },
  missed_back: {
    flag: "missed_back",
    label: "Retour à la base raté",
    count: (n) => `${n} retour${n > 1 ? "s" : ""} à la base raté${n > 1 ? "s" : ""}`,
    goal: "Aucun retour raté (1 500 or gardé plus de 2 min)",
    howTo: "1 300 or ou plus et ta vague vient d'écraser : tu rentres acheter, sans attendre.",
    target: 0,
    weight: 0.6,
  },
  bad_back: {
    flag: "bad_back",
    label: "Retour juste avant un objectif",
    count: (n) => `${n} retour${n > 1 ? "s" : ""} à la base juste avant un objectif perdu`,
    goal: "Aucun retour à la base dans les 75 s avant un objectif",
    howTo: "Regarde le minuteur des objectifs avant de rentrer : s'il reste moins de 1:30, rentre tout de suite ou reste jusqu'après l'objectif.",
    target: 0,
    weight: 0.9,
  },
  cs_drop: {
    flag: "cs_drop",
    label: "Périodes sans sbires",
    count: (n) => `${n} période${n > 1 ? "s" : ""} de plusieurs minutes sans sbires`,
    goal: "Au plus une période de plusieurs minutes sans sbires",
    howTo: "Après chaque déplacement (combat, objectif, retour), va chercher la vague la plus proche avant de faire autre chose.",
    target: 1,
    weight: 0.6,
  },
  risky_position: {
    flag: "risky_position",
    label: "Placement risqué",
    count: (n) => `${n} placement${n > 1 ? "s" : ""} risqué${n > 1 ? "s" : ""} (surnombre ou ennemis disparus)`,
    goal: "Au plus un placement risqué par partie",
    howTo: "Quand 2 ennemis disparaissent de la minimap, recule derrière ta vague jusqu'à les revoir.",
    target: 1,
    weight: 0.7,
  },
};

/** Une partie analysée : les facteurs mesurés de chacun de ses moments. */
export type AnalyzedGame = { recordingId: string; title: string; at: Date; moments: string[][] };

export function flagCount(game: AnalyzedGame, flag: string) {
  return game.moments.filter((m) => m.includes(flag)).length;
}

export type Habit = {
  flag: string;
  label: string;
  goal: string;
  howTo: string;
  target: number;
  /** Parties analysées prises en compte. */
  games: number;
  /** Parties où l'habitude apparaît. */
  gamesWith: number;
  total: number;
  perGame: number;
  /** Comparaison des parties récentes avec les précédentes (au moins 3 de chaque côté). */
  trend: "better" | "worse" | "stable" | null;
  text: string;
};

export const HABIT_MIN_GAMES = 3;

/**
 * Habitudes sur plusieurs parties, de la plus coûteuse à la moins coûteuse.
 * Une habitude = un facteur présent dans au moins 2 parties et au moins 30 % des parties analysées.
 * `games` : du plus récent au plus ancien.
 */
export function computeHabits(games: AnalyzedGame[], limit = 3): Habit[] {
  if (games.length < HABIT_MIN_GAMES) return [];
  const out: (Habit & { score: number })[] = [];
  for (const def of Object.values(HABITS)) {
    const counts = games.map((g) => flagCount(g, def.flag));
    const gamesWith = counts.filter((n) => n > 0).length;
    if (gamesWith < 2 || gamesWith / games.length < 0.3) continue;
    const total = counts.reduce((a, b) => a + b, 0);
    const perGame = total / games.length;
    let trend: Habit["trend"] = null;
    if (games.length >= 6) {
      const half = Math.floor(games.length / 2);
      const recent = counts.slice(0, half).reduce((a, b) => a + b, 0) / half;
      const before = counts.slice(half).reduce((a, b) => a + b, 0) / (games.length - half);
      trend = recent <= before * 0.7 ? "better" : recent >= before * 1.3 && recent - before >= 0.3 ? "worse" : "stable";
    }
    out.push({
      flag: def.flag,
      label: def.label,
      goal: def.goal,
      howTo: def.howTo,
      target: def.target,
      games: games.length,
      gamesWith,
      total,
      perGame,
      trend,
      text: `Dans ${gamesWith} de tes ${games.length} dernières parties analysées · ${perGame.toFixed(1).replace(".", ",")} par partie`,
      score: (gamesWith / games.length) * perGame * def.weight,
    });
  }
  return out
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ score: _score, ...h }) => h);
}

export type GoalGameCheck = { recordingId: string; title: string; at: Date; count: number; met: boolean };

/** Nombre de parties tenues d'affilée (les plus récentes d'abord) pour déclarer l'objectif atteint. */
export const HABIT_STREAK_TO_ACHIEVE = 5;

/**
 * Vérification d'un objectif d'habitude partie par partie.
 * `games` : du plus récent au plus ancien, uniquement celles jouées depuis le début de l'objectif.
 */
export function checkHabitGoal(flag: string, target: number, games: AnalyzedGame[]) {
  const checks: GoalGameCheck[] = games.map((g) => {
    const count = flagCount(g, flag);
    return { recordingId: g.recordingId, title: g.title, at: g.at, count, met: count <= target };
  });
  let streak = 0;
  for (const c of checks) {
    if (!c.met) break;
    streak++;
  }
  return { checks, met: checks.filter((c) => c.met).length, streak, achieved: streak >= HABIT_STREAK_TO_ACHIEVE };
}

/** Phrase de résultat après une partie, pour la notification et le bilan. */
export function goalCheckSentence(def: HabitDef, check: GoalGameCheck, streak: number) {
  if (check.met)
    return streak >= 2
      ? `Objectif tenu : ${streak} parties d'affilée. Continue.`
      : `Objectif tenu cette partie${check.count ? ` (${def.count(check.count)}, toléré : ${def.target})` : ""}.`;
  return `Objectif pas tenu : ${def.count(check.count)} (toléré : ${def.target}). Revois ces moments dans le récap.`;
}
