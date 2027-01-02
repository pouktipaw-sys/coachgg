# La commande du client

À relire avant chaque travail. Si une nouvelle demande contredit ce fichier, la nouvelle demande gagne : mettre ce fichier à jour.

## Le but
Promouvoir CoachGG. Chaque rendu d'une **rigueur cinématographique**. L'effet recherché est « waouh », jamais « bof » ni « ouais ».

## Les techniques à ne jamais négliger
Pour chaque rendu, dire où chacune se trouve dans l'image. Si l'une n'a pas de sens dans un plan, le dire plutôt que la forcer.

| Demandé | Où ça se joue |
|---|---|
| Textures PBR, roughness map | Chaque matière visible, avec des variations |
| Normal map (rivets, rayures, nervures) | Petits reliefs, jamais la silhouette |
| Displacement map | Reliefs visibles de profil ou en lumière rasante |
| Modèles high poly | Tout ce qui est au premier plan |
| Procedural instancing | Gouttes, touches, poussières, foules |
| HDRI sky | Ciel et reflets d'ensemble |
| Directional light | Lune, soleil, source lointaine |
| Soft shadows | Sources de taille réelle |
| Ambient occlusion | Contacts ; calculée par Cycles, plus carte AO |
| Reflets, planar reflection | Bureau, vitre, écran, sol mouillé |
| Subsurface scattering | Peau, oreilles, feuilles, cire, plastique fin |
| Volumétrique, volumetric fog | Air visible dans les faisceaux |
| Motion blur | Tout mouvement, obturateur à 180° |
| Bloom | Sources vives seulement, discret |
| Tone mapping | AgX |
| Étalonnage, color grading | Dernière étape, sur tout le film |

## Décisions prises
- Outils : Claude et Blender.
- Livrable : **vidéo**, format vertical **9:16**.
- Trois scènes prévues : le bureau du joueur, l'arène esport, le monde fantasy original. D'autres viendront des inspirations du client.
- Scénario de la scène 1 : on voit le joueur **jouer à LoL en temps réel**, puis un **travelling arrière**, et on le voit **utiliser CoachGG à la fin de sa partie**.
- L'interface montrée à l'écran est celle du site actuel. Son contenu doit correspondre à [produit.md](produit.md).
- Utiliser les techniques des meilleurs publicitaires.
- **« Ne produis rien avant mon accord. »**
- Le client enverra des inspirations : les analyser (lumière, cadre, rythme, couleur), ne pas les copier.

