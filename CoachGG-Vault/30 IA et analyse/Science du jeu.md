---
tags: [ia, coaching]
code: src/lib/coaching/
---
# Science du jeu

> [!quote] Objectif
> Plus aucun conseil « évident ». Un conseil doit être propre à **cette** mort.

| Brique | Rôle |
|---|---|
| **Bible** (`bible.ts`) | 23 fiches : états de vague, suivi du jungler, fenêtres de sorts/Flash, paliers, aggro des sbires, objectifs, vision, combats, ganks, Téléportation… Chaque fiche : principe, signes, correction, nuance haut niveau, exemple ✗ évident / ✓ précis |
| **Fiches prioritaires** | `selectFiches` choisit 3-4 fiches par mort selon les faits mesurés, le rôle, la phase |
| **Champions** (`gameKnowledge.ts`) | Data Dragon : sorts, recharges, portées, conseils « jouer contre » |
| **Faits vérifiés** (`facts.ts`) | Timers patch 26.x sourcés (wiki, vérifiés le 2026-12-06) : camps 0:55, carapateurs 2:55, dragon 5:00, larves 8:00, Héraut 15:00, Nashor 20:00 |
| **Repères par rang** | `MetaBenchmark` : moyennes réelles au rang visé et en Challenger |
| **Adaptation au rang** | Fer–Argent : idée simple · Or–Émeraude : vagues, timings · Diamant+ : le détail |
| **Détecteur** (`specificity.ts`) | Exige ≥ 2 accroches précises ; sinon renvoi **une fois** à l'IA pour réécriture |

Sources : principes rédigés par CoachGG + données publiques Riot. Aucun guide payant repris.

> [!tip] Pour améliorer
> Faire relire la bible par un coach ou un joueur haut classé. → [[Idées]]

Utilisé par : [[Analyse vidéo assistée]], [[Coach conversationnel]], [[Liamsi]].
