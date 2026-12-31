# Mettre CoachGG en ligne (VPS OVH conseillé)

Résultat : un site accessible partout en HTTPS (`https://coachgg.<ton-ip>.sslip.io`), qui se met à jour **tout seul**
quelques minutes après chaque modification poussée sur GitHub.

Ce qui tourne sur le serveur (`docker-compose.yml`) : base PostgreSQL, site Next.js, worker vidéo (FFmpeg + Python/OpenCV,
montages Liamsi avec Chromium), Caddy (certificat HTTPS gratuit renouvelé automatiquement). Les vidéos et la base sont dans
des volumes Docker persistants.

## 1. Commander le VPS OVH (5 min)

1. https://www.ovhcloud.com/fr/vps/ → choisis la gamme **VPS**.
   - **VPS-3** (6 vCores, 12 Go de RAM, 100 Go) : conseillé pour le lancement national — analyses et montages Liamsi fluides.
   - **VPS-2** (4 vCores, 8 Go, 75 Go) : suffisant pour démarrer ; les montages sont juste plus lents. Ne pas prendre le VPS-1 (2 vCores, 4 Go) : trop petit.
2. **Localisation** : France (Gravelines / Roubaix / Strasbourg).
3. **Système** : **Ubuntu 24.04** (sans application préinstallée).
4. Clé SSH : facultative (sinon OVH t'envoie le mot de passe de l'utilisateur `ubuntu` par email).
5. Valide la commande. L'email « Votre VPS est prêt » donne l'**adresse IP**.

