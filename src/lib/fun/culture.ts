// Espace détente : questions de culture League of Legends, esport et Riot Games.
// Uniquement des faits établis (dates de sortie, palmarès des Mondiaux, univers officiel, règles du jeu).
// Les questions « titre du champion » sont générées à partir des données officielles (Data Dragon).

export type CultureQuestion = { q: string; choices: string[]; answer: number; theme: "Riot" | "Esport" | "Univers" | "Jeu" };

export const CULTURE: CultureQuestion[] = [
  { theme: "Riot", q: "En quelle année Riot Games a-t-il été fondé ?", choices: ["2004", "2006", "2009", "2011"], answer: 1 },
  { theme: "Riot", q: "Qui a fondé Riot Games ?", choices: ["Brandon Beck et Marc Merrill", "Gabe Newell et Mike Harrington", "Hideo Kojima", "Shigeru Miyamoto"], answer: 0 },
  { theme: "Riot", q: "En quelle année League of Legends est-il sorti ?", choices: ["2007", "2008", "2009", "2010"], answer: 2 },
  { theme: "Riot", q: "Quel jeu de tir tactique Riot a-t-il sorti en 2020 ?", choices: ["Overwatch", "Valorant", "Apex Legends", "Rainbow Six Siege"], answer: 1 },
  { theme: "Riot", q: "Comment s'appelle le jeu d'échecs automatiques de Riot (2019) ?", choices: ["Teamfight Tactics", "Dota Underlords", "Auto Chess", "Hearthstone Battlegrounds"], answer: 0 },
  { theme: "Riot", q: "Quelle est la version mobile de LoL ?", choices: ["LoL Mobile", "Wild Rift", "Rift Rivals", "Legends Arena"], answer: 1 },
  { theme: "Riot", q: "Quel jeu de cartes Riot se déroule dans l'univers de Runeterra ?", choices: ["Legends of Runeterra", "Gwent", "Artifact", "Shadowverse"], answer: 0 },
  { theme: "Riot", q: "Quel studio français a réalisé la série Arcane ?", choices: ["Ubisoft", "Fortiche", "Illumination Mac Guff", "Xilam"], answer: 1 },
  { theme: "Riot", q: "Sur quelle plateforme Arcane est-elle diffusée ?", choices: ["Disney+", "Prime Video", "Netflix", "Crunchyroll"], answer: 2 },
  { theme: "Esport", q: "Quelle équipe a remporté les premiers Mondiaux (2011) ?", choices: ["Fnatic", "SK Telecom T1", "Taipei Assassins", "Moscow Five"], answer: 0 },
  { theme: "Esport", q: "Qui a remporté les Mondiaux 2012 ?", choices: ["Azubu Frost", "Taipei Assassins", "Fnatic", "CLG"], answer: 1 },
  { theme: "Esport", q: "Quelle équipe a remporté les Mondiaux 2018 ?", choices: ["Fnatic", "Invictus Gaming", "G2 Esports", "Gen.G"], answer: 1 },
  { theme: "Esport", q: "Qui a remporté les Mondiaux 2019 ?", choices: ["G2 Esports", "FunPlus Phoenix", "SK Telecom T1", "Invictus Gaming"], answer: 1 },
  { theme: "Esport", q: "Qui a remporté les Mondiaux 2022 ?", choices: ["T1", "Gen.G", "DRX", "JD Gaming"], answer: 2 },
  { theme: "Esport", q: "Comment s'appelle le trophée des Mondiaux ?", choices: ["La Coupe de l'invocateur", "Le Trophée Nashor", "La Couronne de Demacia", "Le Graal de la Faille"], answer: 0 },
  { theme: "Esport", q: "Quel joueur est surnommé « le Roi démon invaincu » ?", choices: ["Uzi", "Faker", "Caps", "Rookie"], answer: 1 },
  { theme: "Esport", q: "Dans quelle équipe Faker a-t-il joué toute sa carrière ?", choices: ["Gen.G", "T1 (SK Telecom T1)", "Samsung Galaxy", "KT Rolster"], answer: 1 },
  { theme: "Esport", q: "Quelle ligue regroupe les équipes européennes ?", choices: ["LCK", "LPL", "LEC", "LCS"], answer: 2 },
  { theme: "Esport", q: "Quelle ligue est celle de la Corée du Sud ?", choices: ["LCK", "LPL", "PCS", "VCS"], answer: 0 },
  { theme: "Esport", q: "Que signifie MSI ?", choices: ["Major Summer International", "Mid-Season Invitational", "Masters Season Invitational", "Main Stage International"], answer: 1 },
  { theme: "Univers", q: "Quelle est la sœur de Garen ?", choices: ["Lux", "Fiora", "Quinn", "Sona"], answer: 0 },
  { theme: "Univers", q: "Quel est le lien entre Jinx et Vi ?", choices: ["Ennemies d'enfance", "Sœurs", "Cousines", "Mère et fille"], answer: 1 },
  { theme: "Univers", q: "Quel est le frère de Yasuo ?", choices: ["Yone", "Zed", "Shen", "Kayn"], answer: 0 },
  { theme: "Univers", q: "Quel est le frère de Darius ?", choices: ["Swain", "Draven", "Talon", "Sion"], answer: 1 },
  { theme: "Univers", q: "De quelle région vient Ashe ?", choices: ["Demacia", "Ionia", "Freljord", "Noxus"], answer: 2 },
  { theme: "Univers", q: "Dans quelle région se trouve Bilgewater ?", choices: ["Une île portuaire de pirates", "Le désert de Shurima", "La forêt d'Ionia", "Les montagnes de Targon"], answer: 0 },
  { theme: "Univers", q: "Quel empereur règne sur Shurima ?", choices: ["Nasus", "Azir", "Xerath", "Renekton"], answer: 1 },
  { theme: "Univers", q: "Quelles cités jumelles sont au cœur d'Arcane ?", choices: ["Demacia et Noxus", "Piltover et Zaun", "Ionia et Shurima", "Bilgewater et Ixtal"], answer: 1 },
  { theme: "Univers", q: "D'où vient Thresh ?", choices: ["Le Néant", "Les Îles obscures", "Targon", "Le Freljord"], answer: 1 },
  { theme: "Univers", q: "De quelle ville vient Teemo ?", choices: ["Bandle", "Piltover", "Zaun", "Ionia"], answer: 0 },
  { theme: "Jeu", q: "Comment s'appelle la carte principale de LoL ?", choices: ["La Faille de l'invocateur", "L'Abîme hurlant", "La Forêt torturée", "Le Pont du boucher"], answer: 0 },
  { theme: "Jeu", q: "Sur quelle carte se joue l'ARAM ?", choices: ["La Faille de l'invocateur", "L'Abîme hurlant", "Le Cristal de Scar", "La Forêt torturée"], answer: 1 },
  { theme: "Jeu", q: "Combien de dragons faut-il à une équipe pour obtenir l'âme du dragon ?", choices: ["3", "4", "5", "6"], answer: 1 },
  { theme: "Jeu", q: "Combien de temps dure le temps de recharge de base de Saut éclair ?", choices: ["3 minutes", "4 minutes", "5 minutes", "6 minutes"], answer: 2 },
  { theme: "Jeu", q: "Comment appelle-t-on 5 éliminations d'affilée par un même joueur ?", choices: ["Ace", "Quadra kill", "Penta kill", "Légendaire"], answer: 2 },
  { theme: "Jeu", q: "Quel objet rend son porteur invulnérable et immobile quelques secondes ?", choices: ["Sablier de Zhonya", "Coiffe de Rabadon", "Lame d'infini", "Ange gardien"], answer: 0 },
  { theme: "Jeu", q: "Quel sort d'invocateur sert à tuer plus vite les monstres de la jungle ?", choices: ["Embrasement", "Châtiment", "Fatigue", "Purge"], answer: 1 },
  { theme: "Jeu", q: "Combien de joueurs compte chaque équipe sur la Faille de l'invocateur ?", choices: ["4", "5", "6", "3"], answer: 1 },
];

export type ChampLite = { id: string; key: string; name: string; title: string };

/** Mélange déterministe (graine) : utilisé pour les choix et l'ordre des questions. */
export function shuffle<T>(xs: T[], seed: number): T[] {
  const a = [...xs];
  let s = seed >>> 0 || 1;
  for (let i = a.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** « Quel champion porte le titre … ? » (titres officiels en français). */
export function titleQuestion(champs: ChampLite[], seed: number): CultureQuestion | null {
  if (champs.length < 4) return null;
  const picks = shuffle(champs, seed).slice(0, 4);
  const answer = seed % 4;
  return { theme: "Univers", q: `Quel champion porte le titre « ${picks[answer]!.title} » ?`, choices: picks.map((c) => c.name), answer };
}

/** Comparaison tolérante des réponses tapées : accents, majuscules, espaces et apostrophes ignorés. */
export function sameName(a: string, b: string) {
  const n = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return n(a) !== "" && n(a) === n(b);
}
