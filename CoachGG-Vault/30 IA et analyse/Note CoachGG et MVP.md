---
tags: [scoring]
source: docs/SCORING.md
code: src/lib/scoring/
version: perf-1.0.0
---
# Note CoachGG et MVP

## Note `perf-1.0.0` 🧪
Moyenne pondérée **selon le rôle** de 6 dimensions, chacune ramenée sur 0–10 entre un plancher et un repère « excellent » :

| Dimension | Mesure |
|---|---|
| Ressources | CS / min |
| Participation | (kills + assists) / kills équipe |
| Dégâts | dégâts champions / total équipe |
| Gestion du risque | morts / 10 min |
| Vision | score de vision / min |
| Objectifs | dégâts objectifs / total équipe |

- Le résultat de la partie **n'entre pas** dans la note.
- Données manquantes : dimension exclue, poids renormalisés ; < 60 % mesurable → pas de note.
- Fiabilité : élevée / moyenne / faible / insuffisante.
- Configuration figée dans `ScoreVersion` : toute modif = nouvelle version.

> [!warning] Repères v1 = heuristiques internes, pas un échantillon. → recalibrage dans [[Feuille de route]]

## MVP entre amis
- Parmi les **membres du groupe présents** (≥ 2), jamais parmi les 10.
- Égalité si écart < 0,3 ; < 1 point = « à interpréter avec prudence ».
- Distinctions secondaires si avance ≥ 1 point ; **aucune distinction négative**.
- Un membre sans vidéo n'est pas pénalisé.

## Recommandations statistiques
3 max, issues des dimensions < 6/10, renvoient toujours à la vidéo.

Lié : [[Social - amis, groupes, MVP]].
