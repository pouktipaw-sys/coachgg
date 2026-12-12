---
tags: [produit, vidéo]
code: src/components/video/
---
# Lecteur de coaching

Le cœur de l'expérience : la vidéo de la partie avec les **corrections animées** par-dessus.

## Ce qu'il fait
- Ralenti autour du moment, **pause automatique à la décision**.
- Trajectoire réelle (rouge) vs **alternative** (vert, pointillés) animées.
- Zones dangereuses, alliés/ennemis, clic conseillé, minimap, plein écran, raccourcis clavier.
- Visionnage **synchronisé** de plusieurs vidéos du même match sur une horloge commune.

## Comment
- Overlay **SVG** positionné sur le rectangle réel de l'image (`contentRect`, gère les bandes noires).
- Toute animation = **fonction pure du temps vidéo** → juste après seek/pause, sans dérive.
- Boucle `requestAnimationFrame` ; un seek ne déclenche jamais la pause.
- `ResizeObserver` + plein écran sur le conteneur.

Format des données : [[Annotations et moments]]. Rendu exporté en MP4 : [[Liamsi]].

Composants : `AnnotationEditor`, `MomentForm`, `SyncViewer`, `GameRecapPanel`, `DeathReplay`.
