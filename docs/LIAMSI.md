# Liamsi — l'agent vidéo de CoachGG

Liamsi est l'agent vidéo de CoachGG : il **analyse** les parties (quand tu meurs, pourquoi, quoi faire à la place) et
**monte** le résultat en vidéo. Cette première brique est le **moteur de montage** ; l'analyse « surpuissante » (agent
Claude qui enquête dans la vidéo, détection indépendante de la couleur et de la durée) vient ensuite.

## Le montage (`liamsi/montage/`)

Il remplace l'ancien rendu Python (`analysis/render_clip.py`, conservé comme repli) pour la **vidéo récap** et les
**clips annotés exportés**. Même entrée (spec JSON construite par `src/server/recap.ts` et `src/server/clipExport.ts`),
même protocole (`PROGRESS n` sur stderr, JSON sur stdout).

**Principe, repris du monteur Kenzo** : chaque image du film est une page web (`stage/`) dessinée pour 1920 px de large
— vraies polices de la marque, dégradés, verre, lueurs, courbes d'animation — mise à jour image par image puis capturée
par Chromium. Tout est une fonction pure du temps : le rendu est déterministe et peut être découpé entre plusieurs
onglets qui travaillent en parallèle (un par cœur, 4 au plus), puis réassemblé sans réencodage.

| Fichier | Rôle |
|---|---|
| `plan.cjs` | Plan de montage (pur, testé) : images sources, ralenti, durée des pauses, karaoké, piste son, bruitages. |
| `geometry.cjs` | Géométrie des annotations, identique au lecteur web (trajets horodatés, « non vu », fondus). |
| `stage/stage.css`, `stage/stage.js` | Direction artistique et animations de chaque écran. |
| `render.mjs` | Orchestration : images sources (FFmpeg), Chromium en parallèle, encodage, son du jeu + bruitages. |

### Ce que montre la récap
1. **Intro** : titre qui monte mot à mot, tuiles de la partie (les chiffres défilent), programme des moments.
2. **Chapitre** : grand numéro qui se remplit à la couleur du type de moment, titre, progression.
3. **Extrait** : phase en cours (contexte, ralenti ×0,5 feutré, décision, conséquence), frise du moment, annotations
   redessinées en vectoriel avec lueur.
   **Pause sur la décision** : impact, zoom, image assombrie ; la minimap **s'envole** de sa place jusqu'en grand avec
   les trajets ; le panneau « ce qui s'est passé / à faire à la place » arrive ; le conseil s'écrit en **karaoké**.
   La pause dure le temps de lire (5 à 11 s selon la longueur du conseil).
4. **Bilan** : résumé, 3 priorités, objectif de la prochaine partie, puis signature.

Son : le son du jeu est gardé (feutré pendant le ralenti, coupé pendant la pause), plus des bruitages doux aux temps
forts (kit de Kenzo, `analysis/sfx/`). Formats : 16:9, ou **vertical 9:16** (`RECAP_FORMAT=vertical`) avec la minimap
en grand sous le jeu.

### Compétences de montage (reprises du paquet Kenzo)
Les règles des meilleurs monteurs, appliquées automatiquement à chaque vidéo :

