# Réalisation : cadre, lumière, montage, couleur

Sauf source indiquée, ce sont des règles de métier : des points de départ à tester, pas des lois.

## Le regard du réalisateur
Avant chaque plan, répondre à quatre questions :
1. Que doit **ressentir** le spectateur ici ?
2. Quelle **information** reçoit-il, et laquelle lui cache-t-on ?
3. **Qui regarde** ? La caméra est-elle témoin, complice, menace ?
4. Qu'est-ce qui **change** entre le début et la fin du plan ? Si rien ne change, couper le plan.

Montrer plutôt que dire : un casque posé, une épaule qui tombe, un écran gris disent « j'ai perdu » mieux qu'un texte. Placer d'abord l'acteur et l'action, la caméra ensuite. Préparer avec une animatique, mais rester prêt à changer si une meilleure solution apparaît : trop de fidélité à la prévisualisation rigidifie.

## Focale et distance
C'est la **distance** au sujet qui crée la perspective ; la focale choisit le cadre ([démonstration](https://artwaste.land/strata/the-compression-that-isnt-the-lens/)).

| Focale (plein format) | Effet |
|---|---|
| 18–28 mm près du sujet | Immersion, vitesse, malaise ; déforme les visages |
| 35 mm | Témoin dans la pièce |
| 50 mm | Naturel, neutre |
| 85–100 mm | Intime, isole, arrière-plan doux |
| 135 mm et plus | Observation, solitude, foule écrasée |
| Macro 100 mm | Matière, détail, désir |

En vertical avec `sensor_fit = VERTICAL`, le champ horizontal est étroit : à 38 mm sur 36 mm de haut, environ 30° de large. Vérifier toujours ce qui tient en largeur.

## Cadre vertical 9:16
- La largeur manque : **la profondeur devient la composition**. Trois plans superposés : avant-plan flou, sujet, fond.
- Sujet dans le tiers haut ou au centre ; rien d'important en bas ni à droite (voir `motion-son.md`).
- Empiler dans la hauteur : ciel, écran, mains. Les 660 px du bas sont cachés par TikTok : on y met du décor ou une matière sombre, et l'action importante (mains comprises) se joue au-dessus.
- Lignes qui mènent au sujet : bord de bureau, faisceau, câble, regard.
- Un seul point d'attention : le plus contrasté, le plus net ou le seul qui bouge.
- Silhouette lisible : en noir plein, on reconnaît la pose et l'action.
- Tester en vignette de 100 px de large.

## Mouvement de caméra
Un mouvement doit être **motivé** : il suit, il révèle, ou il exprime. Sinon, plan fixe.

| Mouvement | Dit |
|---|---|
| Travelling avant | Attention, tension, pensée |
| Travelling arrière | Contexte, solitude, révélation ; vide s'il ne révèle rien |
| Latéral | Accompagner, comparer |
| Montée | Prendre du recul, libération |
| Épaule légère | Présence, urgence |
| Fixe | Force, malaise, respiration |

- Un travelling n'est pas un zoom : la caméra se déplace, les plans glissent entre eux.
- Une vraie caméra a une masse : démarrage et arrêt progressifs, jamais d'à-coup, micro-variations à basse fréquence. Pas de tremblement aléatoire rapide.
- Passer **près** d'un objet en avant-plan donne la vitesse et cache un raccord.
- La mise au point est un geste d'acteur : elle arrive avec un léger retard, sur ce qui compte.
- Travelling arrière de révélation : commencer trop près pour comprendre, révéler **un élément à la fois** (écran, mains, épaule, pièce, ville), finir sur l'image qui change le sens.

## Lumière
Décider dans l'ordre : direction, dureté, contraste, couleur, puis intensité.

