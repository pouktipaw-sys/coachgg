// Bible de coaching de Liamsi : le savoir de jeu qu'un coach de haut niveau applique en revoyant une mort.
// Écrite par CoachGG (principes de jeu, aucune reprise de contenu de coachs tiers). Chaque fiche dit :
// le principe, les signes visibles à l'écran ou mesurés, la correction précise, la nuance haut niveau,
// et surtout la différence entre le conseil ÉVIDENT (à ne pas donner) et le conseil PRÉCIS (à donner).
//
// Utilisation : toute la bible part dans le prompt système de l'analyse (mise en cache, payée une fois par
// partie) ; pour chaque mort, `selectFiches` désigne en plus les 3-4 fiches à vérifier en priorité.
import { FACTS_CHECKED, factsText } from "./facts";

export type Role = "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY";
export type Phase = "early" | "mid" | "late";

export type Fiche = {
  id: string;
  title: string;
  /** Catégories de moments concernées (voir CATEGORIES dans lib/annotations/schema). */
  categories: string[];
  /** Facteurs mesurés (timeline Riot) qui pointent vers cette fiche. */
  flags?: string[];
  roles?: Role[];
  phases?: Phase[];
  principle: string;
  signs: string[];
  fix: string;
  highElo?: string;
  obvious: string;
  better: string;
};

