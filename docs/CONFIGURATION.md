# Configuration

Toutes les variables sont lues côté serveur. Copiez `.env.example` en `.env`. Ne committez jamais `.env`.

| Variable | Défaut | Rôle |
|---|---|---|
| `DATABASE_URL` | — | PostgreSQL (lu par `prisma.config.ts` et `src/server/db.ts`). |
| `DATABASE_POOL_MAX` | 10 | Connexions max. du pool (adaptateur pg). |
| `APP_URL` | `http://localhost:3000` | Origine publique (contrôle CSRF, liens). |
| `STORAGE_DIR` | `./storage` | Stockage privé des vidéos (disque ; cache si un stockage externe est configuré). |
| `STORAGE_S3_ENDPOINT`, `_BUCKET`, `_REGION`, `_ACCESS_KEY_ID`, `_SECRET_ACCESS_KEY` | vide | Stockage externe compatible S3 des vidéos (voir docs/DEPLOY.md). |
| `RATE_LIMIT_STORE` | `postgres` en production, `memory` sinon | Limiteur de débit partagé entre instances (Postgres) ou propre au processus. |
| `STORAGE_CACHE_DAYS` | `2` | Jours de conservation sur le disque des vidéos déjà copiées dans le stockage externe. |
| `BACKUP_KEEP_DAYS` / `BACKUP_REMOTE_KEEP_DAYS` | `14` / `30` | Sauvegardes de la base gardées sur le serveur (ou le PC) / dans le stockage externe. |
| `MAX_UPLOAD_BYTES` | 4 Go | Taille max d'un fichier. |
| `USER_STORAGE_QUOTA_BYTES` | 20 Go | Quota par utilisateur. |
| `MAX_VIDEO_DURATION_SEC` | 10800 | Durée max acceptée. |
| `UPLOAD_CHUNK_BYTES` | 8 Mo | Taille des morceaux. Un proxy devant l'app doit accepter des corps de cette taille. |
| `FFMPEG_THREADS` | 2 | Threads de transcodage. |
| `FFMPEG_TIMEOUT_SEC` | 3600 | Durée max d'un traitement. |
| `MONTAGE_ENGINE` | `liamsi` | Montage des récaps et des clips annotés : `liamsi` (motion design, Chromium de Playwright requis — `npx playwright-core install chromium`) ou `classic` (ancien rendu Python). Sans Chromium ou en cas d'échec, repli automatique sur `classic`. Voir `docs/LIAMSI.md`. |
| `RECAP_FORMAT` | `landscape` | Format de la vidéo récap : `landscape` (16:9) ou `vertical` (9:16, Shorts / Reels / TikTok). |
| `LIAMSI_WORKERS` | nb de cœurs (4 max) | Onglets Chromium qui rendent le montage en parallèle. |
| `RIOT_API_KEY` | vide | Active l'import Riot. |
| `ANALYSIS_AI` | (actif si clé) | `off` pour ne jamais envoyer d'images à Claude, même avec `ANTHROPIC_API_KEY`. |
| `COACH_EFFORT` | `high` | Réflexion du coach IA : `low`, `medium`, `high` (plus précis, plus cher). |
| `COACH_MONTHLY_BUDGET_USD` | vide (illimité) | Dépense IA maximale du coach par joueur et par mois ; au-delà, mode sans IA jusqu'au mois suivant. Visible dans la page Coach. |
| `ANALYSIS_TRACKING` | (actif) | `off` pour désactiver le suivi des champions sur la minimap (modèle de vision CoachGG, gratuit, sans IA externe). Les icônes des champions sont téléchargées une fois depuis Data Dragon dans `STORAGE_DIR/ddragon`. |
| `ANALYSIS_MODEL` | `claude-opus-5-5` | Modèle utilisé pour l'analyse IA des moments et le bilan. |
| `ANALYSIS_AI_BUDGET_USD` | vide (pas de plafond) | Plafond mensuel de dépense IA (analyses + coach). Atteint : analyse par règles. Coûts relances comprises. |
| `ANALYSIS_AI_MAX_MOMENTS` | 8 | Morts analysées par l'IA au maximum par vidéo. |
| `ANALYSIS_AI_LOOKS` | 3 | Tours d'enquête de l'IA par mort : elle demande elle-même des images (jusqu'à 60 s avant la mort, zooms minimap, interface/sorts, champion), 4 par tour. `0` = les 6 images fixes seulement (moins cher). |
| `ANALYSIS_AI_EFFORT` | `medium` | Effort de réflexion de Claude (`low` moins cher, `high` plus fouillé). |
| `RIOT_HISTORY_MAX` | 200 | Nombre maximal de parties importées lors de la synchronisation de l'historique. |
| `SMTP_URL` | vide | Envoi réel des emails (`smtp://` ou `smtps://user:pass@hôte:port`). Vide : logs serveur en dev, aucun envoi en prod. |
| `MAIL_FROM` | `CoachGG <no-reply@localhost>` | Expéditeur des emails. |

## Intégrations externes

### Riot Games API — non bloquante
- **Sans clé** : saisie manuelle des statistiques ; tout le reste fonctionne.
- **Clé de développement** (developer.riotgames.com) : expire toutes les 24 h, débit limité — tests uniquement.
- **Clé de production** : demande d'enregistrement de produit auprès de Riot, à faire valider (description du produit, conformité aux politiques développeur).
- Endpoints utilisés : `ACCOUNT-V1 /riot/account/v1/accounts/by-riot-id`, `MATCH-V5 /lol/match/v5/matches/by-puuid/{puuid}/ids`, `MATCH-V5 /lol/match/v5/matches/{id}`, `MATCH-V5 /lol/match/v5/matches/{id}/timeline` (or/CS par minute, achats ; facultatif à l'import), `LEAGUE-V4 /lol/league/v4/entries/by-puuid/{puuid}` (rang, servi par l'hôte du serveur de jeu, ex. `euw1`).
- **Riot Sign On (RSO)** : nécessaire pour **prouver** qu'un joueur possède un Riot ID. Accordé par Riot à des applications approuvées. En attendant, les identités sont « déclarées » et l'interface le dit.

### Email — SMTP
`src/server/mailer.ts` envoie via SMTP (nodemailer) quand `SMTP_URL` est défini : récupération de mot de passe, invitations à un groupe (comptes existants et personnes sans compte). Sans `SMTP_URL` : en développement les messages sont écrits dans les logs serveur ; en production rien n'est envoyé (avertissement dans les logs). Un échec SMTP ne fait jamais échouer l'action.

Paramètres → **Emails** affiche l'état réel et propose **« M'envoyer un email de test »** (1 par minute). Exemple avec Gmail
(mot de passe d'application obligatoire : Compte Google → Sécurité → Validation en deux étapes → Mots de passe des applications) :

```
SMTP_URL="smtps://ton.adresse%40gmail.com:motdepasseappli@smtp.gmail.com:465"
MAIL_FROM="CoachGG <ton.adresse@gmail.com>"
```
Le « @ » de l'adresse s'écrit `%40` dans l'URL. Redémarrer le serveur après modification.

Invitation d'une personne sans compte : un jeton aléatoire (stocké haché, valable 14 jours, à usage unique) est envoyé par email. À l'inscription avec **la même adresse** et ce lien, il devient une invitation normale que la personne accepte ou refuse. Le jeton prouve la possession de l'adresse ; une inscription avec une autre adresse ne reçoit rien. La réponse à l'inviteur est identique dans tous les cas (pas de révélation de l'existence d'un compte).

### Stockage objet et plusieurs instances
- **Vidéos** : avec les variables `STORAGE_S3_*`, les vidéos vont dans un bucket S3-compatible **privé** (Oracle Object
  Storage, Cloudflare R2…) ; le disque local ne sert plus que de cache (`STORAGE_CACHE_DAYS`) et le worker re-télécharge
  l'original quand il en a besoin. Lecture par lien signé d'une heure, après contrôle des droits. Voir docs/DEPLOY.md.
- **Limiteur de débit** : partagé entre toutes les instances via Postgres (table `RateLimitHit`), par défaut en
  production. `RATE_LIMIT_STORE=memory` pour un limiteur propre au processus (développement), `postgres` pour forcer le
  partage. Si la base est injoignable, le limiteur retombe sur la mémoire. `DISABLE_RATE_LIMIT=1` le coupe (tests).

## Déploiement (minimal)

```bash
npm ci && npx prisma migrate deploy && npm run build
```

```bash
npm run start
```

```bash
npm run worker
```

Recommandations : HTTPS obligatoire (cookies `Secure`) ; worker dans un conteneur aux ressources limitées ; sauvegarde PostgreSQL + dossier de stockage ; un seul worker suffit au départ (plusieurs possibles grâce à `SKIP LOCKED`).
