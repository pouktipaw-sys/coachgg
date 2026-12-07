# Analyse vidéo assistée (phase 4) — `auto-0.4.0`, expérimentale

## Principe
Des **signaux visibles dans l'image** sont mesurés, des **règles versionnées** les transforment en propositions de moments, et **le propriétaire valide ou rejette** chaque proposition. Rien n'est publié automatiquement.

Aucune lecture mémoire, aucun modèle entraîné, aucune donnée Riot, aucun GPU.

## Pipeline (tâche `ANALYZE_RECORDING`)
| Étape | Contenu | Statut possible |
|---|---|---|
| 1. Validation | vidéo prête, métadonnées présentes | échec définitif sinon |
| 2. Association au match | indique si un match est lié | ignorée si aucun |
| 3. Synchronisation | temps de jeu ajouté aux observations si `gameStartOffsetMs` est défini | ignorée sinon |
| 4–5. Extraction / sélection | `analysis/analyze.py` : échantillonnage à 2 i/s (FFmpeg → NumPy/OpenCV), signaux, séquences, planches de contexte | avertissement si minimap non définie |
| 6–8. Propositions | `src/lib/analysis/rules.ts` (pur, testé) : observations, interprétation, alternatives, confiance | |
| 9–10. Annotations et enregistrement | brouillons `AUTOMATIC` + annotations + planche JPEG | |

Statut final : `NEEDS_REVIEW` (propositions à valider), `PARTIAL` (avertissement, rien trouvé), `SUCCEEDED` (rien trouvé), `FAILED`, `CANCELLED`. Chaque étape est tracée avec sa durée (`AnalysisJob.result.steps`), même en cas d'échec. Coût externe : 0 (traitement local), temps de traitement enregistré.

Robustesse : sous-processus Python sans shell, délai max (`ANALYSIS_TIMEOUT_SEC`), threads limités, annulation (processus tué), dossier temporaire supprimé, sortie validée par zod (noms de fichiers compris), 2 essais max ; Python/OpenCV absent = échec définitif « non configurée ». **Idempotent** : une relance remplace les brouillons automatiques précédents et ne recrée pas une proposition déjà validée ou rejetée. L'analyse se lance automatiquement après le traitement si le worker dispose de Python/OpenCV ; elle peut être relancée avec un contexte de 6, 10 ou 15 s.

## Signaux et règles
| Signal | Mesure | Proposition |
|---|---|---|
| Écran grisé | **perte des couleurs** de la vue de jeu (hors interface du bas), mesurée de deux façons et rapportée à la référence **locale** de la vidéo (centile 80 sur ±60 s, juste même si la mort occupe 70 % de la vidéo) : saturation médiane (insensible à la luminosité, aux webcams et chats restés en couleur) et dispersion des chromaticités r/(r+g+b), g/(r+g+b) (insensible à une **teinte** uniforme : écran de mort bleuté, sépia, rougi par un filtre ou une vidéo étalonnée). Segment délimité sous 45 %, passant au moins une fois sous 35 % ; gris partiel (25-35 %) seulement sur chute nette (< 1 s) et ≥ 3 s. Garde-fous : relief de l'image conservé (≥ 45 % du contraste local habituel : un panneau uni, une boutique, un écran noir ne passent pas), image lisible. **Durée** : ≥ 2 s à la cadence d'analyse, sinon mesurée finement à 12 i/s : ≥ 1 s au milieu de la vidéo (montage qui coupe la mort ; un éclair gris de 0,5 s ne compte pas), ≥ 0,8 s coupé par le début ou la fin. Début retrouvé à l'image près (60 i/s). Calé sur un vrai clip de stream et sur 38 vidéos de test | « Mort probable, contexte à revoir » — type *Situation intéressante* (jamais *erreur*), confiance « ne permet pas de conclure » |
| + marqueurs rouges minimap | hausse ≥ 1 % de la surface de la minimap **avant** l'écran grisé, par rapport aux 20 s précédentes ; centroïde des nouveaux pixels rouges | confiance faible, catégorie Vision, une alternative **conditionnelle** avec ses limites, annotation minimap « marqueurs rouges (non identifiés) » |
| Combat | **mouvement propre** de l'image, caméra retirée (voir « Combat ou mouvement de caméra ») ≥ 1,8 × la normale de la vidéo avec un ennemi et un allié au contact (barres de vie à ≤ 30 % de la largeur), ou ≥ 3 × avec un ennemi visible ; ≥ 2 s, trous ≤ 2 s fusionnés, hors fenêtres de mort, 15 max | « Combat » (confiance faible) ou « Combat probable » — aucune décision évaluée |