export const BIBLE: Fiche[] = [
  {
    id: "wave-state",
    title: "États de la vague",
    categories: ["POSITIONING", "MOVEMENT", "RESOURCES"],
    flags: ["isolated", "blind"],
    roles: ["TOP", "MIDDLE", "BOTTOM", "UTILITY"],
    phases: ["early", "mid"],
    principle:
      "La vague décide où il est sûr de se tenir. Vague qui pousse vers toi (gel près de ta tour) = sûr ; vague qui avance vers la tour adverse = tu es exposé aux ganks tant qu'elle n'a pas écrasé. Une vague de 3 sbires de lanceurs + 3 de mêlée qui arrive sur une grosse vague adverse se fait manger : ne te bats pas dans le camp du plus petit nombre de sbires.",
    signs: ["Le joueur est devant sa vague ou dans la moitié adverse de la voie", "Vague adverse nettement plus grosse que la sienne", "Vague en train de pousser lentement vers la tour ennemie pendant que le jungler adverse n'est pas visible"],
    fix: "Soit tu écrases la vague sous la tour puis tu reviens/rentres, soit tu la laisses venir à toi. Ne reste pas au milieu d'une vague qui pousse lentement vers l'ennemi sans info sur le jungler.",
    highElo: "Les bons joueurs préparent un slow push de 2 vagues avant de rentrer ou d'aller sur un objectif, et gèlent quand ils ont l'avantage pour forcer l'adversaire à s'avancer sans vision.",
    obvious: "Ne t'avance pas trop.",
    better: "Ta vague pousse lentement vers sa tour avec 3 sbires de plus en face : tu es exposé jusqu'à ce qu'elle écrase. Écrase-la d'abord (A + auto sur les lanceurs), puis recule au buisson du fleuve.",
  },
  {
    id: "crash-then-move",
    title: "Écraser avant de bouger (rentrer, roam, objectif)",
    categories: ["ROTATIONS", "RESOURCES", "MOVEMENT"],
    flags: ["missed_back", "bad_back", "absent_fight", "absent_objective", "cs_drop"],
    principle:
      "On ne quitte sa voie qu'après avoir écrasé sa vague sous la tour adverse : l'ennemi doit nettoyer, toi tu as ~25-30 s gratuites. Quitter sa voie avec la vague du côté ennemi fait perdre or, expérience et pression.",
    signs: ["Retour à la base alors que la vague arrive sur sa tour", "Déplacement vers un combat alors que la vague est au milieu", "Arrivée en retard sur un objectif"],
    fix: "Écrase la vague, puis bouge immédiatement. Si tu ne peux pas l'écraser à temps pour l'objectif, préviens et choisis : vague ou objectif, pas les deux à moitié.",
    highElo: "Synchroniser les écrasements de vague de mid et bot 40-60 s avant un dragon donne la priorité au fleuve : l'équipe qui bouge en premier choisit le combat.",
    obvious: "Rejoins ton équipe plus tôt.",
    better: "Le dragon apparaissait 50 s plus tard : en écrasant ta vague mid à ce moment-là, tu arrivais au fleuve avant leur mid et tu posais la balise du buisson du dragon en premier.",
  },
  {
    id: "jungle-tracking",
    title: "Suivre le jungler adverse",
    categories: ["VISION", "POSITIONING", "MOVEMENT"],
    flags: ["blind", "isolated"],
    principle:
      "Le jungler est toujours quelque part : chaque apparition (camp pris, carapateur, gank, balise) dit où il NE PEUT PAS être pendant 20-40 s. Les camps apparaissent à 0:55 : un tour complet (6 camps) se termine vers 2:30-2:45 du côté opposé au départ, juste avant les carapateurs de 2:55 ; un gank niveau 3 (3 camps) arrive dès 1:45-2:15.",
    signs: ["Mort par un jungler qui n'était plus visible depuis longtemps", "Le jungler a été vu de l'autre côté de la carte récemment (le joueur pouvait jouer agressif) ou n'a pas été vu du tout (il fallait jouer sûr)", "Camp de jungle adverse pris récemment près de la voie"],
    fix: "Avant d'avancer, demande-toi : où a-t-il été vu pour la dernière fois, et combien de temps lui faut-il pour arriver ? Traverser la carte prend ~20-25 s.",
    highElo: "Les meilleurs joueurs suivent aussi les camps (le temps de réapparition des camps révèle le trajet) et jouent agressif quand le jungler est montré de l'autre côté, pas seulement prudent quand il est absent.",
    obvious: "Fais attention au jungler.",
    better: "Leur Lee Sin a été vu au carapateur du bas à 6:10 : à 6:35 il pouvait déjà être en haut. Après 20 s sans info, considère qu'il est dans ton buisson de fleuve.",
  },
  {
    id: "missing-timer",
    title: "Compter les absences",
    categories: ["VISION", "POSITIONING"],
    flags: ["isolated", "outnumbered", "risky_position"],
    principle:
      "Un adversaire qui disparaît de sa voie va quelque part. Un mid absent depuis 5-8 s peut arriver sur une voie latérale en 10-15 s. Le nombre d'ennemis invisibles sur la minimap définit le risque de la position.",
    signs: ["2 ennemis ou plus absents de la minimap avant la mort", "Le laner adverse a quitté sa voie juste avant", "Le joueur reste en avant pendant que des ennemis disparaissent un à un"],
    fix: "Dès que 2+ ennemis manquent, recule au niveau de ta dernière balise ou de ta tour jusqu'à ce qu'ils réapparaissent. Ne pousse pas au-delà du milieu de la voie sans les voir.",
    highElo: "Compter aussi qui est visible : si les 3 menaces d'engagement sont montrées en bas, tu peux pousser fort en haut et prendre la tour.",
    obvious: "Regarde ta minimap.",
    better: "À 18:40 la minimap montrait seulement 2 ennemis sur 5, et leur Malphite venait de quitter le top : avec 3 absents, ta limite était ta balise du tribrush, pas leur tour.",
  },
  {
    id: "cooldown-windows",
    title: "Fenêtres de sorts (et Flash)",
    categories: ["ENGAGEMENT", "ABILITIES"],
    flags: ["isolated", "outnumbered"],
    principle:
      "On échange ou on engage quand le sort clé adverse est en recharge, jamais quand le sien l'est. Flash se recharge en ~5 minutes : une Flash utilisée est une fenêtre de kill pour plusieurs minutes. Un sort raté (grappin, stun, saut) = 8 à 20 s pendant lesquelles l'ennemi est vulnérable.",
    signs: ["Le joueur s'engage alors que son sort de fuite ou Flash est en recharge (interface)", "L'ennemi a encore son contrôle (stun, grappin) disponible", "Échange pris juste après avoir utilisé son sort principal sur des sbires"],
    fix: "Avant chaque échange, vérifie deux choses : mon sort de fuite/Flash est-il prêt, et le sort qui me tue chez lui est-il en recharge ? Si non et non, tu attends.",
    highElo: "Noter le temps des Flash adverses (chat) et forcer un combat à 2 contre 2 dans les 5 minutes qui suivent.",
    obvious: "Garde ton sort de fuite.",
    better: "Tu as lancé ton E sur la vague 2 s avant qu'il engage : sans lui, tu n'avais aucune réponse à son saut. Garde E tant que son R est disponible (niveau 6+).",
  },
  {
    id: "level-spikes",
    title: "Paliers de niveau",
    categories: ["ENGAGEMENT", "POSITIONING"],
    flags: ["level"],
    phases: ["early", "mid"],
    principle:
      "Les niveaux 2, 3 et 6 changent l'équilibre d'une voie : le niveau 2 (280 XP) tombe pendant la 2e vague, le 3 (660 XP) à la 3e seul ou la 4e à deux, le 6 débloque l'ultime. Avec 2 niveaux de retard, un combat égal en apparence est perdu d'avance.",
    signs: ["Échange pris alors que l'ennemi vient de passer niveau 2/3/6 et pas le joueur", "Écart de 2 niveaux ou plus avec les ennemis impliqués", "Jungler adverse niveau 6 qui gank"],
    fix: "Repère qui passe le palier en premier : celui qui l'atteint d'abord engage, l'autre recule pendant les quelques secondes d'avance.",
    highElo: "Pousser la vague juste avant le niveau 2 pour l'atteindre en premier et engager immédiatement : c'est une des fenêtres de kill les plus fiables du jeu.",
    obvious: "Ne te bats pas en retard de niveau.",
    better: "Il est passé niveau 6 au sbire d'avant et toi non : son ultime rendait le combat perdu. Les 10 secondes après son palier, tu restes hors de portée de son R.",
  },
  {
    id: "spending-power",
    title: "Or non dépensé et paliers d'objets",
    categories: ["RESOURCES", "ENGAGEMENT"],
    flags: ["gold", "missed_back"],
    principle:
      "L'or dans la poche ne fait aucun dégât. Un objet complet (ou la botte + composant) change un duel. Rester sur la carte avec 1 300+ or, c'est se battre avec un objet de moins que possible ; et mourir avec, c'est perdre l'occasion de l'acheter.",
    signs: ["Mort avec beaucoup d'or non dépensé", "Combat engagé juste avant de rentrer acheter un objet clé", "L'ennemi vient de rentrer et revient avec un nouvel objet"],
    fix: "Planifie le retour sur l'or de ton prochain palier : écrase la vague, rentre, reviens. Après un retour adverse, respecte son nouvel objet pendant le premier échange.",
    highElo: "Choisir le timing de retour pour que le palier tombe juste avant un objectif ou un combat prévu.",
    obvious: "Rentre plus souvent à la base.",
    better: "Tu avais 1 600 or non dépensé : de quoi finir ton premier objet complet. Rentre après l'écrasement de 13:20 et ce duel se jouait avec un objet de plus.",
  },
  {
    id: "minion-aggro",
    title: "Échanges et aggro des sbires",
    categories: ["ENGAGEMENT", "POSITIONING"],
    roles: ["TOP", "MIDDLE", "BOTTOM", "UTILITY"],
    phases: ["early"],
    principle:
      "Toucher un champion ennemi près de ses sbires attire leur aggro : tu prends des dégâts gratuits. Les bons échanges se prennent quand l'adversaire achève un sbire (il est occupé), ou quand ses sbires sont loin.",
    signs: ["Échange au milieu de la vague adverse", "Le joueur prend des dégâts des sbires pendant le combat", "Combat engagé pendant que l'ennemi ne fait rien d'autre"],
    fix: "Échange au moment où il dernier-coupe, puis recule hors de sa vague avant que les sbires ne se retournent sur toi.",
    obvious: "Échange mieux.",
    better: "Tu l'as frappé au milieu de 6 sbires adverses : leur aggro t'a coûté un tiers de ta vie. Attends qu'il s'avance pour achever le sbire lanceur, frappe, puis recule d'un pas.",
  },
  {
    id: "objective-setup",
    title: "Préparer un objectif (dragon, Nashor, héraut, larves)",
    categories: ["ROTATIONS", "VISION"],
    flags: ["objective_lost", "absent_objective", "bad_back"],
    principle:
      "Un objectif se gagne 45-60 s avant son apparition : vagues écrasées, retour à la base, balises et balaies autour de la fosse, arrivée en premier. Mourir dans les 60 s avant un objectif le donne presque toujours. Calendrier (patch 26.x) : dragon 5:00 puis 5:00 après chaque mort, larves 8:00 (une seule fois, jusqu'à 14:45), Héraut 15:00 (une seule fois, jusqu'à 19:45), Nashor 20:00 puis 6:00.",
    signs: ["Mort peu avant un dragon ou un Nashor perdu", "Retour à la base 20-30 s avant l'apparition", "Entrée dans la zone de l'objectif sans balise, après l'ennemi"],
    fix: "À 1 min de l'objectif : plus de prise de risque en voie, écrase, rentre si besoin, et entre dans le fleuve avec ton équipe, balise de contrôle en main.",
    highElo: "Quand un objectif est perdu d'avance, l'échanger : prendre une tour, un héraut ou des camps de l'autre côté pendant qu'ils le font.",
    obvious: "Groupe pour les objectifs.",
    better: "Le dragon apparaissait 40 s après ta mort : ce combat en voie haute n'avait pas d'intérêt. À une minute d'un objectif, on écrase, on rentre et on arrive au fleuve en premier.",
  },
  {
    id: "side-lane-midgame",
    title: "Voies latérales en milieu de partie",
    categories: ["POSITIONING", "ROTATIONS", "VISION"],
    flags: ["isolated", "blind", "risky_position"],
    phases: ["mid", "late"],
    principle:
      "Après 14-15 min, pousser une voie latérale seul est rentable seulement si on sait où sont les ennemis. La ligne à ne pas franchir sans vision : le milieu de la voie (au-delà, la jungle adverse t'encercle).",
    signs: ["Mort seul dans une voie latérale après 15 min", "Plusieurs ennemis absents de la minimap", "Pas de balise dans la jungle adverse autour de la voie"],
    fix: "Pousse jusqu'au milieu de la voie, pose une balise profonde, et n'avance plus qu'en voyant au moins 3 ennemis ailleurs. Garde une sortie (mur, Flash).",
    highElo: "Pousser une voie latérale quand l'équipe adverse est montrée sur l'autre moitié de carte, et repartir dès que l'objectif ou le combat approche.",
    obvious: "Ne pousse pas seul.",
    better: "À 24:00 tu poussais bot au-delà de leur 2e tour avec 4 ennemis invisibles et aucune balise dans leur jungle bas : ta limite sans info, c'était le milieu de la voie.",
  },
  {
    id: "vision-before-entering",
    title: "Vision avant d'entrer dans le brouillard",
    categories: ["VISION", "MOVEMENT"],
    flags: ["blind"],
    principle:
      "On n'entre jamais dans un buisson ou une zone sombre adverse avec son corps (« face-check ») quand une balise, un sort ou un allié peut le faire. La balise se pose AVANT d'en avoir besoin, sur le chemin du danger.",
    signs: ["Mort en entrant dans un buisson ou une zone sombre", "Aucune balise posée dans les 3 min précédentes (faits Riot)", "Le joueur traverse la jungle adverse sans vision"],
    fix: "Avant d'entrer : balise, balayeuse, sort qui révèle, ou attendre qu'un allié tankier passe en premier.",
    highElo: "Poser les balises sur les trajets d'arrivée de l'ennemi (entrées de jungle), pas au milieu de la zone : on gagne quelques secondes d'avance.",
    obvious: "Pose plus de balises.",
    better: "Tu as traversé leur jungle haute sans balise posée depuis 3 minutes : ta balise disponible dans l'entrée du raptor te montrait leur jungler avant qu'il te voie.",
  },
  {
    id: "threat-range",
    title: "Portée de menace",
    categories: ["POSITIONING", "ENGAGEMENT"],
    flags: ["isolated", "outnumbered"],
    principle:
      "Chaque ennemi a une portée de menace : la distance d'où il peut t'engager (saut + Flash + sort). On se place juste en dehors de celle de l'ennemi le plus dangereux tant que son sort d'engagement est disponible.",
    signs: ["Le joueur se tient dans la portée d'un sort d'engagement ennemi disponible (ultime, saut + contrôle)", "Mort sur un engagement à longue portée", "Combat où le joueur est le plus avancé de son équipe sans être le tank"],
    fix: "Identifie le sort qui te tue (souvent un ultime ou un contrôle à distance), et reste hors de sa portée + celle de Flash tant qu'il est disponible.",
    highElo: "Jouer au bord de la portée pour forcer l'ennemi à gaspiller son engagement, puis punir pendant la recharge.",
    obvious: "Place-toi mieux en combat.",
    better: "Leur Malphite avait son R (portée ~1 000) et Flash : tu étais à 700 unités de lui. Reste derrière ton Ornn tant que le R du Malphite est disponible.",
  },
  {
    id: "teamfight-carry",
    title: "Combats d'équipe : jouer son rôle de carry",
    categories: ["POSITIONING", "ENGAGEMENT", "ALLY_SUPPORT"],
    roles: ["BOTTOM", "MIDDLE"],
    phases: ["mid", "late"],
    principle:
      "Un carry gagne un combat en restant en vie et en frappant ce qui est à sa portée, pas la cible idéale. On frappe la cible la plus proche en sécurité ; on avance seulement quand les engagements et contrôles adverses sont utilisés.",
    signs: ["Le carry est devant sa ligne de front", "Mort en poursuivant une cible derrière la ligne ennemie", "Engagement subi en début de combat, avant que les menaces adverses aient joué"],
    fix: "Reste derrière ta ligne de front, frappe le plus proche, et attends que les contrôles adverses soient utilisés avant d'avancer.",
    obvious: "Reste derrière en combat.",
    better: "Tu as avancé sur leur Jinx alors que leur Leona avait encore son R : attends que le R de Leona soit utilisé sur ton tank, puis avance.",
  },
  {
    id: "numbers",
    title: "Rapport de force",
    categories: ["ENGAGEMENT", "ALLY_SUPPORT"],
    flags: ["outnumbered", "isolated", "absent_fight"],
    principle:
      "Un combat se compte avant de se prendre : nombre de joueurs, mais aussi ultimes et sorts d'invocateur disponibles, vie et niveaux. Un 2 contre 3 où l'ennemi a 2 ultimes de plus est perdu, même avec plus de vie.",
    signs: ["Mort face à plus d'ennemis que d'alliés proches", "Allié le plus proche trop loin pour aider", "Engagement alors que des ennemis arrivaient dans le brouillard"],
    fix: "Avant d'engager : compte les ennemis visibles ET les absents qui peuvent arriver en 5 s, puis compare avec les alliés réellement à portée.",
    highElo: "Engager juste après qu'un ennemi a été montré loin (il ne peut pas revenir) : c'est là qu'un combat à 4 contre 5 devient un 4 contre 4.",
    obvious: "Ne te bats pas en infériorité numérique.",
    better: "Ton allié le plus proche était à 2 000 unités, et 2 ennemis arrivaient par la jungle : c'était un 1 contre 3. Recule vers ton jungler visible au carapateur, et le combat devient un 2 contre 3 près de ta tour.",
  },
  {
    id: "overchase",
    title: "Poursuites et plongées sous tour",
    categories: ["ENGAGEMENT", "MOVEMENT"],
    flags: ["isolated", "level"],
    principle:
      "Poursuivre une cible presque morte dans le brouillard ou sous sa tour est la mort la plus fréquente après un bon échange. Une tour fait de plus en plus mal à chaque tir sur le même champion ; plonger sans vague ni allié qui prend l'aggro coûte cher.",
    signs: ["Mort en poursuivant un ennemi presque mort", "Mort sous une tour adverse", "Poursuite dans une zone sombre"],
    fix: "Arrête la poursuite si : la cible entre dans le brouillard, tu n'as plus de sort pour finir, ou il faut passer sous la tour sans sbires ni allié.",
    highElo: "Plonger sous tour seulement avec la vague dessous et un plan d'aggro (qui prend les tirs, quand on échange).",
    obvious: "Ne poursuis pas trop loin.",
    better: "Il est entré dans le brouillard avec 15 % de vie et tu n'avais plus ton E : sans sort pour finir, la poursuite s'arrêtait au mur de la rivière.",
  },
  {
    id: "lane-priority",
    title: "Priorité de voie avant les escarmouches",
    categories: ["ROTATIONS", "ALLY_SUPPORT"],
    flags: ["absent_fight"],
    roles: ["MIDDLE", "UTILITY", "JUNGLE", "TOP"],
    principle:
      "Dans un combat au fleuve, l'équipe dont les voies poussent arrive en premier. Un jungler qui conteste le carapateur ou un invade sans priorité en mid/bot se bat en infériorité.",
    signs: ["Combat au fleuve perdu alors que les laners alliés étaient sous leur tour", "Jungler qui entre dans un combat sans que mid ou support puisse suivre"],
    fix: "Avant de contester (carapateur, invade, objectif), vérifie qui peut bouger en premier : la voie qui pousse.",
    obvious: "Joue avec ton équipe.",
    better: "Ton mid était sous sa tour avec une vague à nettoyer : il ne pouvait pas te suivre au carapateur. Le carapateur se conteste quand ton mid a poussé.",
  },
  {
    id: "jungle-pathing",
    title: "Trajets de jungle et ganks",
    categories: ["ROTATIONS", "MOVEMENT", "VISION"],
    roles: ["JUNGLE"],
    principle:
      "Un gank réussit quand la voie est préparée : vague qui pousse vers l'allié, Flash ou sort de fuite de l'ennemi en recharge, entrée par un angle sans balise. Ganker sans ces conditions perd du temps de farm et révèle la position.",
    signs: ["Gank sur une voie dont la vague pousse vers l'ennemi", "Entrée par un trajet couvert par une balise", "Mort en envahissant la jungle adverse sans priorité de voie"],
    fix: "Gank quand la vague est de ton côté et que la cible a utilisé Flash ou son sort de fuite ; sinon farme et suis le jungler adverse.",
    highElo: "Prévoir son trajet pour finir son tour de jungle du côté de l'objectif qui apparaît, au bon moment.",
    obvious: "Gank mieux.",
    better: "La vague top poussait vers leur tour : leur top pouvait reculer sous la tour dès qu'il te voyait. Ce gank devenait bon une vague plus tard, quand elle reviendrait vers ton top.",
  },
  {
    id: "support-roam",
    title: "Support : roams et balises",
    categories: ["VISION", "ALLY_SUPPORT", "ROTATIONS"],
    roles: ["UTILITY"],
    principle:
      "Un support roam quand la vague bot est écrasée sous la tour adverse (le tireur reste en sécurité). Ses balises protègent les trajets des ganks et préparent les objectifs 60 s à l'avance.",
    signs: ["Le support quitte la voie avec la vague du mauvais côté (tireur seul exposé)", "Mort en posant une balise seul et sans vision devant lui"],
    fix: "Roame après un écrasement, pose les balises profondes avec ton jungler ou après avoir vu le jungler adverse ailleurs.",
    obvious: "Pose des balises avec ton équipe.",
    better: "Tu es parti poser cette balise profonde alors que leur jungler n'avait pas été vu depuis 40 s : attends qu'il se montre (ou qu'il prenne un camp de l'autre côté).",
  },
  {
    id: "death-timer",
    title: "Ce que coûte une mort",
    categories: ["ENGAGEMENT", "ROTATIONS"],
    flags: ["objective_lost"],
    phases: ["mid", "late"],
    principle:
      "Plus la partie avance, plus une mort coûte : 30-60 s hors de la carte en fin de partie, assez pour perdre un Nashor, une tour inhibitrice ou la partie. Après 25 min, un risque ne vaut que s'il rapporte un objectif.",
    signs: ["Mort après 25 min sans objectif en jeu", "Mort qui précède un objectif perdu"],
    fix: "En fin de partie, ne prends de risque que pour un objectif. Sinon, joue avec ton équipe et laisse l'adversaire faire l'erreur.",
    obvious: "Meurs moins.",
    better: "À 31:00, ta mort durait 45 s et le Nashor était disponible : sans objectif à gagner, cette voie latérale ne valait pas le risque.",
  },
  {
    id: "greed",
    title: "La gourmandise (un sbire, un coup de plus)",
    categories: ["POSITIONING", "RESOURCES"],
    flags: ["isolated"],
    principle:
      "Beaucoup de morts commencent par « un dernier sbire » ou « un dernier coup » à basse vie. Le seuil de recul dépend des dégâts que l'ennemi peut faire en un enchaînement, pas du pourcentage de vie.",
    signs: ["Le joueur reste à basse vie pour achever un sbire", "Mort quelques secondes après avoir eu l'occasion de reculer"],
    fix: "Estime l'enchaînement complet de l'ennemi (sorts + Embrasement) : si ta vie est en dessous, recule même au prix d'un sbire.",
    obvious: "Recule quand tu es bas.",
    better: "Avec 300 points de vie, son enchaînement A + E + Embrasement te tuait : le sbire canon ne valait pas ce risque.",
  },
  {
    id: "gank-prevention",
    title: "Se protéger des ganks (laner)",
    categories: ["VISION", "POSITIONING"],
    flags: ["blind", "isolated"],
    roles: ["TOP", "MIDDLE", "BOTTOM"],
    phases: ["early"],
    principle:
      "Depuis le patch 26.01, les camps apparaissent à 0:55 : un gank niveau 3 arrive dès 1:45-2:15, un gank après un tour complet vers 2:30-2:45, juste avant les carapateurs de 2:55. La balise qui sauve se pose avant ce moment, sur le trajet de gank (buisson du fleuve, tribrush), pas après.",
    signs: ["Mort sur un gank entre 1:45 et 3:30", "Balise posée trop tard ou pas du tout", "Le joueur pousse sa vague vers l'ennemi juste au moment typique du premier gank"],
    fix: "Pose ta balise vers 1:40, sur le trajet le plus probable selon le côté de départ du jungler adverse (côté du premier buff vu), et joue près de ta tour entre 2:15 et 3:00 sans information.",
    obvious: "Pose une balise contre les ganks.",
    better: "Leur jungler a commencé par le buff du haut à 0:55 : son tour complet finissait côté bot vers 2:40. Ta mort à 2:48 au tribrush était son premier gank prévisible ; la balise du tribrush posée vers 2:00 te le montrait.",
  },
  {
    id: "spacing",
    title: "Distance et minuteries d'échange",
    categories: ["POSITIONING", "ENGAGEMENT", "MOVEMENT"],
    roles: ["TOP", "MIDDLE", "BOTTOM"],
    phases: ["early", "mid"],
    principle:
      "En voie, la bonne distance est juste en dehors de la portée de l'outil principal adverse (son sort qui touche, ou sa portée d'attaque s'il est à distance). On entre quand ce sort part en recharge et on ressort avant qu'il revienne : c'est la « minuterie d'échange ».",
    signs: ["Le joueur reste à portée de l'outil principal adverse sans rien faire", "Échange prolongé au-delà de la recharge du sort clé adverse", "Le joueur se fait toucher par un sort à distance qu'il pouvait éviter en restant en dehors de la portée"],
    fix: "Repère la portée et la recharge du sort clé adverse : tiens-toi juste au bord, entre quand il part en recharge, ressors avant qu'il revienne.",
    highElo: "Faire des pas d'avant en arrière au bord de la portée pour provoquer le sort, puis punir pendant toute sa recharge.",
    obvious: "Échange mieux en voie.",
    better: "Son Q a 8 s de recharge à ce niveau : tu es entré 6 s après qu'il l'avait lancé, juste à temps pour qu'il revienne. Entre tout de suite après qu'il l'a utilisé, et ressors au bout de 5 s.",
  },
  {
    id: "teleport",
    title: "Téléportation",
    categories: ["ROTATIONS", "RESOURCES"],
    flags: ["absent_fight", "absent_objective"],
    roles: ["TOP", "MIDDLE", "JUNGLE"],
    principle:
      "La Téléportation sert à deux choses : revenir en voie sans perdre de sbires après un retour, ou faire basculer un combat ou un objectif. Utilisée pour revenir alors qu'un objectif arrive, elle manque au moment décisif.",
    signs: ["Combat ou objectif perdu de l'autre côté de la carte alors que le joueur avait la Téléportation", "Téléportation utilisée pour revenir en voie juste avant un dragon ou un Nashor"],
    fix: "À l'approche d'un objectif, garde la Téléportation et pousse ta vague : tu peux rejoindre au moment du combat sur une balise ou un sbire allié.",
    obvious: "Utilise mieux ta Téléportation.",
    better: "Tu t'es téléporté en voie 50 s avant le dragon : elle était de nouveau disponible 4 minutes plus tard. Rentre à pied et garde-la pour le combat du dragon.",
  },
];

