# Blender et réalisme

Les réglages notés « vérifié » ont été lus dans Blender 5.3.1 (module `bpy`, Linux, sans carte graphique) le 2 janvier 2027. Avec une autre version, relire les propriétés (`bl_rna.properties`) avant de s'y fier. Le site du manuel refuse la lecture automatique.

## Installation ici
```bash
python3.13 -m venv .venv && .venv/bin/pip install bpy==5.3.1 pillow numpy
```
Pièges rencontrés et réglés :
- `render.compositor_device` vaut `GPU` par défaut (vérifié) : sans carte graphique, Blender **plante sans message**. Mettre `"CPU"`.
- Le moteur `CYCLES` n'apparaît pas dans la liste des moteurs, mais `engine = "CYCLES"` fonctionne.
- Le compositing passe par `scene.compositing_node_group` : un groupe `CompositorNodeTree` avec une sortie `NodeGroupOutput`.
- Les options du nœud Glare sont des **entrées** : `inputs["Type"].default_value = "Bloom"`.
- Une ressource peut manquer dans un format : vérifier que les fichiers existent avant de lancer.
- Une lampe placée dans le verre d'une ampoule modélisée est bouchée par lui : la sortir, ou rendre le verre invisible aux ombres.

## Pourquoi une image fait « 3D »
Chercher dans cet ordre ; les échantillons ne corrigent aucun de ces défauts.

1. **Échelle.** Tout en mètres réels. Une touche fait 19,05 mm de pas, un bureau 73 à 75 cm de haut, un écran 27 pouces 60 cm de large. La profondeur de champ et la diffusion de la peau en dépendent.
2. **Contacts.** Rien ne flotte ni ne traverse. Le tissu s'écrase, la main appuie.
3. **Arêtes.** Aucune arête réelle n'est parfaite : biseau de 0,3 à 2 mm, 3 segments ou plus, normales durcies. C'est lui qui accroche le reflet.
4. **Rugosité.** Jamais une valeur unique : base, grandes variations, petites ruptures. Traces de doigts là où l'on touche, poussière sur le dessus, usure sur les bords.
5. **Lumière.** Sources de taille réelle, origine crédible, obscurité assumée.
6. **Désordre.** Objets légèrement tournés, câbles, trace de tasse. Rien d'aligné, rien de répété à l'identique.
7. **Optique.** Profondeur de champ juste, flou de mouvement, grain, léger vignettage.

