# Morjex — console de gestion de tes applications

Une seule console pour **CoachGG**, **Crossloader** et toute autre application : visites, comptes, personnes connectées et sécurité.
Morjex ne lit que ce que chaque application lui donne par son API Morjex, protégée par une clé. Il ne voit jamais les mots de passe, les jetons de session ni le contenu privé.

## Écrans

- **Vue d'ensemble** : toutes les applications, en ligne ou non, visiteurs du jour et de la semaine, comptes, connectés, courbe des visites de chacune.
- Pour chaque application :
  - **Aperçu** : visiteurs, comptes, connectés, actifs sur 7 jours, admins, Premium, suspendus, signalements, courbe sur 30 jours.
  - **Visites** : visiteurs uniques et pages vues (jour, 7 jours, 30 jours), pages par visiteur, courbe par jour, pages les plus vues.
  - **Comptes** : recherche, filtres, dernière connexion ; déconnecter partout, suspendre ou réactiver, passer ou retirer admin (avec confirmation).
  - **Sécurité** : contrôles, adresses IP suspectes, comptes suspendus, administrateurs, journal.
- Une application pas encore branchée affiche les étapes pour la brancher.

Mode clair ou sombre selon le réglage de l'ordinateur.

## Mise en route

1. Pour chaque application, génère une clé :
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```
   et mets-la dans le `.env` de l'application (`MORJEX_API_KEY="…"`), puis redémarre-la.
2. Copie `morjex/.env.example` en `morjex/.env` et remplis : `MORJEX_PASSWORD`, puis pour chaque application `APP_<NOM>_URL` et `APP_<NOM>_KEY` (la même clé).
3. Lance Morjex : double-clic sur **`Morjex.bat`** (Windows) ou `npm run morjex`, puis ouvre http://localhost:4100.

Morjex n'a besoin que de Node.js. Il peut tourner sur ton PC et gérer des applications en ligne (`APP_COACHGG_URL="https://ton-domaine.fr"`).

## Brancher une application (Crossloader ou autre)

L'application doit exposer ces routes, protégées par `Authorization: Bearer <MORJEX_API_KEY>` :

| Route | Rôle |
|---|---|
| `GET /api/morjex/stats` | comptes, inscriptions, sessions, connectés |
| `GET /api/morjex/visits` | visites par jour, pages les plus vues |
| `GET /api/morjex/users?q=&filter=&page=` | liste des comptes |
| `POST /api/morjex/users/:id` | `suspend`, `unsuspend`, `revokeSessions`, `setRole` |
| `GET /api/morjex/security` | contrôles, admins, IP suspectes, journal |

Modèle complet dans CoachGG : `src/server/morjex.ts`, `src/server/visits.ts`, `src/app/api/morjex/` et `src/components/VisitBeacon.tsx`.

## Sécurité

- Les clés restent sur le serveur Morjex ; le navigateur ne les voit jamais.
- Mot de passe Morjex : 5 essais par 15 minutes. Côté application : 10 clés fausses en 15 minutes bloquent l'adresse IP.
- Morjex écoute sur `127.0.0.1` : il n'est accessible que depuis ce PC. Pour l'ouvrir ailleurs, passe derrière un proxy HTTPS (Caddy) et change `MORJEX_HOST`.
- Visites : comptées sans cookie ; l'empreinte du jour (IP + navigateur, hachée) sert seulement aux visiteurs uniques et est effacée après 2 jours. Les robots ne sont pas comptés.
- Suspendre un compte : connexion refusée, sessions fermées, applis PC révoquées. Impossible de retirer le dernier administrateur actif.
- Le journal de sécurité est gardé en mémoire par l'application : il repart de zéro à son redémarrage.
