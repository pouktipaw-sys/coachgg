---
tags: [technique, riot]
code: src/server/riot/
---
# Intégration Riot

Non bloquante : sans clé, saisie manuelle et tout le reste fonctionne.

## Endpoints
- `ACCOUNT-V1` by-riot-id
- `MATCH-V5` ids, match, **timeline** (or/CS par minute, achats, positions)
- `LEAGUE-V4` rang par puuid
- `SPECTATOR-V5` partie en cours
- Maîtrises, ligues Challenger/GM/Master
- **Data Dragon** : champions, sorts, objets, patchs

## Fonctionnement
- Ajout du Riot ID → import de **tout l'historique** en tâche de fond (jusqu'à `RIOT_HISTORY_MAX` = 200), mis à jour à chaque visite.
- Plusieurs comptes Riot par utilisateur, compte principal au choix.
- Cache `RiotMatchCache` ; collecte méta pour [[Explorer et méta]].
- Timeline croisée avec la vidéo pour l'[[Analyse vidéo assistée]] (morts horodatées, erreurs sans mort).

## Clés
- **Dev** : expire en 24 h, tests uniquement.
- **Production** : fichier `/riot.txt` servi pour la vérification du site ; mention « Legal Jibber Jabber » ajoutée.
- **RSO** (Riot Sign On) : non disponible → identités « déclarées ».

> [!note] Tests
> Tout est testé contre un **serveur Riot simulé**. Voir [[Questions ouvertes]].
