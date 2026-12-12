---
tags: [ia, analyse, expérimental]
source: docs/ANALYSIS.md
version: auto-0.3.0
---
# Analyse vidéo assistée — `auto-0.3.0` 🧪

Installation : `npm run setup:analysis` (Python/OpenCV dans `.venv-analysis`).

## Pipeline (tâche `ANALYZE_RECORDING`)
1. Validation de la vidéo
2. Association au match · synchronisation (`gameStartOffsetMs`, liaison automatique avec la timeline Riot)
3. Extraction à 2 i/s (`analysis/analyze.py`) : signaux, séquences
4. Propositions par règles (`src/lib/analysis/rules.ts`, pur, testé)
5. Brouillons `AUTOMATIC` + annotations → **revue humaine obligatoire**

## Signaux
- **Écran grisé** = mort probable (perte de saturation mesurée localement, robuste aux teintes et webcams)
- **Marqueurs rouges minimap** avant la mort → catégorie Vision, confiance faible
- **Combat** = mouvement propre de l'image (caméra retirée) + barres de vie au contact
- **Suivi des champions sur la minimap** (modèle de vision maison, gratuit)

## Erreurs sans mort (timeline Riot, `src/lib/riot/macroFacts.ts`)
Retour raté (≥ 1 500 or gardés ≥ 2 min) · retour au mauvais moment (avant un objectif) · sbires perdus · bilan de voie à 10/15 min.

## IA (avec `ANTHROPIC_API_KEY`)
Claude enquête sur chaque mort : demande lui-même des images (jusqu'à 60 s avant, zooms minimap, sorts), 3 tours max (`ANALYSIS_AI_LOOKS`). Produit observations, alternative, conseil, schéma. Marqué **« IA, à vérifier »**. Règles de contenu : [[Science du jeu]].

## Mesure
Banc d'essai (`npm run benchmark:analysis`, `bench:run`) : **24/24 morts trouvées, 0 fausse alerte** sur 20 vidéos.

> [!todo] Reste à faire
> Jeu de ≥ 20 **vraies** parties étiquetées, détection auto de la zone minimap. → [[Feuille de route]]

Sorties : moments → [[Annotations et moments]] · récap vidéo → [[Liamsi]].