/** Tranche de rang : adapte la profondeur du conseil. */
export type RankBand = "debutant" | "intermediaire" | "avance";
export function rankBand(tier: string | null | undefined): RankBand | null {
  if (!tier) return null;
  const t = tier.toUpperCase();
  if (["IRON", "BRONZE", "SILVER"].includes(t)) return "debutant";
  if (["GOLD", "PLATINUM", "EMERALD"].includes(t)) return "intermediaire";
  if (["DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"].includes(t)) return "avance";
  return null;
}
export const RANK_GUIDANCE: Record<RankBand, string> = {
  debutant: "Joueur Fer à Argent : UNE idée simple mais précise par conseil (un repère concret, un timing), pas de jargon sans l'expliquer. La nuance « haut niveau » des fiches est à garder pour plus tard.",
  intermediaire: "Joueur Or à Émeraude : il connaît les bases. Parle états de vague, timings de jungler, fenêtres de sorts ; explique le pourquoi au moment précis.",
  avance: "Joueur Diamant et plus : les bases sont acquises. Cherche le détail qui fait la différence (préparation de vague, trajets, échanges d'objectifs, fenêtres de Flash). Un conseil de base serait inutile, voire vexant.",
};

/** Phase de jeu à partir du temps de jeu. */
export function phaseOf(gameMs: number | null | undefined): Phase | null {
  if (gameMs == null || gameMs < 0) return null;
  if (gameMs < 14 * 60_000) return "early";
  if (gameMs < 25 * 60_000) return "mid";
  return "late";
}