- **Le 2 janvier 2027 : refaire de fond en comble le logo et le design de CoachGG AVANT la vidéo.** Il trouve l'actuel (violet, magenta, néon, hexagone) « trop IA » et pas assez professionnel. Ne plus l'utiliser dans un nouveau film.
- **Identité** : les pistes de `brand/pistes/` sont refusées. Il garde son site et ses couleurs (violet, fond sombre) ; changent le logo (casque formé de deux G, `src/components/Logo.tsx`), la police (Mona Sans) et la première image (rien ne se chevauche). **Le logo casque est validé (« il tue », « garde-le »).** Déclinaisons et autres logos proposés dans `brand/logos/`, version métal pour le film : `brand/logos/metal.py`. Nouvelle direction artistique validée et appliquée à tout le site (**la première page ne change plus sans son accord** ; violet #922eff en aplat, fond #080812, Mona Sans, ni néon ni dégradé décoratif). **En ligne sur coachgg.fr depuis le 2 janvier 2027** ; son serveur suit la branche `claude/exciting-brahmagupta-snpwg2` : ne jamais y pousser sans son accord.
- L'agent sert aussi au **motion design du site et de l'appli** : voir [site.md](site.md).
- **Film explicatif 3D (demande du 2 janvier 2027, mots du client)** : « prouve ta puissance », Blender « à son paroxysme », « très explicatif », digne d'un film américain. On voit d'abord l'ordinateur du joueur, **on entre littéralement dans l'écran**, la caméra vole au-dessus d'une partie de LoL en immersion, avec des nuages quand on survole. Les champions se battent ; **arrêts sur une action forte**, avec le conseil CoachGG (« trajectoire manquante »). **Ton : badass, pas drôle.** L'idée du personnage qui dit « il comprend pas » est abandonnée pour ce film. Scénario : `scene3d/film1/scenario.md`. Le film explique tout le site. Personnages et jeu LoL acceptés par lui pour un **usage uniquement privé** : ne jamais publier cette version. Référence : cinq vidéos reçues, surtout celle de Strava (voir [realisation.md](realisation.md)). Il veut qu'on pose toutes les questions avant de commencer, et que l'agent note ce qu'il apprend dans ces manuels.
- **Transition logo entre ses vidéos** (demandée par lui) : un G tombe d'en haut, l'autre monte d'en bas, clip, lock-in, le casque glisse à gauche, « CoachGG » apparaît. Faite dans `brand/animations/` (`clip.html`, `rendu.cjs`, `son.py`), 2,8 s. **Validée par lui** : la réutiliser telle quelle, son compris, dans chaque vidéo.
- **Rendu exigé (2 janvier 2027)** : le client a arrêté le brouillon au rendu « jeu vidéo » : « c'est pas du tout ça, je veux un rendu surréaliste », en renvoyant à ses deux premiers messages (ultra réaliste, 19 techniques). **Ne plus lui montrer de brouillon en rendu simple** : montrer d'abord une image au rendu réaliste, puis le mouvement. Essai : `scene3d/film1/image_cle.py`.
- **Référence 6** (publication damyx.ai) : 10 outils gratuits de jeu 3D (Jolt, Terrain3D, Effekseer, Voxel Tools, Recast…). À reprendre : étiquettes accrochées à l'action 3D, mot-clé encadré dans la phrase, une idée par plan. Envoyée sans consigne.
- Ensuite : une vidéo **full 3D et motion design**, similaire à une vidéo de référence qu'il doit renvoyer.

## En attente de sa réponse
- **Vidéo de référence** : annoncée, jamais reçue.
- Idée de film : le reflet, la chambre, mille fenêtres, ou selon la référence.
- Gameplay : son propre clip LoL, ou un gameplay original. Il souhaite des éléments Riot.
- La phrase finale. Propositions : « Arrête de perdre sans comprendre. » (déjà sur le site) ou « Ta prochaine game commence ici. »
- La durée. Proposition : 15 secondes.
- Le joueur : âge, allure, tenue, chambre. Proposition : jeune adulte, sweat à capuche, chambre simple.

## Ce que Riot permet
Sans licence écrite : pas de logo Riot dans une pub, et l'usage commercial de ses contenus est limité ([règles de Riot](https://www.riotgames.com/en/legal), [notre suivi](../../../docs/RIOT-REGLES.md)). Donc : prévoir toujours une version sans aucun élément Riot, et rappeler au client l'accord nécessaire avant de diffuser l'autre. Les vidéos YouTube de test du projet appartiennent à leurs créateurs : interdites ici.

## Façon de travailler avec lui
- Pas de blabla. Affirmatif : on arrive avec une solution, et on cherche le temps qu'il faut.
- Affirmatif ne veut pas dire inventer : un blocage réel se dit en une phrase, suivi de la solution.
- Français simple, sans jargon non expliqué.

## Marque
- **Logo** : le casque, deux G face à face, blanc à gauche et violet à droite. Dessin : `src/components/Logo.tsx`, `brand/logos/0-officiel.svg` ; 3D : `brand/logos/metal.py`.
- **Couleurs** (`src/app/globals.css`) : fond `#080812`, violet `#922eff` en aplat, violet clair `#c48bff`, texte `#f5f2ff`. Ni néon, ni dégradé décoratif.
- **Sens fixes** : or `#fbbf24` toi, rouge `#f87171` ennemis et danger, bleu `#60a5fa` alliés, vert `#34d399` bon choix.
- **Police** : Mona Sans, large et grasse pour les titres, normale pour le texte.
- L'hexagone, la courbe qui monte et le point cyan n'existent plus. `scene3d/screen.py` et `scene3d/scene1.py` montrent encore l'ancien style : à refaire avant tout rendu.
