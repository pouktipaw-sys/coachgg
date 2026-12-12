---
tags: [ia, coach]
source: docs/COACH.md
code: src/server/coach/
---
# Coach conversationnel

## Deux modes
| Mode | Quand | Fonctionnement |
|---|---|---|
| **Sans IA** | Par défaut / repli | Questions reconnues (pourquoi cette note, erreurs de placement, que travailler…). Déterministe, sourcé. |
| **IA (Claude)** | `ANTHROPIC_API_KEY` | Sortie JSON validée : `answer`, `citations`, `missingInformation`, `followUps`. Citations vérifiées, repli automatique. Budget mensuel par joueur (`COACH_MONTHLY_BUDGET_USD`). |

Contexte (`context.ts`) : matchs, clips à l'horodatage, objectifs, groupes, carnet de matchups.

## Progression (`/app/progress`)
Forces, difficultés, tendances par rôle/champion, objectifs accomplis, **bilan hebdomadaire** notifié.
« Porteur ou porté », profil en toile avant/maintenant, page **Rang suivant** (priorités par écart aux repères estimés du rang).

> [!todo]
> Valider le mode IA avec une vraie clé : qualité, coût réel, taux de cache. Construire un jeu d'évaluation Q/R.

Lié : [[Science du jeu]], [[Note CoachGG et MVP]].
