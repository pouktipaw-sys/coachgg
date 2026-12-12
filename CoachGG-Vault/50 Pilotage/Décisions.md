---
tags: [pilotage, adr]
---
# Décisions

> [!tip] Format
> Une ligne par décision structurante. Pour une grosse décision, créer une note avec le modèle [[Modèle - Décision]].

| Date | Décision | Pourquoi | Lié |
|---|---|---|---|
| 2026-11-08 | PostgreSQL seul (file de tâches incluse), pas de Redis/GPU | Infra minimale tant qu'aucun besoin démontré | [[File de tâches]] |
| 2026-11-08 | Annotations = fonctions pures du temps vidéo | Justes après seek/pause, rendu déterministe | [[Lecteur de coaching]] |
| 2026-11 | Note versionnée et figée (`ScoreVersion`) | Notes comparables, reproductibles | [[Note CoachGG et MVP]] |
| 2026-11 | Propositions automatiques en brouillon, revue humaine | Éviter les faux diagnostics | [[Analyse vidéo assistée]] |
| 2026-11 | MVP seulement entre amis présents, aucune distinction négative | Bienveillance, comparabilité | [[Social - amis, groupes, MVP]] |
| 2026-12 | Montage Liamsi (pages web + Chromium) remplace le rendu Python | Motion design de qualité, parallélisable | [[Liamsi]] |
| 2026-12 | Refus des conseils évidents (détecteur de spécificité) | Valeur réelle du coaching | [[Science du jeu]] |
| 2026-12 | VPS OVH comme hébergement par défaut | Simple, européen, hébergeur légal | [[Déploiement]] |
