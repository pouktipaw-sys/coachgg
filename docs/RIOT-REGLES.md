# Règles de Riot, une par une

Textes officiels lus le 28 décembre 2026 : [General Policies](https://developer.riotgames.com/policies/general),
[League of Legends](https://developer.riotgames.com/docs/lol) et sa version du
[support développeur](https://support-developer.riotgames.com/hc/en-us/articles/22698698001939),
[Production Key Applications](https://support-developer.riotgames.com/hc/en-us/articles/22801383038867),
[Legal Jibber Jabber](https://www.riotgames.com/en/legal). Riot garde toujours la décision finale.

| Règle de Riot (texte exact) | CoachGG |
|---|---|
| « Products must not use or incorporate information not present in the game client […] (e.g., automatically **or manually** allowing tracking enemy ultimate cooldowns) » | ✅ Retirés : minuteurs des sorts et buffs ennemis, minuteurs d'objectifs, écart d'or |
| « Products may not provide any game-session-specific information that would be previously unknown to the player » | ✅ Retirés : page « Partie en cours », écran de chargement, analyse de l'adversaire et du jungler en direct |
| « Products cannot identify or analyze players who are deliberately hidden by the game » | ✅ Plus aucune lecture des joueurs d'une partie en cours |
| « Apps that dictate player decisions » (refusé) | ✅ Retirés : « monte ce sort maintenant », « prochain objet », acceptation automatique. Runes importées seulement si le joueur l'active |
| « Game overlays that provide static data that is available prior to the game » (autorisé) | ✅ La fenêtre en jeu montre seulement le build préparé avant la partie |
| « a player's custom match data may only be made available to them using RSO » | ✅ Parties personnalisées jamais importées ni affichées |
| « Products cannot create alternatives for official skill ranking systems […] MMR or ELO calculators » | ✅ Aucun MMR ni Elo. Retiré : « Meilleurs joueurs » par champion |
| « Leaderboards or rankings based off of a third party platform's community […] challenges that would not reasonably be interpreted as official are allowed » | ✅ Classement de la semaine entre amis : autorisé |
| « Official Ladder Leaderboards » (autorisé) | ✅ Page Classement : ligues officielles |
| « Products cannot display win rates for Augments or Arena Mode items » | ✅ Jamais affichés |
| « You must post the following legal boilerplate […] readily visible » | ✅ Sur toutes les pages du site, profils publics et application PC compris |
| « Your product cannot feature betting or gambling » ; « You must have a free tier » | ✅ Gratuit, sans paiement, pub ni pari |
| « No cryptocurrencies or no blockchain » ; pas de « data broker » | ✅ Aucun |
| « Only the following Riot IP assets may be used » (Press Kit, données statiques) ; pas de logo Riot | ✅ Champions et objets : Data Dragon. Aucun logo Riot |
| « Your API key may not be included in your code » ; « Use SSL/HTTPS » ; une clé par produit | ✅ Clé dans le `.env` du serveur, HTTPS partout |
| « We need to see a website […] Terms of Service and Privacy Policy » ; fichier de vérification | ✅ Pages présentes, `riot.txt` géré par `configure.sh` |
| « All products must be registered in, and audited by Riot » ; nouveautés aussi | ⏳ À faire par l'éditeur sur le portail |

**Recherche de joueur et scouting avant match** (Riot ID saisi à la main, parties publiques terminées) : aucune règle écrite ne
les interdit, mais ils ne figurent pas non plus dans la liste des usages autorisés.