## Matières (Principled BSDF)
- **Couleurs de base** : non-métaux entre 30–50 et 240 en sRGB ; métaux bruts entre 180 et 255 ([guide PBR d'Adobe](https://www.adobe.com/learn/substance-3d-designer/web/the-pbr-guide-part-2)). Ni noir pur, ni blanc pur. Un noir trop noir est la cause fréquente d'une image bouchée.
- `Metallic` vaut 0 ou 1, sauf transition (poussière, rouille).
- Cartes de rugosité, relief et métal en **Non-Color** ; couleur en sRGB.
- `IOR` : 1,5 plastique et verre, 1,33 eau, 1,4 peau.
- `Coat` : vernis, céramique, cuir ciré. `Sheen` : tissu, duvet, poussière.
- **Peau** : `Subsurface Weight` proche de 1, rayon rouge > vert > bleu, échelle de quelques millimètres (défaut 0,005 m, vérifié) ; pores en relief ; zones plus brillantes (front, nez) ; oreilles translucides à contre-jour.
- **Cheveux** : vraies courbes avec `Principled Hair` (mélanine 0,8, rugosité 0,3 par défaut, vérifié), mèches, épis, petits cheveux rebelles. Jamais un casque lisse.
- **Tissu** : fibre visible de près, plis qui ont une cause (coude, épaule, assise).
- **Écran** : image émissive, plus une vitre qui reflète la pièce ; une légère lueur sur le visage et le clavier.

### Relief : choisir le bon
| Besoin | Outil |
|---|---|
| Grain, micro-rayures | Bump |
| Rivets, coutures, nervures | Normal map |
| Relief visible de profil, briques | Displacement : `material.displacement_method = "BOTH"` (défaut `BUMP`, vérifié) et maillage assez fin |
| Silhouette | Géométrie |

La normal map ne projette pas d'ombre. En lumière rasante et de près, passer au displacement.

## Instanciation
Geometry Nodes : distribuer des points, instancer une **collection** de 5 à 10 variantes, tirer au hasard taille et rotation avec une loi inégale (beaucoup de petits, peu de gros). Un tirage uniforme se voit. Les objets liés au même maillage ne coûtent presque rien en mémoire.

## Lumière et air
- HDRI pour l'ambiance et les reflets, sources placées pour raconter. Un HDRI seul donne une image plate. Chercher la bonne rotation.
- Soleil ou lune : régler `angle` ; réel 0,5°, 2 à 5° pour adoucir.
- Brume : `Principled Volume`, densité faible (0,02 à 0,1 à l'échelle d'une pièce), anisotropie 0,3 à 0,6. Limiter le volume à la pièce. Trop de brume délave le contraste.
- Fermer la pièce derrière la caméra, sinon le ciel éclaire tout.
- Occlusion ambiante : Cycles la calcule par nature ; la carte AO ne sert qu'aux détails absents du maillage. Ne pas l'ajouter deux fois.
- Reflets plans : bureau verni, vitre et sol mouillé se calculent seuls ; les **composer**, c'est choisir ce qui s'y reflète.

## Rendu Cycles
Valeurs par défaut vérifiées : 4096 échantillons, seuil 0,01, débruitage OpenImageDenoise avec albédo et normales, préfiltre précis, `sample_clamp_indirect` 10, 12 rebonds, light tree actif, graine animée **désactivée**, `volume_bounces` 0.

| Étape | Échantillons | Seuil | Taille |
|---|---|---|---|
| Cadre et lumière | 16–32 | 0,1 | 25–40 % |
| Validation | 64–128 | 0,03 | 50–70 % |
| Image finale | 256–1024 | 0,01 | 100 % |
| Vidéo finale | à mesurer sur 12 images consécutives | 0,01–0,02 | 100 % |

- **Scintillement** : le débruiteur traite chaque image seule et ne garantit pas la stabilité dans le temps ([dossier](https://fxrender.com/blog/blender-denoise-animation-flicker/)). Remèdes, dans l'ordre : plus d'échantillons, supprimer la cause du bruit (petites sources vives, caustiques), graine animée **testée avec et sans**. `bpy.ops.cycles.denoise_animation` existe (vérifié), mais l'aide temporelle est décrite comme réservée à OptiX, donc aux cartes NVIDIA.
- **Points blancs** : baisser `sample_clamp_indirect` (10 vers 3), couper les caustiques si elles ne servent pas, agrandir les très petites sources.
- `use_persistent_data = True` pour une animation : évite de recharger la scène.
- Rendre en **images séparées** numérotées, sauter celles qui existent : une coupure ne fait rien perdre.
- Annoncer un temps seulement après l'avoir mesuré sur trois images réparties. Repère mesuré ici, 4 cœurs, scène du bureau : 720×1280 avec 32 échantillons, environ 1 min 25 s, chargement compris.
- Si le calcul est trop long : réduire ce qui ne se voit pas, puis proposer au client une machine avec carte graphique. Jamais baisser la qualité en silence.

## Image finale
- `AgX`, look `Medium High Contrast` ou `High Contrast`. Régler l'exposition, pas la puissance de chaque lampe.
- Bloom discret : seuil au-dessus de 1, force 0,1 à 0,4. Il doit partir des sources vives, pas d'un texte blanc.
- Dispersion de l'objectif : 0,01 au maximum.
- Le nœud de grain dédié n'existe pas sous le nom testé en 5.3 : ajouter le grain au montage, variable dans le temps.

## Personnages
MPFB (MakeHuman pour Blender, [extension officielle](https://extensions.blender.org/add-ons/mpfb/)) : code sous GPL, [ressources de base en CC0](https://static.makehumancommunity.org/about/license.html). Packs peau, cheveux, chemises, poses marqués CC0 sur leur page ; vérifier chaque pack. Les cheveux et vêtements fournis sont souvent trop simples pour un gros plan : refaire les cheveux en courbes et simuler le tissu.

## Ressources
[Poly Haven](https://polyhaven.com/license) : modèles, textures, HDRI en CC0, téléchargés par `scene3d/assets.py`. S'identifier avec un nom de client neutre, sans donnée personnelle.

## Scène existante
`scene3d/scene1.py` : bureau, pluie, écran animé. `scene3d/screen.py` : interface CoachGG. Défauts connus : lampe chaude trop faible, premier plan trop sombre, gouttes trop régulières, caméra à refaire pour le nouveau scénario, joueur absent.

## Partir de modèles de jeu (appris sur le film 1)
- La texture d'un modèle de jeu contient déjà ombres et reflets peints. En tirer des masques (teinte, saturation, valeur) pour séparer peau, tissu, laque et cheveux, puis une matière par zone.
- Même avec de bonnes matières, **la forme trahit le jeu** en gros plan : bandages en lamelles, crâne lisse, arêtes larges. Il faut resculpter ou remplacer ces pièces.
- Trouver le regard par la position du masque par rapport aux cheveux, jamais par l'angle du personnage : la pose tourne la tête.
- Brume : densité de 0,0015 à 0,014 en extérieur ; dix fois plus délave tout.
- Mesuré : 720×1280, 64 échantillons, 364 s par image ici. 1200 images font environ cinq jours.
- Aperçu rapide sans carte graphique : Workbench fonctionne avec `libegl1 libegl-mesa0 mesa-vulkan-drivers`. Un seul calcul à la fois : trois dépassent la mémoire.
- Actions perdues à l'enregistrement : leur donner un faux utilisateur.