| Compétence | Ce que fait Liamsi |
|---|---|
| **Rampe de vitesse** | On n'entre plus dans le ralenti d'un coup : la vidéo freine en douceur (×1 → ×0,5), freine encore juste avant la décision (« virgule dramatique », ×0,25), puis relance en douceur après la pause. Le son suit : plus c'est lent, plus il est feutré. |
| **Zoom choc sur la décision** | Petit recul d'élan, poussée brutale **vers toi** (pas vers le centre de l'écran), impact sec : secousse qui s'éteint, éclair chaud, bruitage à l'image près. Flou de bougé seulement pendant la poussée. |
| **Verrouillage de la cible** | Quatre coins se resserrent sur ton champion pendant l'élan et claquent à l'impact. |
| **Immobilité avant le point culminant** | 0,4 s de rien entre l'impact et l'arrivée du panneau d'explication : le temps de comprendre qu'on s'est arrêté. |
| **Loi du vecteur** | Chaque raccord sort et entre dans le même sens, à la même vitesse, coupé en plein mouvement. Sens du film : vers la gauche. Le bilan (la conclusion) arrive **par le bas** : direction réservée à l'élévation. |
| **Accroche (2 premières secondes)** | Le titre de l'intro monte dès la première image. |
| **Pas de flottement** | Plus de fonds qui ondulent en boucle (« la vidéo attend ») : la caméra dérive avec intention, en parallaxe, et se rapproche lentement. |
| **Cascades courtes** | Une cascade de mots ou de cartes tient toujours en 0,5 s, quelle que soit la longueur du titre. |
| **Son sur chaque temps fort** | Souffle à la poussée du zoom, impact, clic quand le trajet conseillé se dessine, un coup sec par priorité du bilan. |

Réglages communs dans `plan.cjs` (`RAMP`, `CRASH`), partagés par le plan, la page et les bruitages.

### Lancer, mettre au point
```bash
npx playwright-core install chromium          # une fois
node liamsi/montage/render.mjs spec.json      # vidéo complète
node liamsi/montage/render.mjs spec.json --stills 1.5,8,20 ./images   # quelques images, pour régler le design
python analysis/bench/demo_recap.py <banc> sortie.mp4 --liamsi [--vertical]   # démo sur le banc d'essai
```
Vitesse mesurée (4 cœurs, 1080p) : environ 3 s de calcul par seconde de vidéo.

## La science du jeu (`src/lib/coaching/`, `src/server/analysis/gameKnowledge.ts`)

Objectif : plus aucun conseil « évident » (« regarde ta minimap », « joue plus safe »). Un conseil doit être propre à
**cette** mort.