Pour chaque séquence : planche de 8 images couvrant le contexte **avant** l'événement, mesures brutes consultables (`autoEvidence`).

Garde-fous codés et testés : aucune mesure postérieure à l'événement n'est utilisée pour juger la décision ; instant de pause placé par défaut 2 s avant l'écran grisé et signalé comme tel ; confiance jamais « élevée ».

## Revue et visibilité
- Brouillons visibles **uniquement par le propriétaire** (lecteur, badge « proposition automatique — à valider »). Les personnes avec qui la vidéo est partagée ne voient que les moments validés.
- Valider → moment publié (« automatique, validée », « et corrigée » si modifié). Rejeter → masqué avec ses annotations, conservé pour la mesure.
- Administration : taux de validation par version de règles = validées / (validées + rejetées).

## Mesurer la précision
La précision sur de vraies parties doit être **mesurée**, pas supposée. Trois outils :

1. **Dans l'application** (page d'une vidéo, panneau « Mesurer la précision ») :
   - *Vérité terrain manuelle* : mettre la vidéo en pause à l'instant d'une mort réelle, puis « Marquer une mort ».
   - *Vérité terrain Riot* : « Importer les morts (timeline Riot) » — morts du joueur issues de MATCH-V5 `/timeline` (`CHAMPION_KILL` dont il est la victime), converties en temps vidéo. Conditions : clé API, vidéo liée à un match importé de Riot, vidéo synchronisée (onglet « Synchro »). Prioritaire sur le marquage manuel.
   - Résultat : précision (détections correctes / détections), rappel (morts retrouvées / morts réelles), F1, décalage moyen, liste cliquable des morts manquées et des fausses alertes.
2. **Administration** : agrégat par version de règles (somme des vrais/faux positifs sur toutes les vidéos étiquetées), sans accès au contenu des vidéos.
3. **Banc d'essai hors ligne**, sans base ni réseau :
   ```bash
   npm run benchmark:analysis -- ./mon-jeu-de-test --out rapport.json
   ```
   Le dossier contient les vidéos et `labels.json` (`{"partie.mp4": {"deaths": ["3:12", 701.5], "minimap": {"x":0.81,"y":0.69,"w":0.19,"h":0.31}}}`, temps vidéo).

Règles d'appariement : une détection « écran grisé » est correcte si elle commence à ±2,5 s d'une mort réelle ; appariement un pour un (deux détections pour une mort = 1 correcte + 1 fausse alerte). Les détections brutes de chaque analyse sont conservées (`AnalysisJob.result.detections`) ; les analyses antérieures doivent être relancées.

Protocole recommandé avant de sortir du statut expérimental : au moins 20 parties complètes, de rôles et résolutions variés, étiquetées par la timeline Riot si possible ; publier version des règles, nombre de vidéos, précision, rappel. Recueillir le consentement des joueurs dont les vidéos composent le jeu de test.

## Limites connues
- Précision sur de **vraies parties : non mesurée**. Tests réalisés sur une vidéo de synthèse contrôlée. La revue humaine sert de mesure de terrain.
- L'écran grisé peut avoir d'autres causes (effets, menus). Une zone de la carte très terne traversée d'un coup (couleurs à 38 % de la normale sur le banc d'essai) reste proche du seuil du gris partiel (35 %) : à mesurer sur de vraies parties. Combat / caméra : seuils calés sur le banc synthétique, à confirmer sur de vraies parties (rapport `real_report.py` : planches `combat_k` et `camera_k`) ; un combat entre champions dont les barres de vie sont masquées (interface réduite, mod) n'est repéré que par le mouvement, avec un ennemi visible. Les marqueurs rouges peuvent être des signaux ou des structures.
- Résolution d'analyse de 320 px : position minimap approximative (± 1/10 de la minimap).
- La zone minimap doit être définie à la main (pas de détection automatique).
- Non couvert : placement, compétences, ressources, objectifs, positions des champions.

## Lancer
```bash
python3 -m venv .venv-analysis && .venv-analysis/bin/pip install -r analysis/requirements.txt
```
```bash
.venv-analysis/bin/python -m unittest discover -s analysis
```


## Timeline Riot (analyse précise)

