# Application PC de capture (phase 5) — agent `0.1.0`, expérimental

## État
| Élément | État |
|---|---|
| Appairage par code, jeton d'appareil révocable, état de capture dans le site | ✅ Testé (intégration + E2E) |
| Détection de partie, synchronisation automatique, événements de partie | ✅ Testé avec un client simulé |
| Enregistrement FFmpeg, MP4 fragmenté (lisible après plantage), limite disque | ✅ Testé sous Linux avec la source `testsrc` |
| Découpage après match, file d'envoi reprenable, reprise après interruption | ✅ Testé |
| Interface locale (configuration, appairage, test d'enregistrement) | ✅ Testé |
| **Capture réelle de la fenêtre du jeu sous Windows (`gdigrab`)** | ⚠️ **Écrite, non testée** (environnement de développement Linux) |
| Exécutable unique, installeur, démarrage automatique (voir « Packaging ») | ✅ Écrits ; signature et icône de zone de notification à faire |

## Choix technique
Un **agent Node.js/TypeScript** pilote **FFmpeg** (un seul moteur pour la capture, l'encodage et le découpage) :
- même langage que le site (code partagé, une seule équipe), cœur testable sur n'importe quel OS ;
- capture `gdigrab` de la **fenêtre** dont le titre est « League of Legends (TM) Client » — rien d'autre n'est capturé ;
- encodeur logiciel (libx264) par défaut, encodeurs matériels NVENC/AMF/QSV sélectionnables.

Si les performances ou la compatibilité de `gdigrab` s'avèrent insuffisantes sur de vrais PC, le module `recorder.ts` est le seul à remplacer (par ex. API Windows.Graphics.Capture via un petit binaire natif) ; le reste de l'agent ne change pas.

## Parcours
1. Sur le site : **Capture PC → Générer un code** (8 caractères, 10 min, usage unique).
2. Sur le PC : `npm run agent -- start`, ouvrir l'adresse affichée (`http://127.0.0.1:47800/?t=…`), saisir le code. Ou `npm run agent -- pair CODE --server https://…`.
3. **Tester l'enregistrement** (4 s) : détecte une fenêtre introuvable ou une image noire (mode plein écran exclusif) et conseille le mode « Fenêtré sans bordure ».
4. Pendant une partie : l'agent enregistre. À la fin : finalisation, découpage éventuel, mise en file, envoi par morceaux, suppression locale.
5. Sur le site : la vidéo apparaît, **synchronisée** avec l'horloge du jeu ; l'analyse assistée s'enchaîne ; les morts enregistrées servent de vérité terrain pour mesurer sa précision.

## Détection de partie et événements
API locale du client (`https://127.0.0.1:2999/liveclientdata/…`), **lecture seule**, certificat auto-signé accepté uniquement pour 127.0.0.1 :
- `gamestats` → partie en cours + horloge de jeu (synchronisation : `gameStartOffsetMs = −horloge au démarrage`) ;
- `eventdata` → événements (morts, éliminations, objectifs) mémorisés pendant la partie, exploités **après** ;
- `activeplayername` → identifier les événements du joueur.
Fin de partie : événement `GameEnd`, ou API muette pendant 3 sondages.

Rien n'est affiché ni conseillé pendant la partie. Aucune lecture mémoire, aucune injection, aucune interaction avec Vanguard.

## Fiabilité
- **Plantage pendant l'enregistrement** : MP4 fragmenté + fichier témoin → la vidéo partielle est récupérée et envoyée au redémarrage (« enregistrement interrompu »).
- **Coupure réseau** : file persistante (`queue.json`), backoff jusqu'à 15 min, reprise à l'octet près, clé d'idempotence `clientUploadId` (pas de doublon serveur).
- **Disque** : enregistrement refusé si moins d'1 Go disponible dans la limite (20 Go par défaut) ; FFmpeg plafonné (`-fs`) ; seuls les fichiers déjà envoyés sont supprimés automatiquement.
- **Erreur définitive** (quota, jeton révoqué) : marquée « échec », jamais supprimée localement, relançable depuis l'interface.

## Sécurité
- Jeton d'appareil (`cgd_…`) haché en base, limité à : créer/envoyer une vidéo, envoyer les événements de ses vidéos, signaler son état. Révocation immédiate depuis le site.
- Configuration locale en `0600`. L'interface locale écoute sur 127.0.0.1, vérifie l'en-tête `Host` (anti-rebinding) et exige un jeton aléatoire par lancement.

## Liste de vérification sur un vrai PC Windows (à faire avant de quitter l'expérimental)
1. `npm run agent -- test` en partie d'entraînement : mode fenêtré sans bordure, puis plein écran → noter le résultat.
2. Partie complète : fichier lisible, durée correcte, sans saccades ; utilisation processeur/GPU avec libx264 puis NVENC/AMF.
3. Décalage de synchronisation : comparer l'horloge du jeu visible dans la vidéo et le temps de jeu affiché dans le lecteur (objectif : < 1 s).
4. Noms renvoyés par `activeplayername` et `VictimName` (avec ou sans `#TAG`) : vérifier que les morts du joueur sont bien reconnues.
5. Tuer l'agent en pleine partie, relancer → vidéo récupérée.
6. Couper le réseau pendant l'envoi → reprise.
7. Vérifier l'absence de toute alerte de l'anti-triche.

## Packaging
| Élément | État |
|---|---|
| Exécutable unique `CoachGG Agent.exe` (Node SEA, `scripts/build-desktop.mjs`) | ✅ Construit et lancé sous Linux (`status`, `start` + interface locale) ; Windows : construit par la CI |
| `ffmpeg.exe` livré à côté (build **LGPL** BtbN), trouvé automatiquement (`desktop/src/runtime.ts`, ou `COACHGG_FFMPEG`) | ✅ |
| Encodeur « auto » : NVIDIA → AMD → Intel → Windows Media Foundation → libx264, chacun **essayé** sur une image (`encoders.ts`) | ✅ Testé (Linux) ; à vérifier sur de vrais PC |
| Installeur Inno Setup par utilisateur, sans droits admin, raccourci menu Démarrer, démarrage avec Windows (case cochée), désinstallation propre (`desktop/installer/coachgg.iss`) | ✅ Écrit ; compilé par la CI Windows |
| CI GitHub Actions Windows (`.github/workflows/desktop.yml`) : exe, FFmpeg, licences, installeur, artefact | ✅ Écrite ; lancement manuel (« Run workflow ») ou étiquette `agent-v*` |
| Signature du code | ⏳ Nécessite un certificat de signature de code (secrets `WINDOWS_CERT_PFX`, `WINDOWS_CERT_PASSWORD`) ; sans lui, SmartScreen avertit à l'installation |
| Icône de zone de notification | ⏳ Non fait (l'agent tourne dans une fenêtre console réduite) |

Construire localement : `node scripts/build-desktop.mjs` (exécutable pour la plateforme courante, dans `dist-desktop/`).

**Licences embarquées** (`dist-desktop/licenses/`, installées dans `{app}\licenses`) : notice FFmpeg (LGPL 2.1+, build
non modifiée, appelée comme programme séparé, remplaçable, lien vers les sources exactes et offre de les fournir),
texte de licence de chaque bibliothèque npm embarquée (généré depuis le bundle), et Node.js (MIT). libx264 (GPL) n'est
**pas** distribué : il n'est utilisé que si l'utilisateur installe lui-même un FFmpeg qui le contient.

**Fenêtre en jeu** : dans l'exécutable installé, elle s'appuie encore sur `npx electron` (Node.js requis). À faire :
livrer un petit exécutable Electron à côté, ou la remplacer par une fenêtre native.

## Sélection des champions (runes, objets, conseils)

Pendant la **sélection des champions uniquement**, l'agent lit la session via l'API locale officielle du client
(fichier `lockfile` du client, `desktop/src/lcu.ts`) :

- **conseils** affichés dans l'interface locale : contres de l'adversaire de voie, meilleurs choix du rôle, bannissements
  (`/api/meta/draft`, statistiques méta du serveur) ;
- quand **ton** champion est verrouillé : création d'une page de runes « CoachGG » (remplace la précédente page CoachGG,
  sinon la page active si elle est modifiable) et d'un ensemble d'objets pour ce champion (`/api/meta/build`).
  Une seule fois par sélection ; désactivable : `champSelect.importRunes` / `champSelect.importItems` dans `config.json`.

Jamais : choix ou verrouillage automatique, action en partie, lecture mémoire, affichage par-dessus le jeu.
Client installé ailleurs que `C:\Riot Games\League of Legends` : `LEAGUE_DIR` ou `champSelect.lockfile`.

## Lancement avec Windows

```bash
npm run agent -- autostart on
```

Ajoute un raccourci dans le dossier « Démarrage » de l'utilisateur (sans droits administrateur) : l'agent démarre
réduit à l'ouverture de session et attend le client et les parties. `npm run agent -- autostart off` pour l'enlever.
Avec l'installeur (`CoachGG-Agent-Setup-x.y.z.exe`), la case « Démarrer avec Windows » fait la même chose sans Node.js.

## Sorts d'invocateur, acceptation automatique, compagnon de partie

- **Sorts d'invocateur** conseillés réglés au verrouillage (`champSelect.importSpells`, activé) ; Saut éclair reste
  sur la touche où tu l'avais (D ou F).
- **Acceptation automatique** de la partie trouvée (`champSelect.autoAccept`) : **désactivée par défaut**, à activer
  soi-même dans `config.json`. Vérifie qu'elle est toujours permise par les règles de Riot pour les applications tierces.
- **Compagnon de partie** : pendant la partie, l'interface locale affiche **tes** statistiques en direct (sbires par
  minute, sbires, KDA, or, niveau) via l'API locale du jeu en lecture seule. Rien sur les ennemis, rien par-dessus le
  jeu : à ouvrir sur un 2e écran ou un téléphone (même réseau).
- **Fenêtre par-dessus le jeu** (comme Blitz, `overlay.enabled`, **désactivée par défaut**, case dans l'interface
  locale) : le sort à monter à chaque niveau (ordre conseillé), le prochain objet de ton build, tes sbires/min face à
  l'objectif de ton rang. **Tes infos seulement** : rien sur les ennemis, aucune information que le jeu ne te donne
  pas, aucun clic. Fenêtre Electron transparente qui laisse passer les clics (`desktop/overlay/main.cjs`), téléchargée
  à la première utilisation ; jeu en « fenêtré sans bordure ». Non testée sur un vrai PC avec le jeu : à vérifier.
- **Jamais** : bannissement, choix ou verrouillage automatiques.

## Minuteurs, écart d'or, composition d'équipe

- **Minuteurs d'objectifs** (fenêtre en jeu) : dragon, héraut, baron, inhibiteurs, calculés à partir des annonces
  publiques de la partie (API locale, lecture seule). Durées regroupées dans `desktop/src/ingame.ts` (à ajuster si un
  patch les change).
- **Sorts et buffs ennemis** : **saisis par le joueur** quand il les voit (rien n'est deviné) — `Ctrl+Maj+1…5` :
  Saut éclair de l'ennemi haut / jungle / milieu / tireur / support ; `Ctrl+Alt+1…5` : son autre sort ;
  `Ctrl+Maj+B` / `Ctrl+Maj+R` : buff bleu / rouge ennemi tombé. Délais sans accélération de sort (approximatifs).
- **Écart d'or** : estimé d'après les objets visibles par tous dans le tableau des scores (comme Blitz), équipe et
  adversaire de voie ; affiché à partir de 2 minutes.
- **Composition d'équipe** (sélection des champions, interface locale) : part de dégâts magiques des deux équipes,
  manques (dégâts magiques / physiques, ligne de front, engagement, portée, protection), conseils contre l'équipe
  adverse et champions de ton rôle qui comblent les manques (statistiques méta du rôle si collectées, sinon classes
  officielles). Code : `src/lib/teamComp.ts`, `/api/meta/draft?allies=…&enemies=…`.
