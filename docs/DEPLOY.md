# Mettre CoachGG en ligne (VPS OVH conseillé)

Résultat : un site accessible partout en HTTPS (`https://coachgg.<ton-ip>.sslip.io`), qui se met à jour **tout seul**
quelques minutes après chaque modification poussée sur GitHub.

Ce qui tourne sur le serveur (`docker-compose.yml`) : base PostgreSQL, site Next.js, worker vidéo (FFmpeg + Python/OpenCV,
montages Liamsi avec Chromium), Caddy (certificat HTTPS gratuit renouvelé automatiquement). Les vidéos et la base sont dans
des volumes Docker persistants.

## 1. Commander le VPS OVH (5 min)

1. https://www.ovhcloud.com/fr/vps/ → choisis la gamme **VPS**.
   - **VPS-2** (6 vCores, 12 Go de RAM, 100 Go) : conseillé — analyses et montages Liamsi fluides.
   - **VPS-1** (4 vCores, 8 Go, 75 Go) : minimum ; ça marche, les montages sont juste plus lents.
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
curl -fsSL https://raw.githubusercontent.com/pouktipaw-sys/coachgg/claude/modest-feynman-vzjd9t/deploy/install.sh | bash
```

À la fin, le script affiche l'adresse du site, par ex. `https://coachgg.141-145-12-34.sslip.io`.
`sslip.io` est un service gratuit qui fait pointer ce nom vers ton IP : aucune inscription, et le HTTPS marche.

## 3. Ajouter les clés (Riot, Anthropic, email)

```bash
cd ~/coachgg && nano .env
```

Remplis `RIOT_API_KEY`, `ANTHROPIC_API_KEY`, `SMTP_URL`, `MAIL_FROM` (mêmes valeurs que sur ton PC), enregistre (Ctrl+O, Entrée, Ctrl+X), puis :

```bash
docker compose up -d
```

**Clé Riot** : une clé de développement expire toutes les 24 h. Pour un site ouvert à d'autres joueurs, demande une clé
*Personal* ou *Production* sur https://developer.riotgames.com (gratuit). En attendant, recolle la clé chaque jour avec la commande ci-dessus.

## Mises à jour automatiques

Toutes les 5 minutes, le serveur regarde la branche GitHub (`DEPLOY_BRANCH` dans `.env`). Si elle a changé : il construit la
nouvelle version **pendant que l'ancienne reste en ligne**, applique les migrations de base, puis bascule. Rien à faire.

```bash
tail -f ~/coachgg-update.log
```

(Journal des mises à jour. Forcer une mise à jour : `~/coachgg/deploy/auto-update.sh --force`.)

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

## Ton nom de domaine OVH

Le site marche tout de suite sur `https://coachgg.<ton-ip>.sslip.io`. Pour l'avoir sur ton propre domaine
(ex. `coachgg.mondomaine.fr` ou `mondomaine.fr`) :

**1. Faire pointer le domaine vers le VPS** (espace client OVH, 3 min)

1. https://www.ovh.com/manager/ → **Web Cloud → Noms de domaine** → ton domaine → onglet **Zone DNS**.
2. Choisis le nom :
   - un sous-domaine (conseillé, rien d'autre n'est touché) : **Ajouter une entrée → A**, sous-domaine `coachgg`,
     cible = **l'IP du VPS** ;
   - le domaine nu (`mondomaine.fr`) : **modifie** l'entrée **A** existante (champ sous-domaine vide) pour mettre l'IP du VPS.
3. S'il existe une entrée **AAAA** pour ce même nom (souvent la page de parking OVH), **supprime-la** : sinon le HTTPS
   échoue pour les visiteurs en IPv6.
4. Attends la propagation (en général 5 à 30 min, parfois plusieurs heures). Vérifie depuis Windows :
   `nslookup coachgg.mondomaine.fr` doit répondre l'IP du VPS.

**2. Installer (ou basculer) le site sur ce domaine**, connecté au serveur :

```bash
curl -fsSL https://raw.githubusercontent.com/pouktipaw-sys/coachgg/claude/modest-feynman-vzjd9t/deploy/install.sh | DOMAIN=coachgg.mondomaine.fr bash
```

- Serveur neuf : installe tout directement sur ce domaine.
- Site déjà installé : change seulement l'adresse (`DOMAIN`, `APP_URL`, `MAIL_FROM` dans `.env`, ancien `.env` sauvegardé)
  et redémarre. Comptes, vidéos et clés sont conservés.

Le script vérifie d'abord que le domaine pointe bien vers ce serveur. Sinon, il explique quoi corriger dans la zone DNS
et garde l'adresse sslip.io, qui continue de marcher. Ça évite que Let's Encrypt bloque le domaine après des essais de
certificat ratés. Le certificat HTTPS est ensuite créé et renouvelé tout seul par Caddy (1 minute la première fois).

Emails : pour envoyer depuis `no-reply@mondomaine.fr`, renseigne `SMTP_URL` avec ton offre email OVH (ex.
`smtps://no-reply%40mondomaine.fr:MOT_DE_PASSE@ssl0.ovh.net:465`), puis `docker compose up -d`.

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
