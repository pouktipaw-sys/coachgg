---
tags: [produit, social]
---
# Social — amis, groupes, MVP

## Amis (« Ta squad »)
- Demande par Riot ID (réponse identique avec ou sans compte → pas de fuite d'existence).
- Carte d'ami : rang, forme sur 5 parties, séries, **badges** calculés sur les vraies parties : En feu, Élu MVP, Œil de lynx, Fermier d'élite, Intouchable, Régulier, Assidu (`src/lib/badges.ts`).
- Classement de la semaine avec podium. Accepter = partager le résumé, **jamais les vidéos**.

## Coéquipiers et vote
- Coéquipiers suivis par Riot ID (compte CoachGG facultatif).
- Après chaque partie : note /10, élection du MVP, catégories (Carry, Teamfight, Vision, Shotcaller, Action décisive, Soutien) — `PeerVote`.

## Groupes
- Invitations (y compris par email à une personne sans compte : jeton haché, 14 jours, usage unique).
- Matchs communs, MVP calculé, distinctions, rapport collectif, objectifs collectifs.
- **Scrims & draft** : résultats par côté et adversaire, planificateur de draft par poste.

Règles du MVP : [[Note CoachGG et MVP]]. Règles d'accès : [[Sécurité]].