| Brique | Rôle |
|---|---|
| **Bible de coaching** (`bible.ts`) | 23 fiches écrites par CoachGG (états de vague, suivi du jungler, absences, fenêtres de sorts et de Flash, paliers de niveau et d'objets, aggro des sbires, préparation des objectifs, voies latérales, vision, portée de menace, combats, rapport de force, poursuites, priorité de voie, jungle, support, coût d'une mort, gourmandise, ganks, distance d'échange, Téléportation). Chaque fiche : principe, signes visibles, correction, nuance haut niveau, et un exemple **✗ évident / ✓ précis**. Toute la bible est dans le prompt système (en cache : payée une fois par partie). |
| **Fiches prioritaires** | Pour chaque mort, `selectFiches` désigne les 3-4 fiches à vérifier d'abord, selon les faits mesurés (timeline Riot : isolé, retard de niveau, sans balise, objectif perdu…), le rôle et la phase de jeu. |
| **Champions** (`gameKnowledge.ts`) | Données officielles Riot (Data Dragon) du joueur, du tueur et des ennemis impliqués : sorts, temps de recharge, portées, conseils officiels « jouer contre ». Permet des conseils du type « son R a 130 s de recharge, il venait de l'utiliser ». |
| **Faits vérifiés** (`facts.ts`) | Timers et chiffres du patch actuel, chacun avec sa source (wiki League of Legends, vérifié le 2026-12-06) : camps 0:55, carapateurs 2:55, dragon 5:00, larves 8:00, Héraut 15:00, Nashor 20:00 (Atakhan retiré au 26.01), vagues, XP des niveaux, plaques, tourelles, temps de mort, sorts d'invocateur, balises, primes. Liamsi doit les affirmer sans conditionnel et n'invente jamais un chiffre absent. |
| **Repères mesurés par rang** | Moyennes réelles des parties classées collectées par CoachGG (`MetaBenchmark`) pour le rôle du joueur, au rang visé et en Challenger, comparées à sa partie (sbires, or, vision par minute, morts). **Au moment de chaque mort** : sa dernière minute de référence (5, 10, 15 ou 20) face à la moyenne Challenger du même champion au même rôle (or, sbires, écart avec l'adversaire direct ; `laneMomentLine`, au moins 20 parties) — l'IA dit si la mort vient d'un retard de ressources ou d'une décision malgré une avance. Données remplies par la collecte META_CRAWL (rangs Challenger, Grand Maître, Maître) une fois la clé Riot de production en place. |
| **Rang** | Fer-Argent : une idée simple mais précise ; Or-Émeraude : vagues, timings, fenêtres ; Diamant+ : le détail qui fait la différence. |
| **Détecteur** (`specificity.ts`) | Refuse un conseil sans au moins deux accroches précises (timing, chiffre, sort, vague, objectif, champion, lieu). Un conseil évident est **renvoyé une fois à l'IA** pour réécriture ; le résultat est noté (`evidence.ai.specific`, `sharpened`). |
| **Bilan et règles sans IA** | Le bilan IA suit les mêmes exigences ; les exercices du bilan sans IA sont devenus des exercices concrets et mesurables. |

### Les coups nommés (`plays.ts`, `playPaths.ts`)

Le coach ne dit pas seulement « tu es mort isolé » : il **nomme le coup** qu'il fallait faire, dit comment le faire et ce
qu'il rapporte, et propose un plan B. Exemple : « Le coup à faire : Mise en place d'objectif. Ou bien : Contre-gank. »

- **Lexique** : 23 coups qui existent dans le jeu (gel de vague, slow push, crash, retour « cheater », rebond de vague,
  farm des voies latérales, suivi du jungler, vision avant le brouillard, balayage d'objectif, contre-gank, mise en place
  d'objectif, crossmap, push puis roam, flanc en Téléportation, split 1-3-1, regroupement, timing de retour, désengagement,
  peel, plongée sur l'aggro, spacing, kiting, appât). Chaque coup : définition, quand, comment, ce que ça rapporte, limite.
  Tout le lexique est dans le prompt système de l'IA, qui doit nommer le coup dans ses conseils.
- **Choix** (`choosePlays`) : à partir des facteurs mesurés (isolé, retard de niveau, sans balise, en infériorité, retard
  d'or, objectif perdu, absent d'un combat, mauvais retour, baisse de farm, position risquée), du rôle et de la phase. La
  cause principale du diagnostic compte double ; deux coups de la même famille et du même trajet ne sont jamais proposés
  ensemble. Un échange (ton tueur meurt aussi) ne reçoit pas de coup « à la place ».
- **Où on le voit** : le coup principal est la première alternative (panneau « à faire à la place » de la récap), le plan
  B suit ; le conseil le nomme (≤ 300 caractères, le plan B saute d'abord) ; les morts, absences, erreurs de macro et
  positions risquées de la vidéo en reçoivent.
- **Trajets « à faire »** (`playPaths.ts`) : chaque coup a une destination sur la carte (tour alliée en retrait, base,
  allié le plus proche, fosse de l'objectif, voie latérale, ou sur place). Sur la carte du moment, la flèche « fait » montre
  le trajet réel et une ou deux flèches portent le **nom du coup** vers leur destination.

Sources : principes de jeu rédigés par CoachGG et données publiques de Riot. Aucun contenu de guide payant ou de coach tiers
n'est repris. Pour enrichir la bible, le mieux est de faire relire et compléter les fiches par un coach ou un joueur haut classé.

## Ce qui vient ensuite
- **Détecter** : morts exactes via l'app desktop et la timeline Riot ; détection dans l'image indépendante de la couleur
  et de la durée (compte à rebours de réapparition, K/D/A, barre de sorts) pour les vidéos importées.
- **Enquêter** : agent Claude avec des outils (voir des images à un instant, zoomer la minimap, lire les événements
  Riot) pour expliquer chaque mort.
- **Monter plus** : formats courts automatiques par moment (reel 9:16 d'une mort), à partir du même moteur.
