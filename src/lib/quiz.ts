// Quiz vidéo : tes propres moments de coaching, mis en pause à l'instant de la décision.
// « Qu'est-ce que tu fais ? » → 3 choix : le conseil du moment (bonne réponse) et 2 réponses plausibles mais fausses
// (conseils d'autres moments d'une autre catégorie, sinon erreurs typiques de la catégorie). Fonctions pures.

export type QuizMoment = {
  id: string;
  recordingId: string;
  title: string;
  category: string;
  advice: string;
  interpretation: string;
  contextStartMs: number;
  decisionMs: number;
};

export type QuizQuestion = {
  momentId: string;
  recordingId: string;
  title: string;
  startMs: number;
  pauseMs: number;
  choices: string[];
  answer: number; // index de la bonne réponse dans choices
  explanation: string;
};

/** Erreurs typiques par catégorie : réponses tentantes mais mauvaises. */
export const TYPICAL_MISTAKES: Record<string, string[]> = {
  POSITIONING: ["Rester devant ta vague pour mettre la pression", "Avancer dans le brouillard pour voir où ils sont", "Te placer au milieu de ton équipe pour encaisser"],
  MOVEMENT: ["Continuer tout droit, ils ne t'ont pas vu", "Passer par la jungle adverse pour gagner du temps", "Attendre sur place que ton équipe arrive"],
  ENGAGEMENT: ["Engager tout de suite pendant qu'ils sont dispersés", "Rester en retrait et attendre la fin du combat", "Poursuivre la cible la plus basse en vie"],
  ALLY_SUPPORT: ["Laisser ton allié se débrouiller seul", "Partir pousser une autre voie", "Prendre les sbires de ton allié"],
  RESOURCES: ["Rester sur la carte jusqu'à avoir plus d'or", "Retourner à la base même avec une grosse vague", "Laisser la vague pour aller aider ailleurs"],
  ABILITIES: ["Utiliser ton ultime tout de suite", "Garder tous tes sorts au cas où", "Utiliser Saut éclair pour aller plus vite"],
  VISION: ["Garder ta balise pour plus tard", "Avancer sans vision, ça ira", "Poser la balise dans ta propre jungle"],
  ROTATIONS: ["Rester dans ta voie quoi qu'il arrive", "Aller sur l'objectif le plus éloigné", "Suivre le jungler adverse seul"],
  OBJECTIVES: ["Lancer l'objectif sans vision autour", "Ignorer l'objectif et farmer", "Attendre qu'ils prennent l'objectif"],
  COORDINATION: ["Faire ton propre plan sans prévenir", "Suivre le premier allié qui part", "Ignorer les signaux de ton équipe"],
};

/** Petit hachage déterministe : le même moment donne toujours le même ordre de réponses. */
export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function buildQuestion(m: QuizMoment, others: QuizMoment[]): QuizQuestion | null {
  const correct = m.advice.trim();
  if (correct.length < 8) return null;
  const pool = [
    ...others.filter((o) => o.id !== m.id && o.category !== m.category).map((o) => o.advice.trim()),
    ...(TYPICAL_MISTAKES[m.category] ?? TYPICAL_MISTAKES.POSITIONING!),
  ].filter((a, i, all) => a.length >= 8 && a.toLowerCase() !== correct.toLowerCase() && all.indexOf(a) === i);
  if (pool.length < 2) return null;
  const h = hash(m.id);
  const wrong = [pool[h % pool.length]!, pool[(h >>> 8) % pool.length]!];
  if (wrong[0] === wrong[1]) wrong[1] = pool[(h % pool.length + 1) % pool.length]!;
  const answer = h % 3;
  const choices = [...wrong];
  choices.splice(answer, 0, correct);
  return {
    momentId: m.id,
    recordingId: m.recordingId,
    title: m.title,
    startMs: Math.max(0, Math.min(m.contextStartMs, m.decisionMs - 3000)),
    pauseMs: m.decisionMs,
    choices,
    answer,
    explanation: m.interpretation,
  };
}

export function buildQuiz(moments: QuizMoment[], take = 10): QuizQuestion[] {
  return moments
    .map((m) => buildQuestion(m, moments))
    .filter((q): q is QuizQuestion => !!q)
    .sort((a, b) => hash(a.momentId + "q") - hash(b.momentId + "q"))
    .slice(0, take);
}