Quand la vidéo est **liée à une partie importée de Riot** et **synchronisée** avec l'horloge du jeu, chaque mort réelle du joueur
(timeline MATCH-V5) devient un moment, même si l'image ne l'a pas détectée :

- **Faits mesurés** : tueur et assistants, alliés à portée (moins de 2 500 unités), allié le plus proche, balises posées dans les
  3 minutes, moitié de carte, objectif pris par l'ennemi dans la minute, échange (le tueur meurt dans les 15 s), écart d'or.
- **Diagnostic** (`diagnoseDeath`, testé) : objectif perdu → rotation ; isolé face à 2 ennemis ou plus → placement ; dans la moitié
  adverse sans balise → vision ; infériorité numérique → engagement ; échange → non classé comme erreur.
- **Schéma sur la minimap** (si la zone minimap est définie) : lieu de la mort, ennemis, alliés à portée, flèche de repli vers la base.
- **Limites** : la timeline donne les positions **une fois par minute** ; entre deux, elles sont interpolées (signalé dans le texte).
  Le lieu de la mort, le tueur et les assistants sont exacts.
- Une mort détectée à l'image (écran grisé) à moins de 5 s est fusionnée avec la mort réelle. Avec une clé Anthropic, Claude reçoit
  ces faits mesurés en plus des images et conserve le schéma minimap.
- La timeline compacte est stockée sur le match à l'import (`Match.timelineFacts`), ou récupérée à la demande pour les anciens matchs.

### Liaison et synchronisation automatiques

Avant l'étape timeline, l'analyse tente de se passer de toute manipulation :