Rien à ouvrir dans un pare-feu chez OVH : tout est ouvert par défaut (le script s'occupe du reste).

## 2. Installer CoachGG (1 commande, 10-15 min)

Depuis Windows (PowerShell ou Terminal), en remplaçant l'IP :

```bash
ssh ubuntu@IP_DU_SERVEUR
```

(Tape `yes` à la première connexion, puis le mot de passe reçu par email ; il ne s'affiche pas quand tu tapes, c'est normal.)

Puis, sur le serveur :

```bash
curl -fsSL https://raw.githubusercontent.com/pouktipaw-sys/coachgg/claude/exciting-brahmagupta-snpwg2/deploy/install.sh | bash
```

**Tu as déjà ton domaine** (ex. `coachgg.fr`) : fais d'abord pointer le domaine et `www` vers l'IP du serveur (voir
« Ton nom de domaine » plus bas), puis lance plutôt :

```bash
curl -fsSL https://raw.githubusercontent.com/pouktipaw-sys/coachgg/claude/exciting-brahmagupta-snpwg2/deploy/install.sh | DOMAIN=coachgg.fr bash
```

Le site est alors directement sur `https://coachgg.fr` (et `www.coachgg.fr` y renvoie) : rien à changer dans `.env`.

Sinon, à la fin, le script affiche l'adresse du site, par ex. `https://coachgg.141-145-12-34.sslip.io`.
`sslip.io` est un service gratuit qui fait pointer ce nom vers ton IP : aucune inscription, et le HTTPS marche.

## 3. Régler le site (clé Riot, emails, mentions légales)

À la fin de l'installation, le script pose les questions une par une. Pour y revenir plus tard :

```bash
~/coachgg/deploy/configure.sh
```

Une réponse vide garde la valeur actuelle. Le script envoie un email de test, crée les clés de notifications et te passe
administrateur. (Tout est dans `~/coachgg/.env`, modifiable aussi à la main, puis `docker compose up -d`.)

Dès que les emails sont réglés, chaque nouvel inscrit doit confirmer son adresse avant d'envoyer des vidéos, publier ou inviter.

**Clé Riot** : une clé de développement expire toutes les 24 h. Pour un site ouvert à d'autres joueurs, demande une clé
*Personal* ou *Production* sur https://developer.riotgames.com (gratuit). En attendant, relance `configure.sh` chaque jour pour recoller la clé. Texte de la demande : [RIOT-APPLICATION.md](RIOT-APPLICATION.md).

## Mises à jour automatiques

Toutes les 5 minutes, le serveur regarde la branche GitHub (`DEPLOY_BRANCH` dans `.env`). Si elle a changé : il construit la
nouvelle version **pendant que l'ancienne reste en ligne**, applique les migrations de base, puis bascule. Rien à faire.

```bash
tail -f ~/coachgg-update.log
```

(Journal des mises à jour. Forcer une mise à jour : `~/coachgg/deploy/auto-update.sh --force`.)

Une mise à jour pendant une analyse ne la perd pas : elle est rendue à la file et reprise par la nouvelle version.

## Plusieurs joueurs en même temps

- Une vidéo envoyée devient lisible sans attendre les analyses des autres.
- Analyses de front : 1 sur un VPS-2, 2 sur un VPS-3 (`WORKER_ANALYSES` pour forcer). Les autres attendent, et le site affiche
  combien passent avant. Un joueur qui envoie cinq parties ne passe pas cinq fois avant les autres.
- Les vidéos prennent au plus 60 % du disque (`STORAGE_KEEP_BYTES`) : au-delà, les plus anciennes sont retirées, leurs moments et
  conseils restent, et leur propriétaire est prévenu.

## Commandes utiles

| Besoin | Commande (dans `~/coachgg`) |
|---|---|
| État des services | `docker compose ps` |
| Journal du site / du worker | `docker compose logs -f web` · `docker compose logs -f worker` |
| Redémarrer | `docker compose restart` |
| Me passer administrateur | `docker compose exec web npm run admin:promote -- ton@email` |
| Sauvegarde immédiate | `docker compose exec -e BACKUP_ONCE=1 backup sh /backup.sh` |
| Liste des sauvegardes | `ls -lh ~/coachgg/backups` |
| Place disque restante | `df -h /` |

## Sauvegardes de la base (automatiques)

Le service `backup` exporte toute la base **chaque jour** dans `~/coachgg/backups` (`coachgg-AAAAMMJJ-HHMM.dump`) et garde
**14 jours** (`BACKUP_KEEP_DAYS`, `BACKUP_EVERY_HOURS` dans `.env`). Si un stockage externe est configuré (section suivante),
le worker y copie chaque sauvegarde (dossier `backups/`, 30 jours gardés, `BACKUP_REMOTE_KEEP_DAYS`) : elles survivent
à la perte du serveur.

**Restaurer** (remplace tout le contenu actuel de la base ; fais d'abord une sauvegarde immédiate) :

```bash
cd ~/coachgg && docker compose stop web worker
```

```bash
docker compose exec -T db pg_restore -U coachgg -d coachgg --clean --if-exists --no-owner --single-transaction < backups/coachgg-AAAAMMJJ-HHMM.dump
```

```bash
docker compose start web worker
```

Sur un PC (lanceur `CoachGG.bat`) : une sauvegarde est faite au démarrage, une fois par jour, dans le dossier `backups`
du projet (il faut `pg_dump`, installé avec PostgreSQL). Manuellement : `npm run db:backup` ; restauration :
`npm run db:restore -- backups/coachgg-AAAAMMJJ-HHMM.dump` (confirmation demandée, état actuel sauvegardé avant).

## Stockage externe des vidéos (recommandé)

Sans réglage, les vidéos restent sur le disque du serveur (vite plein). Avec un stockage **compatible S3**, chaque vidéo
traitée y est copiée ; le disque ne garde que les vidéos récentes (`STORAGE_CACHE_DAYS`, 2 jours par défaut) et les envois
en cours. Une vidéo plus ancienne est lue directement depuis le stockage externe (lien signé temporaire, après le contrôle
des droits) et re-téléchargée automatiquement si une analyse ou un export en a besoin.

Deux options gratuites :

- **Oracle Object Storage** (20 Go gratuits, même compte que le serveur) : *Stockage → Buckets → Créer un bucket* (privé).
  Puis *Profil → Clés secrètes client → Générer* (copie la clé secrète tout de suite). L'adresse est
  `https://<espace-de-noms>.compat.objectstorage.<région>.oraclecloud.com` (espace de noms affiché sur la page du bucket),
  et `STORAGE_S3_REGION` est la région (ex. `eu-paris-1`).
- **Cloudflare R2** (10 Go gratuits, sans frais de sortie) : *R2 → Créer un bucket*, puis *Gérer les jetons d'API R2 →
  Créer un jeton* (lecture et écriture d'objets). L'adresse est `https://<id-de-compte>.r2.cloudflarestorage.com`, région `auto`.

Dans `.env` :

```
STORAGE_S3_ENDPOINT="https://…"
STORAGE_S3_BUCKET="coachgg"
STORAGE_S3_REGION="auto"
STORAGE_S3_ACCESS_KEY_ID="…"
STORAGE_S3_SECRET_ACCESS_KEY="…"
```

Puis `docker compose up -d`. Pour copier les vidéos déjà sur le serveur (une fois, sans rien supprimer) :

```bash
docker compose exec worker npm run storage:sync
```

Le bucket doit rester **privé** : les vidéos ne sont jamais publiques, les liens signés expirent après une heure.

## Appli sur téléphone et notifications push

Le site s'installe comme une appli (Android : menu → « Installer l'application » ; iPhone : Partager → « Sur l'écran
d'accueil »). Pour que les bilans d'après-partie arrivent sur le téléphone, génère une fois des clés :

```bash
docker compose exec web npx web-push generate-vapid-keys
```

Copie-les dans `.env` (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, et `VAPID_SUBJECT="mailto:ton@email"`), puis
`docker compose up -d`. Chaque joueur active ensuite les notifications dans Paramètres. Ne change plus ces clés : les
abonnements existants cesseraient de fonctionner.

## Ton nom de domaine (optionnel)

Avec un domaine gratuit DuckDNS (`coachgg.duckdns.org`) ou acheté : fais-le pointer vers l'IP du serveur, puis dans `.env`
change `DOMAIN` et `APP_URL`, et lance `docker compose up -d`. Le certificat HTTPS est créé tout seul.

**Domaine chez OVH** (ex. `coachgg.fr`) : *Noms de domaine → coachgg.fr → Zone DNS*.

1. Modifie l'enregistrement **A** du domaine lui-même (sous-domaine vide) : mets l'**IP du VPS**.
2. Pour `www` : modifie (ou crée) l'enregistrement de `www` pour qu'il pointe aussi vers le VPS, soit un **A** vers la même
   IP, soit un **CNAME** vers `coachgg.fr.`.
3. Ne touche pas aux lignes **MX**, **SPF** et aux autres **TXT** : ce sont celles des emails.

Puis dans `~/coachgg/.env` :

```
DOMAIN="coachgg.fr"
APP_URL="https://coachgg.fr"
WWW_REDIRECT="on"
```

et `docker compose up -d`. `WWW_REDIRECT="on"` (exactement `on`) redirige `www.coachgg.fr` vers `coachgg.fr` en gardant
le chemin ; sans cette ligne, `www` n'est pas servi. La propagation DNS prend de quelques minutes à quelques heures : tant
qu'elle n'est pas finie, Caddy réessaie seul d'obtenir les certificats (`docker compose logs -f caddy`).

## Localhost et serveur

Même code (GitHub), **données séparées** : les comptes et vidéos du site en ligne ne sont pas dans ton localhost, et inversement.
Le localhost sert de terrain de test sans risque pour les vrais comptes.

---

# Option gratuite : Oracle Cloud « Always Free »

Même script, serveur gratuit (4 cœurs ARM, 24 Go) mais inscription parfois refusée et capacité souvent indisponible.
Après les étapes ci-dessous, connecte-toi avec `ssh -i chemin\vers\ssh-key.key ubuntu@IP_DU_SERVEUR` (si Windows refuse la
clé : `icacls chemin\vers\ssh-key.key /inheritance:r /grant:r "%USERNAME%:R"`) et reprends à l'étape 2 ci-dessus.

### a. Créer le compte Oracle (10 min, une fois)

1. https://www.oracle.com/cloud/free/ → **Start for free**.
2. Région d'origine : choisis-en une proche (ex. *France Central (Paris)* ou *Germany Central (Frankfurt)*). **Elle ne pourra plus changer.**
3. Une carte bancaire est demandée pour vérifier l'identité : rien n'est prélevé tant que tu restes en « Always Free ».
   Si l'inscription est refusée, réessaie plus tard ou avec une autre carte (ça arrive).

### b. Créer le serveur (5 min)

1. Menu ☰ → **Compute → Instances → Create instance**.
2. **Image** : *Canonical Ubuntu 24.04*.
3. **Shape** : *Change shape* → **Ampere** → `VM.Standard.A1.Flex` → **4 OCPU, 24 Go** (gratuit).
   Si Oracle répond « Out of capacity », prends 2 OCPU / 12 Go ou réessaie plus tard.
4. **Add SSH keys** : *Generate a key pair for me* → **Save private key** (garde ce fichier `.key`, c'est ta clé d'accès).
5. **Boot volume** : coche *Specify a custom boot volume size* → **150 Go** (gratuit jusqu'à 200 Go).
6. **Create**. Note l'**adresse IP publique** affichée.

### c. Ouvrir le web dans le pare-feu Oracle (2 min)

Page de l'instance → **Subnet** (lien) → **Security Lists** → *Default Security List* → **Add Ingress Rules** :

| Source CIDR | Protocole | Port de destination |
|---|---|---|
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |

(Le pare-feu interne du serveur est ouvert automatiquement par le script d'installation.)


---

# Alternative la plus simple : partager depuis son PC (tunnel Cloudflare)

Gratuit, sans compte ni carte. Limite : le site n'est accessible que **pendant que ton PC est allumé** avec la fenêtre
ouverte, et l'adresse change à chaque lancement.

Double-clique sur **`Partager en ligne.bat`** : il installe `cloudflared` la première fois (via winget), démarre CoachGG
et affiche l'adresse publique `https://xxxx.trycloudflare.com`, utilisable depuis n'importe quel téléphone ou PC.

À la main (même résultat) :

```bash
winget install Cloudflare.cloudflared
```

```bash
cloudflared tunnel --url http://localhost:3000
```

## GitHub Codespaces (site complet, sans autre hébergeur)

1. GitHub → dépôt → **Code** → onglet **Codespaces** → **Create codespace**. Première fois : quelques minutes.
2. Quand le terminal affiche « CoachGG est prêt » : onglet **Ports** → port 3000 → icône globe.
3. Clés (`RIOT_API_KEY`…) : dans le fichier `.env` du Codespace (jamais envoyé sur Git), puis `bash scripts/codespace-start.sh`.

- À chaque démarrage, le Codespace récupère la dernière version de la branche et recompile si besoin.
- Il s'éteint après 30 min sans activité (réglable jusqu'à 4 h) ; la base et les vidéos restent.
- Quota gratuit : 120 heures-cœur par mois, soit 60 h sur 2 cœurs, et 15 Go-mois de stockage.
- Le port est privé (toi seul). Pour partager : clic droit sur le port → Visibilité → Public ; à refaire à chaque redémarrage.
- Ce n'est pas un hébergement permanent : pour coachgg.fr ouvert à tous 24 h/24, voir le VPS plus haut.