/** Fiches à vérifier en priorité pour un moment : facteurs mesurés d'abord, puis rôle, phase et catégorie. */
export function selectFiches(ctx: { flags?: string[]; role?: Role | null; phase?: Phase | null; category?: string | null }, n = 4): Fiche[] {
  const flags = new Set(ctx.flags ?? []);
  const scored = BIBLE.map((f, i) => {
    if (f.roles && ctx.role && !f.roles.includes(ctx.role)) return { f, s: -1, i };
    if (f.phases && ctx.phase && !f.phases.includes(ctx.phase)) return { f, s: -1, i };
    let s = 0;
    for (const fl of f.flags ?? []) if (flags.has(fl)) s += 3;
    if (ctx.category && f.categories.includes(ctx.category)) s += 2;
    if (f.roles && ctx.role && f.roles.includes(ctx.role) && f.roles.length <= 2) s += 1.5; // fiche spécifique au rôle
    if (f.phases && ctx.phase && f.phases.includes(ctx.phase) && f.phases.length === 1) s += 1;
    return { f, s, i };
  });
  return scored
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, n)
    .map((x) => x.f);
}

/** Texte de la bible pour le prompt système. */
export function bibleText(): string {
  const facts = `## Faits vérifiés du jeu (wiki League of Legends, vérifiés le ${FACTS_CHECKED}) — tes timings viennent d'ici, des données Riot ou de la timeline de la partie, jamais d'une estimation\n${factsText()}\n\n## Fiches\n`;
  return facts + BIBLE.map(
    (f) =>
      `### ${f.title} [${f.id}]\nPrincipe : ${f.principle}\nSignes : ${f.signs.join(" ; ")}.\nCorrection : ${f.fix}${f.highElo ? `\nHaut niveau : ${f.highElo}` : ""}\n✗ Évident (à ne pas donner) : « ${f.obvious} »\n✓ Précis (le niveau attendu) : « ${f.better} »`,
  ).join("\n\n");
}