1. **Liaison** (si la vidéo n'est liée à aucune partie) : la date d'enregistrement est lue dans le nom du fichier
   (client LoL « … 2024-09-18 19-24-33 », OBS, ShadowPlay, Outplayed…) ou fournie par l'application PC ; la partie Riot
   importée qui contient cette heure (± 10 min) est retenue. L'heure du fichier est l'heure locale du PC qui fait tourner CoachGG.
   Sans date dans le nom (fichier renommé), les indices suivants sont essayés dans l'ordre : date de création inscrite dans
   la vidéo (tag `creation_time`, valeurs par défaut 1904/1970 écartées), puis date de modification du fichier envoyée par le
   navigateur (≈ fin de l'enregistrement). Une partie plus courte que la vidéo (− 10 min de marge) n'est jamais retenue.
   La note de l'étape indique l'indice utilisé ; en cas d'échec, elle dit pourquoi (aucune partie importée, ou dates essayées).
2. **Synchronisation** (si le décalage est inconnu) : les morts vues à l'image (écrans grisés) sont alignées sur les morts
   réelles de la timeline ; le décalage est accepté avec **au moins 2 concordances** à ± 1,5 s, puis affiné (moyenne).

Sinon, l'étape l'indique et les réglages manuels (encadré « Informations », onglet « Synchro ») restent disponibles.

### Précision des positions (v2)

- **Repères** : en plus des positions minute par minute, chaque kill sert de repère (victime : position exacte ;
  tueur et assistants : près du lieu du kill), et chaque **réapparition** replace le joueur à sa fontaine.
- **En vie ou mort** : temps de mort estimé selon le niveau (barème par niveau, allongé après 15 min) ; un joueur
  mort n'est jamais compté comme « allié à portée » ni comme « absent ».
- Chaque position indique sa fiabilité (écart au repère le plus proche) ; au-delà de 30 s, la confiance baisse.

### Mauvais moments sans mort

- **Absent d'un combat perdu** : combat = 3 kills ou plus à moins de 15 s et 3 500 unités les uns des autres ; perdu
  d'au moins 2 morts d'écart ; joueur en vie, non impliqué, à plus de 5 000 unités.
- **Objectif pris loin de toi** : dragon, Nashor, Héraut ou larves pris par l'ennemi alors que le joueur, en vie, était
  à plus de 6 000 unités de la fosse (sans doublon avec un combat perdu dans les 30 s).
- Chaque moment : schéma minimap (ta position, le combat ou l'objectif, flèche « Rejoindre »), conseil, clip
  « Occasion manquée ». L'interprétation rappelle qu'il faut vérifier (tu faisais peut-être autre chose d'utile).

### Erreurs sans mort : retours à la base et sbires (`src/lib/riot/macroFacts.ts`)

Mesurées par la timeline Riot v2 (or en poche, sbires et position une fois par minute ; achats et objectifs à la seconde).
Une timeline stockée en v1 (sans sbires ni achats) est récupérée à nouveau si la clé Riot le permet.

| Erreur | Règle | Ce qui est montré |
|---|---|---|
| **Retour raté** | ≥ 1 500 or en poche, en vie, pendant ≥ 2 min sans passer à la boutique (après 3:00, hors 2 dernières minutes) | or gardé, durée, mort éventuelle avec cet or |
| **Retour au mauvais moment** | achat à la base dans les 75 s avant un objectif majeur pris par l'ennemi | remplace le moment « objectif pris loin de toi » (même événement, cause plus précise) ; schéma : ta position, l'objectif, flèche « Rester pour l'objectif » |
| **Sbires perdus** | ≥ 2 minutes de suite à ≤ 40 % de ton rythme habituel de la partie (médiane), en vie, perte ≥ 8 sbires ; support ignoré ; une minute basse seule = retour à la base normal | sbires perdus, or estimé (20 or par sbire), trajet estimé sur la minimap |
| **Bilan de voie** | écart de sbires et d'or avec l'adversaire du même rôle à 10 et 15 min | première ligne des constats du bilan |

Chaque erreur devient un moment « Erreur » (catégorie Ressources ou Rotations, confiance moyenne), un clip, des pastilles
chiffrées, et compte dans la gravité et les erreurs récurrentes du bilan. Limites : une mesure d'or et de sbires par
minute ; une absence de sbires peut être un choix utile (objectif, déplacement pour un kill) : l'interprétation le rappelle.
Le placement fin en combat (sans mort) ne se mesure pas avec la timeline : seule l'analyse des images (IA) peut l'aborder.

### IA : minimap agrandie

Quand la zone minimap est connue, Claude reçoit en plus une image 512 × 512 de la minimap 2,5 s avant la mort, avec la
consigne de compter ennemis et alliés ; les faits mesurés de la timeline font foi.

### Reconstitution tactique sur la minimap

Pour chaque mort (et chaque moment « absent »), les trajets estimés des joueurs concernés sont dessinés sur la minimap
**au rythme de la vidéo** : toi (doré), les ennemis impliqués (rouge), les alliés à portée (bleu), sur les 15 s qui
précèdent. Ce sont des annotations « trajet horodaté » (`geometry.times`, un point par seconde, positions interpolées
entre les repères de la timeline) ; le lecteur web et l'export vidéo utilisent le même calcul (`timedProgress`).
Dans le récap et les exports, elles apparaissent dans la minimap agrandie.

## IA experte (v2)

**Faits experts mesurés (sans clé IA)** : niveaux (toi et moyenne des ennemis impliqués), or non dépensé à la dernière
minute, durée de la mort, état du dragon et du Nashor (disponibles ou dans la minute, d'après les prises précédentes).

**Diagnostic** : une cause principale (échange, objectif perdu, retard de 2 niveaux, isolé, sans vision, infériorité,
or non dépensé) et la liste des **facteurs aggravants** mesurés. Chaque mort enregistre ses facteurs (`flags`).

**Claude (si clé)** : méthode de coach (grille vague / vision / rapport de force / sorts visibles / position, puis faits
mesurés, puis 1 à 3 causes classées), preuves citées pour chaque affirmation (« image n », « minimap », « faits »),
incertitudes déclarées. Garde-fous dans le code : preuves citant une image inexistante rejetées, confiance « moyenne »
seulement avec 2 preuves valides, cause mesurée par la timeline prioritaire sur celle de l'IA.

**Enquêteur (Liamsi)** : Claude ne se contente plus des 6 images fixes des 8 dernières secondes. Avec l'outil
« regarder », il revient lui-même en arrière dans la vidéo comme un coach : jusqu'à 60 s avant la mort (pourquoi le
joueur était là), zoom « minimap » (alliés, ennemis), « hud » (vie, sorts, Flash, objets) ou « centre » (autour du
champion), 4 images par demande, 3 tours au plus (`ANALYSIS_AI_LOOKS`). Les images reçues sont numérotées à la suite
(Image 7, 8…) et peuvent être citées comme preuves. L'enquête est enregistrée (`autoEvidence.ai.investigation` :
instants, zooms, hypothèse vérifiée). Garde-fous : instants bornés, nombre de tours plafonné (au-delà, l'outil répond
« enquête terminée »), une image zoomée ne sert jamais de repère pour le dessin, gros bloc d'images initial mis en cache.

**Bilan** : erreurs récurrentes mesurées (facteur présent dans au moins 2 moments) en tête ; la priorité n°1 en traite une.
Avec Claude, il reçoit les facteurs et faits de chaque moment.

## Banc d'essai et calibrage (précision mesurée)

`npm run bench:corpus -- dossier` génère 38 vidéos de type LoL avec leurs bonnes réponses (`analysis/bench/make_corpus.py`) :
1080p, 720p, 1440p, ultra-large, 60 i/s, compression forte, webcam et chat de streamer, mort courte, mort coupée par la
fin, morts rapprochées, minimap à gauche, petite et grande, et des **pièges** : scène sombre, tableau des scores,
boutique, fondu au noir, partie sans mort. L'écran de mort grise le jeu en ~0,3 s, l'interface et la minimap restent en
couleur (comme dans LoL). `npm run bench:run -- dossier` mesure : morts trouvées, fausses alertes, manquées, écart sur
le début de la mort, recouvrement de la minimap détectée (IoU). Fonctionne aussi sur de vraies vidéos étiquetées
(`labels.json` : `deaths` en secondes, `minimap` facultatif).

| Mesure (20 vidéos, 24 morts) | Avant | Après |
|---|---|---|
| Morts trouvées (rappel) | 23/24 (96 %) | **24/24 (100 %)** |
| Fausses alertes (pièges compris) | 0 | **0** |
| Écart moyen sur le début de la mort | 207 ms (max 267) | **47 ms (max 50)** |
| Minimap trouvée automatiquement | — (réglage à la main) | **20/20, recouvrement 98,8 % (1 à 2 px)** |

Ce qui a changé :
- **Début de la mort à l'image près** : affinage à 60 i/s, puis on remonte au début du fondu ; une **chute brutale**
  est le début elle-même (vérifié sur un vrai clip de stream : une petite baisse de décor 0,5 s avant la mort ne doit
  pas être prise pour le début — 9,217 s et 28,217 s pour des débuts réels à 9,20 s et 28,23 s).
- Mort courte qui s'arrête moins d'1 s avant la fin d'un clip : comptée.
- **Minimap détectée automatiquement** : bords fixes (persistants) sur 7 images, recherche du carré le plus net dans un
  coin bas, puis chaque côté calé au **milieu du trait du cadre** (deux bords : extérieur et intérieur). Si aucun cadre
  net (webcam par-dessus, montage de plusieurs streamers), rien n'est inventé : réglage à la main.
- Zone détectée **enregistrée** sur la vidéo quand aucune n'a été réglée : schémas, trajets et encart minimap des clips
  disponibles sans réglage.
- **Trajets** sur la minimap : 4 points par seconde (au lieu de 1), fin du trajet conservée (la plus proche du moment).

Limites : vidéos du banc **synthétiques** (règles calées dessus + un vrai clip) ; à confirmer sur de vraies parties
complètes avec l'outil d'évaluation intégré (« Importer les morts (timeline Riot) »).

### Couleur et durée de l'écran de mort (analyseur auto-0.2.0)

13 scénarios ajoutés au banc (38 vidéos, 43 morts) : écran de mort **teinté** bleu, sépia ou rouge (filtre de stream,
ReShade), gris **partiel**, vidéo **délavée** (couleurs à 35 %), **teinte chaude** sur toute la vidéo, mort **dès la
première image**, mort de **1,2 s** coupée par la fin, mort de **1,5 s** au milieu, mort qui occupe **70 %** de la
vidéo, délavée + compressée + courte, et deux pièges : **zone terne** traversée (couleurs à moitié pendant 9 s) et
**éclairs gris** de 0,4 et 0,6 s.

| Mesure (38 vidéos, 43 morts) | auto-0.1.0 | auto-0.2.0 |
|---|---|---|
| Morts trouvées (rappel) | 34/43 (79 %) — toutes les morts teintées, partielles, très courtes et majoritaires manquées | **43/43 (100 %)** |
| Fausses alertes (pièges compris) | 0 | **0** |
| Écart moyen sur le début de la mort | 48 ms | **≤ 50 ms** |

Ce qui a changé : deuxième mesure des couleurs insensible à la teinte (dispersion des chromaticités), référence locale
(centile 80 sur ±60 s) au lieu de la médiane de toute la vidéo, plus de désactivation sur les vidéos peu colorées,
garde-fou de relief (contraste local), durée mesurée finement (12 i/s) pour les segments courts, gris partiel accepté
seulement sur chute nette. Marges mesurées : vraies morts à 5-20 % des couleurs habituelles, mort partielle 29 %,
zone terne 38 % (seuil strict 35 %), tableau des scores 60 %, boutique 70 %.

### Combat ou mouvement de caméra (analyseur auto-0.3.0)

Avant : « forte activité » = l'image change beaucoup — un combat **ou** la caméra qui glisse, un clic sur la minimap,
le farm aux sorts. Maintenant, par image analysée (2 i/s, lecture en 960 px) :

1. **Retrouver le glissement de la caméra** (image de 480 px). *Propositions* : 10 morceaux du décor répartis sur les
   bords de l'écran (le centre, où ont lieu les combats, est évité) cherchent chacun leur meilleur décalage (±22 % de
   l'image), plus « caméra immobile » et le glissement de l'image précédente. *Vérification* : chaque proposition est
   notée par la ressemblance du pourtour de l'image une fois le glissement retiré, **bloc par bloc** (corrélation
   normalisée, médiane des blocs). Une webcam, un chat, la minimap, l'interface ou un combat au bord ne sont qu'une
   minorité de blocs : c'est le décor de la carte qui décide. Aucune proposition ne colle (ressemblance < 0,6) →
   **image ignorée** : saut de caméra (clic minimap, barre espace), caméra plus rapide que la recherche, changement de
   scène. Une image ignorée ne compte jamais comme du mouvement.
2. **Mouvement propre** : pixel par pixel, le plus petit écart entre « caméra retirée » et « sans retirer » (la carte
   qui défile et les incrustations fixes ne comptent pas), sur une grille de 4 × 8 zones. Chaque zone est comparée à
   **son propre niveau habituel** sur la vidéo : ce qui bouge tout le temps au même endroit (webcam animée, chat, eau,
   bruit de compression) s'annule ; un combat ressort.
3. **Barres de vie des champions** : rectangles pleins rouges (ennemis) ou bleus/verts (alliés, toi), 7 à 16 px de
   haut en 1080p, cadre sombre ; barres de sbires (trop fines) et décor coloré sans cadre écartés. Donne le nombre
   d'ennemis / alliés visibles et leur distance.

**Combat** = mouvement propre inhabituel ≥ 1,8 × la normale de la vidéo (normale comptée au moins 1,5 % de l'image :
le bruit de compression d'une vidéo très calme ne suffit pas) **et** ennemi et allié au contact (≤ 30 % de la largeur),
ou ≥ 3 × avec un ennemi visible. Caméra impossible à retirer pendant un combat (balayage très rapide) : seules des
barres clairement mêlées (≥ 2 ennemis et un allié à ≤ 15 %) pendant ≥ 3 s font un combat, en confiance faible.

| Banc synthétique (48 vidéos, dont 10 de combat et pièges) | auto-0.2.0 (« forte activité ») | auto-0.3.0 |
|---|---|---|
| Combats trouvés | — (signal non distinctif) | **7/7** (webcam + chat + compression, caméra qui bouge, 1440p 60 i/s, 720p, 3 s, combat + mort) |
| Fausses alertes (48 vidéos, webcams et morts comprises) | — | **0** |
| Morts (non-régression) | 43/43 | **44/44**, 0 fausse alerte, écart moyen 46 ms |
| Pièges déjoués | — | **6/6** (caméra très rapide, sauts de caméra, ennemi calme à côté, farm aux sorts, balayages autour des combats) |
| Glissement de caméra (comparé à la vraie caméra) | — | 0 erreur pendant les combats ; trop rapide / saut → image ignorée |

Coût : ~0,1 × la durée de la vidéo (une partie de 35 min ≈ 3 min d'analyse). Seuils calés sur le banc : à confirmer
sur de vraies parties avec `real_report.py` (planches `combat_k` et contrôle inverse `camera_k` : les moments où la
caméra bouge le plus **sans** combat détecté).

### Premier calage sur de vraies parties (analyseur auto-0.4.0)

5 extraits de vraies parties (2 min chacun, 720p, interface standard, 5 champions et rôles différents, vers la 12e-14e
minute), vérifiés à l'œil et par le K/D/A affiché en haut à droite (aucune mort du joueur dans ces extraits ; des kills
et des assists dans 4 d'entre eux).

| Mesure (5 vraies parties) | auto-0.3.0 | auto-0.4.0 |
|---|---|---|
| Fausses morts | **2 / 2 détections fausses** : retour à la base (sol de pierre grise de la fontaine, boutique ouverte) | **0** |
| Champions ennemis repérés à l'écran | **jamais** (0 sur les 240 images de chaque vidéo) | dans la plupart des combats |
| Combats trouvés | 2 (dans 1 seule vidéo) | **8, tous vrais** (dragon, escarmouches à la tourelle, combat d'équipe, kill) ; 1-2 petits échanges manqués |

Ce qui ne marchait pas en vrai, et ce qui a changé :
- **Barres de vie des champions** : la compression rend le fin cadre noir flou, la barre de l'ennemi est plus sombre que
  sur le banc, et **ta propre barre est jaune** (pas verte). Nouveau critère : la **case du niveau**, carré sombre collé
  à gauche de la barre, que seuls les champions ont (ni les sbires, ni les monstres, ni le décor) ; remplissage plein et
  régulier (le texte du chat est écarté) ; 4 à 9 px de haut en 540p (la fine barre de mana dessous est écartée) ;
  portraits des alliés à droite de l'écran ignorés.
- **Ta vie lue sur l'interface** (même code que le suivi minimap, `track.hp_series`), à chaque image analysée :
  - un écran grisé pendant lequel ta barre reste remplie (vie médiane ≥ 25 %) n'est pas une mort (`drop_alive`) ;
  - **combat** = ta vie baisse d'au moins 6 % en 3 s avec un champion ennemi à l'écran (± 2 s). Sur de vraies parties
    la caméra bouge sans arrêt (40 à 55 % des images impossibles à recaler) : le mouvement de l'image seul ne suffit
    pas. Une tourelle ou un monstre qui te tape ne compte pas (pas de case du niveau).
- Le rapport `real_report.py` liste les écrans grisés écartés (`grisEnVie`) et indique si la vie a pu être lue.
- Combat par la vie : l'ennemi doit être **au contact dès le début de la perte** (une perte commencée avant son arrivée
  ne compte pas) et il faut **de l'action à l'écran** (≥ 1 % de l'image en mouvement propre ; vrais combats : 2 à 8 %).
- Banc de synthèse (non-régression, 48 vidéos) : morts **44/44**, 0 fausse alerte, écart moyen 46 ms ; combats **7/7**,
  **0 fausse alerte**, pièges 6/6 ; minimap 48/48. Les barres de champion du générateur ont maintenant la case du niveau.
- Compilations YouTube (extraits de 10 s de joueurs différents) : hors champ. La vie ne se calibre pas quand l'interface
  change toutes les 10 s ; CoachGG analyse les parties complètes d'un même joueur.

Limites : aucune mort dans ces 5 extraits, donc le **rappel des morts n'est pas encore mesuré en vrai** ; une barre
d'ennemi presque vide (< ~20 % de vie) est trop courte pour être retenue ; 5 extraits, c'est un début, pas une mesure.
Il faut maintenant des extraits **avec des morts**, et la vingtaine de parties complètes prévue par le protocole.

## Suivi des champions sur la minimap (vision CoachGG, expérimental)

Un **modèle de vision maison** lit la minimap de la vidéo plusieurs fois par seconde : où est chaque champion, à
chaque instant, sans attendre la position minute par minute de la timeline Riot.

**Fonctionnement** (`analysis/track.py`, `analysis/vision/`) :
1. **Détection** : petit réseau de neurones (~0,2 M paramètres, `vision/models/minimap_champs.onnx`) qui repère le
   centre de chaque icône de champion et son équipe (anneau or = toi, bleu = allié, rouge = ennemi). Lu par OpenCV
   (`cv2.dnn`) : aucune dépendance en plus, ~7 ms par image sur un processeur ordinaire, **aucun token, aucun coût**.
2. **Identification** : chaque icône est comparée aux portraits officiels (Data Dragon) des 10 champions de la partie.
   Les détections sont reliées en tronçons continus, et chaque tronçon est nommé **en entier** (somme des
   ressemblances), jamais deux fois le même nom au même instant. Taille des icônes estimée automatiquement.
3. **Vie** : barre verte de l'interface lue et auto-calibrée (ligne de la barre, bord gauche, longueur à pleine vie).
4. **Danger** (`src/lib/analysis/tracking.ts`) : score estimé chaque seconde — ennemis à portée en surnombre, ennemis
   non vus depuis 8 s alors que tu es avancé, vie basse au contact. ≥ 62 % pendant 2 s, hors des 15 s avant une
   mort : moment **« Placement risqué sans mort »** (confiance basse, marqué estimé), avec zone dangereuse, ennemis
   vus, repli conseillé et trajets réels.
5. **Morts** : trajets **réels** (au lieu d'estimés) sur le schéma, et ce que le suivi a vu avant la mort ; l'IA
   (Claude) reçoit les positions seconde par seconde (distance et direction de chaque ennemi) en plus des images.
6. **Motion design** (lecteur + clips exportés, rendu identique) : traînée vive des 3 dernières secondes, ancien
   trajet estompé, passages non vus en pointillés, nom qui suit chaque champion, « ? » quand il n'est plus visible,
   anneau qui pulse autour de toi, zone de danger qui pulse.

**Entraînement** : `npm run train:minimap` (PyTorch, `analysis/requirements-train.txt`, processeur seul, ~2 h).
Images générées automatiquement (`vision/synth_minimap.py`) : minimap officielle retouchée ou texture peinte,
brouillard de guerre, tours, sbires, balises, camps, objectifs (pièges sans anneau), signaux, cadre de la caméra,
bordures, 0 à 10 icônes parfois superposées (combats), puis dégradations vidéo (basse résolution, flou, JPEG).

**Banc d'essai du suivi** : `npm run bench:corpus -- dossier 21-suivi-1080p 22-suivi-720p-compresse
23-suivi-petites-icones 24-suivi-grandes-icones-1440p 25-suivi-webcam` puis `npm run bench:track -- dossier`.
10 champions qui se déplacent, ennemis cachés par le brouillard par moments, barre de vie qui varie.

| Mesure (5 vidéos, 6 136 positions vérifiées) | Résultat |
|---|---|
| Icônes trouvées (images seules, 2 589 icônes) | **99,2 %**, 1,1 % de fausses détections, bonne équipe **99,8 %** |
| Positions retrouvées dans les vidéos | **99,3 %** |
| Champion bien nommé | **98,7 %** |
| Fausses positions | **0,4 %** |
| Erreur de position | **0,9 % de la minimap** (~130 unités de jeu) |
| Vie lue sur l'interface | **0,7 point** d'erreur moyenne |
| Vitesse | 40 s de vidéo 1080p suivies en ~5 s (processeur, 2 fils) |

**Limites (honnêtes)** :
- Entraîné et mesuré sur des minimaps **synthétiques** (vraies icônes, vraie carte, mais pas de vraie partie) : à
  confirmer sur de vraies vidéos. Les skins changent parfois le portrait : l'identification peut alors se tromper.
- La lecture de la vie suppose l'interface standard ; elle se désactive seule si aucune barre stable n'est trouvée.
- **Flash et sorts** : pas encore lus (il faut de vraies vidéos pour caler la position des icônes de sorts).
- Le danger est une **estimation** par règles pondérées, pas un fait mesuré par Riot.


## Montage de la récap : la méthode de Kenzo

La récap suit les règles du monteur **Kenzo** (son agent de montage : doctrine de mouvement, sous-titres karaoké,
bruitages du kit Earshot, MIT — `analysis/sfx/README.md`) :
- **Loi du vecteur** : un seul sens pour tout le film (vers la gauche = « la suite ») ; la partie qui sort accélère,
  la suivante entre dans le même sens à la même vitesse, coupe en plein mouvement, jamais de fondu au noir. Sens
  réservés : **zoom avant** d'un chapitre vers son extrait (on s'enfonce dans le moment), **montée** vers le bilan
  (la conclusion s'élève). `motion_cards.seam`, `render_clip.seams_for`.
- **Pause sur la décision** : petit coup de zoom de caméra (+6 %), puis immobilité avant l'explication.
- **Conseil en karaoké** (rail du bas) : le mot dit est blanc et souligné, les suivants grisés.
- **Bruitages rares et doux**, calés sur leur pic : souffle à chaque raccord, impact à la pause, clic à l'arrivée du
  conseil, carillon sur l'objectif du bilan. Pas de musique. `"sfx": false` dans la spec pour une récap muette.
- Récap de démonstration : `python analysis/bench/demo_recap.py <dossier_banc> sortie.mp4 --frames dossier`.