- **Motivée** : chaque lumière a une origine crédible. La lampe visible justifie ; une source douce cachée près d'elle fait le travail. Baisser la lampe visible jusqu'à ce qu'elle ne soit plus brûlée.
- **Rapports** ([base](https://wanderingdp.com/cinematography/cinematography-school-lighting-ratios-101/)) : 2:1 doux, 4:1 dramatique, 8:1 nuit, thriller. Un diaphragme double la lumière. Fond souvent 1 à 2 diaphragmes sous le sujet, jusqu'à 4 la nuit.
- **Enlever** de la lumière avant d'en ajouter. Un panneau noir hors champ creuse un visage.
- **Contre-jour** fin sur cheveux et épaules pour détacher du fond sombre.
- **Côté ombre vers la caméra** : plus de relief, plus de mystère.
- **Nuit** : sombre ne veut pas dire illisible. Garder une zone claire derrière ou sur le sujet, et du détail dans les ombres importantes.
- Une dominante, un contraste, un accent. Pour CoachGG : nuit bleutée, lampe chaude, accent violet ou cyan réservé à la marque.
- La lumière **raconte** : elle change quand l'histoire change (écran gris de la mort, puis lueur violette du déclic).

### Réussir un reflet dans un écran éteint
L'écran doit être noir et un peu brillant (rugosité 0,05 à 0,15), et ce qui s'y reflète doit être **éclairé** : une source douce vers le visage, le reste sombre. L'angle de la caméra décide de tout : placer un miroir parfait pour cadrer, puis remettre la vraie matière. La mise au point se fait sur la distance du reflet (écran + sujet), pas sur l'écran. Si le reflet doit agir autrement que le joueur, rendre deux passes et les assembler.

## Montage
Règle de six de Walter Murch ([pondérations](https://cloud.wikis.utexas.edu/wiki/spaces/rtf318/pages/80022510/Murch+s+Rule+of+Six)) : émotion 51 %, histoire 23 %, rythme 10 %, trajet de l'œil 7 %, axe 5 %, espace 4 %. S'il faut sacrifier, sacrifier par le bas.

- Entrer tard, sortir tôt.
- Couper sur le mouvement ou sur le regard.
- L'œil doit trouver le nouveau sujet là où il regardait déjà, surtout en montage rapide.
- Varier les durées : trois plans égaux endorment. Une accélération a besoin d'un arrêt.
- Le son du plan suivant peut arriver avant l'image, et inversement.
- Plan-séquence : le rythme vient alors du mouvement, de la mise au point, de la lumière et du son. Prévoir un événement toutes les 1 à 2 secondes.

## Couleur et étalonnage
Dans l'ordre : exposition, blancs, contraste, séparation des couleurs, protection de la peau, raccord entre plans, puis grain et halo en dernier.

- Travailler sur des fichiers larges (EXR, ou PNG 16 bits au minimum).
- Arrondir les hautes lumières ; garder une trace de détail dans les noirs utiles.
- Chaud contre froid : la peau est orangée, un fond bleu-vert la détache. Léger, sinon cliché.
- Saturation retenue partout, sauf l'accent de marque.
- Grain fin, **différent à chaque image**. Halo et aberration à peine visibles : si on les remarque, diviser par deux.
- Un étalonnage ne sauve pas une mauvaise lumière : revenir à la scène.

## Ce que le client aime : ses 5 références (reçues le 2 janvier 2027)
Étudiées en images ; le film Strava est muet dans son enregistrement. S'inspirer du langage, ne rien recopier.

**Film Strava en motion design (référence principale, environ 17 s)**
- On entre dans l'écran d'un montage : l'interface explose en morceaux, puis le film commence.
- **Un seul fil relie tout** : battement de cœur → logo → courbe du téléphone → lignes de relief → montagne → sommet → logo. Aucune coupe ne semble gratuite, chaque forme devient la suivante.
- La caméra poursuit un **point lumineux** au ras du sol ; le décor file en flou, le point reste net.
- Les informations sont **plantées dans le décor** comme des panneaux qu'on dépasse.
- Trois messages seulement, 2 à 3 mots, blancs, larges, environ 2 s chacun. Une famille de couleurs, ciel sombre, horizon lumineux.
- Il alterne vitesse et pauses : l'image se calme quand il faut lire.

**Neige et dragon (speed ramp)** : vertical plein cadre, le sujet se transforme en plein mouvement, caméra collée à l'action, ralenti juste avant l'impact, fumée et débris qui traversent l'objectif.
**Bowling inondé** : le réalisme vient des défauts : caméra portée, néons, eau qui reflète, image de caméscope.
**Porsche** : peu de lumière, reflets longs sur la carrosserie, brume chaude, très gros plans.
**Super Shy** : chaque mot est un objet avec sa matière ; changement de décor sur le rythme.

À retenir pour CoachGG : le fil d'or du joueur joue le rôle du point lumineux de Strava.
