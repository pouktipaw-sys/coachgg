---
tags: [produit, desktop, expérimental]
source: docs/DESKTOP.md
code: desktop/
---
# Application PC (agent de capture) — `0.1.0` 🧪

`npm run agent -- start`

## Ce qu'elle fait
- Appairage par code avec le site, jeton d'appareil révocable.
- Détection de partie (LCU / Live Client), enregistrement de la fenêtre (FFmpeg `gdigrab`), MP4 fragmenté lisible après plantage.
- Découpage après match, file d'envoi **reprenable** → [[Pipeline vidéo]].
- Sélection des champions : runes, objets, **carnet de matchups** affiché automatiquement.
- Overlay en jeu, interface locale.

## État
| Élément | État |
|---|---|
| Appairage, détection, découpage, envoi | ✅ testé (simulé) |
| Capture réelle Windows | ⚠️ écrite, **non testée** |
| Installeur signé, démarrage auto, zone de notif | ⏳ à faire |

> [!warning] Conformité
> Les minuteurs ennemis, l'écart d'or et les taux Arena de l'overlay ont été retirés (commit `61036e7`) puis remis (`d0ea4e4`). Point à trancher : [[Questions ouvertes]], [[Juridique et conformité]].

Fichiers clés : `desktop/src/agent.ts`, `recorder.ts`, `lcu.ts`, `liveclient.ts`, `champselect.ts`, `overlay.ts`.
