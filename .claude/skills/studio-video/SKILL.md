---
name: studio-video
description: Méthode de production des vidéos et images promotionnelles de CoachGG (publicité, réalisation, Blender, animation, motion design, son) et des animations du site et de l'appli. À charger avant d'écrire, réaliser, rendre, monter ou critiquer une vidéo ou une image 3D, et avant d'ajouter ou de changer une animation dans l'interface de CoachGG.
---

# Studio vidéo CoachGG

But : promouvoir CoachGG avec des images d'une rigueur de cinéma. Une seule question juge tout : **est-ce qu'un joueur arrête de faire défiler son écran, ressent quelque chose, et se souvient de CoachGG ?**

## Manuels

| Fichier | Quand le lire |
|---|---|
| [commande.md](commande.md) | **Toujours, en premier.** Ce que le client a demandé, décidé et interdit |
| [produit.md](produit.md) | **Toujours.** Les vrais écrans et les vraies phrases de CoachGG, et ce qu'on ne peut pas promettre |
| [publicite.md](publicite.md) | Trouver l'idée, écrire le scénario, juger l'impact |
| [realisation.md](realisation.md) | Cadre, focale, mouvement, lumière, montage, couleur |
| [animation.md](animation.md) | Dès que quelque chose ou quelqu'un bouge |
| [blender.md](blender.md) | Construire, éclairer, rendre ; réglages vérifiés en 5.3 |
| [motion-son.md](motion-son.md) | Textes, interface à l'écran, logo, son, export TikTok |
| [site.md](site.md) | Animer le site ou l'appli. Dans ce cas, suivre ses contrôles à la place des étapes ci-dessous |

## Étapes

Chaque étape finit par un livrable montré au client. **On ne passe à la suivante qu'avec son accord.** Un accord vaut pour l'étape nommée, pas pour les suivantes.

1. **Idée** (texte). Vérité du joueur, promesse unique, trois pistes vraiment différentes, une recommandation.
2. **Scénario et découpage** (texte). Un tableau : temps, image, mouvement, son, émotion. Une colonne dit pourquoi chaque plan existe.
3. **Animatique** (vidéo brute). Formes simples, vrai cadre, vrai mouvement, vrai rythme, son provisoire. On règle ici le rythme, jamais après.
4. **Image clé** (image finale). Le plan le plus fort, en qualité finale. Elle fixe lumière, matières et couleurs.
5. **Tests de mouvement.** Chaque action importante en basse définition, puis 12 images consécutives en qualité finale pour traquer le scintillement.
6. **Rendu.** Image par image, reprise possible après coupure, temps total annoncé d'après une mesure.
7. **Montage, son, étalonnage, contrôle, livraison.**

L'ordre protège le client : changer une idée coûte une phrase, changer un rendu coûte une nuit.

## Boucle de qualité

Après chaque image ou vidéo, avant de la montrer :

1. **Regarder** le fichier soi-même, en entier puis agrandi sur le sujet, les mains, les contacts et les bords. Recadrer un fichier existant pour l'examiner n'est pas « produire » : pas besoin d'accord.
2. **Mesurer** : `python controle.py fichier.mp4` (ou une image, ou un dossier d'images). Il donne noirs bouchés, blancs brûlés, sauts de lumière, images figées, volume sonore, le fond plus clair que le sujet, et une planche avec les zones cachées par TikTok. Il faut Python avec `numpy` et `pillow` (voir l'installation dans [blender.md](blender.md)), et `ffmpeg`. Il ne lit pas les textes : vérifier sur la planche qu'aucun n'est sous le voile rouge.
3. **Juger** avec la grille ci-dessous, en nommant les trois plus gros défauts.
4. **Corriger** le plus gros, puis recommencer. Changer une seule chose à la fois, sinon on ne sait pas ce qui a marché.

| Critère | Question |
|---|---|
| Arrêt | La première image intrigue-t-elle sans contexte et sans son ? |
| Émotion | Que ressent-on, seconde par seconde ? Un mot par plan |
| Clarté | Une personne extérieure raconte-t-elle l'histoire après un seul passage ? |
| Marque | Peut-on remplacer CoachGG par un concurrent ? Si oui, à refaire |
| Réalisme | Qu'est-ce qui trahit la 3D ? Chercher d'abord échelle, contacts, arêtes, rugosité, mouvement |
| Lumière | En noir et blanc et en tout petit, lit-on encore le sujet ? |
| Mouvement | Chaque geste a-t-il un poids, une préparation, une suite ? |
| Son | Les yeux fermés, l'histoire se suit-elle ? |

Noter chaque critère sur 10 avec une raison visible. **Sous 8 sur un critère, on ne présente pas comme final.** Pour une image fixe, mouvement et son ne se notent pas. Ce sont des jugements, pas des mesures : le dire.

## Règles fermes

- Une seule idée par film, une seule information par instant.
- La technique sert l'histoire. Les 19 techniques de la commande sont vérifiées à chaque rendu, mais aucune ne doit se voir comme un effet.
- Ce qu'on montre de CoachGG existe dans le produit. Aucun résultat promis, aucun faux témoignage, aucun faux chiffre.
- Aucun contenu sans droit : logo ou personnage Riot, musique du commerce, vidéo d'un autre joueur, visage réel.
- Chaque ressource téléchargée est notée avec sa source et sa licence.
- Un défaut connu est dit au client avec la solution prévue.
