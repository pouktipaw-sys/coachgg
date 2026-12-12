---
tags: [ia, montage]
source: docs/LIAMSI.md
code: liamsi/montage/
---
# Liamsi — l'agent vidéo

Liamsi **analyse** les parties et **monte** le résultat en vidéo. Remplace l'ancien rendu Python (`analysis/render_clip.py`, gardé en repli `MONTAGE_ENGINE=classic`).

## Principe du montage
Chaque image = une **page web** (`stage/`) en 1920 px, capturée par Chromium. Tout est fonction pure du temps → rendu déterministe, parallélisable (jusqu'à 4 onglets). ~3 s de calcul par seconde de vidéo.

| Fichier | Rôle |
|---|---|
| `plan.cjs` | Plan de montage pur et testé (ralenti, pauses, karaoké, son) |
| `geometry.cjs` | Géométrie identique au [[Lecteur de coaching]] |
| `stage/` | Direction artistique et animations |
| `render.mjs` | Orchestration FFmpeg + Chromium |

## La récap
1. **Intro** — titre mot à mot, tuiles de stats
2. **Chapitre** par moment
3. **Extrait** — contexte → ralenti → **pause sur la décision** (zoom choc, minimap qui s'envole, conseil en karaoké) → conséquence
4. **Bilan** — 3 priorités, objectif de la prochaine partie

Formats 16:9 ou **9:16** (`RECAP_FORMAT=vertical`).

## Compétences de montage (paquet Kenzo)
Rampe de vitesse · zoom choc vers le joueur · verrouillage de la cible · immobilité avant le point culminant · loi du vecteur · accroche en 2 s · pas de flottement · cascades ≤ 0,5 s · son sur chaque temps fort.

## Lancer
```bash
npx playwright-core install chromium
node liamsi/montage/render.mjs spec.json
node liamsi/montage/render.mjs spec.json --stills 1.5,8,20 ./images
```

## Ensuite
Détecter (morts exactes via app PC + timeline) · **enquêter** (agent Claude avec outils) · formats courts automatiques (reel d'une mort).

Lié : [[Analyse vidéo assistée]], [[Science du jeu]].
