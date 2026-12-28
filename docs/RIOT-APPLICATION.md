# Demande de clé Production à Riot Games

À faire quand **https://coachgg.fr est en ligne** : Riot veut voir un site qui marche. Page : https://developer.riotgames.com
→ *Register Product* → *Production API Key*. Textes à copier ci-dessous (l'anglais est la langue du portail).

| Champ | À mettre |
|---|---|
| Product name | CoachGG |
| Product URL | https://coachgg.fr |
| Game | League of Legends |
| Terms of Service | https://coachgg.fr/legal/cgu |
| Privacy Policy | https://coachgg.fr/legal/confidentialite |

Si Riot donne un code à placer dans `riot.txt` : `~/coachgg/deploy/configure.sh` le demande, il apparaît sur `https://coachgg.fr/riot.txt`.

## Product description

> CoachGG is a free post-game coaching website for League of Legends players (in French). Players create a CoachGG
> account, enter their Riot ID and get their match history, a readable report after each game, and personal goals.
> They can also upload a recording of their own game: once the game is over, CoachGG finds key moments such as deaths,
> explains them with facts from the match timeline, and builds a short annotated recap video.
>
> User flow: sign up → confirm email → enter Riot ID → match history is imported → open a match report → (optional)
> upload the video of that game and review the key moments. Players can create private groups with friends to review
> shared games together.
>
> Two features use public data of other players, and we would like you to confirm they are acceptable: (1) Player search:
> a user types a Riot ID and sees that player's rank, champions and recent finished matches. (2) Pre-match scouting: a
> user types up to five Riot IDs, for example before a Clash, and gets a summary of their recent finished matches. Riot IDs
> are always typed by hand, never read from a lobby or a live game, and custom games are excluded. If either feature is
> not acceptable, we will remove it.
>
> APIs used: ACCOUNT-V1 (Riot ID to PUUID), LEAGUE-V4 (current rank), LEAGUE-EXP-V4 (ranked player samples for champion statistics), MATCH-V5 (matches and timelines),
> CHAMPION-MASTERY-V4, and Data Dragon for static data. Aggregated, anonymous
> champion statistics are computed from MATCH-V5.
>
> The product is free: no payment, no ads, no betting. The API key stays on our server, all traffic uses HTTPS, requests
> respect the rate limits returned by the API and match data is cached. Users can export or delete all their data at any
> time. CoachGG never asks for a Riot password. Custom games are not imported or displayed. No live-game information about other players is provided, and no item or augment win
> rates are shown for Arena. The Riot legal notice is displayed on every page.

## Compte de test à donner à Riot

Crée un compte dédié sur le site, avec quelques parties importées et une vidéo déjà analysée, puis donne ses identifiants
dans la demande (jamais ton compte personnel ni un mot de passe que tu utilises ailleurs).

## Conformité

Vérification règle par règle, avec le texte exact de Riot : [RIOT-REGLES.md](RIOT-REGLES.md).

**Application PC** : elle lit le client du jeu, elle doit donc être **déclarée à Riot** avant d'être proposée au public. Le plus
simple : demander la clé pour le site d'abord, puis ajouter l'application sur la page du produit.
