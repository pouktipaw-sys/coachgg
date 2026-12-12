---
tags: [produit, données]
source: docs/ANNOTATIONS.md
---
# Annotations et moments

## Annotation (`VideoAnnotation`, schemaVersion 1)
- **Types** : `path` · `arrow` · `zone` · `marker` · `highlight` · `click` · `text`
- **Espace** : `FRAME` (coordonnées normalisées dans l'image) ou `MINIMAP`
- **Styles** : `actual` (rouge ✕) · `alternative` (vert ✓) · `danger` · `ally` · `enemy` · `neutral`
- **Provenance** : `MANUAL` ou `AUTOMATIC` ([[Analyse vidéo assistée]])
- Durée d'affichage ≤ 60 s.

## Moment de coaching (`Recommendation`) — 6 blocs
1. **Observations** — uniquement ce qui est visible ou établi
2. **Interprétation** — avec l'info dispo *au moment de décider*
3. **Alternatives** — `{label, conditions, limits}`
4. **Confiance** — `HIGH` · `MEDIUM` · `LOW` · `INCONCLUSIVE`
5. **Conseil** — court, réutilisable
6. **Références** — horodatages, temps de jeu, version d'analyse

Fenêtre : `contextStartMs ≤ slowdownStartMs ≤ decisionMs < endMs` (≥ 2 s de contexte).

> [!info] Leçon en 4 temps
> `autoEvidence.story` (story-1.0.0) : contexte → ralenti → décision → conséquence. Utilisée par la récap [[Liamsi]].

Code pur partagé client/serveur : `src/lib/annotations/`. Voir aussi [[Lecteur de coaching]], [[Modèle de données]].
