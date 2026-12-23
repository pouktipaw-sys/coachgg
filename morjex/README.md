# Morjex — console de gestion de CoachGG

Application séparée pour gérer CoachGG : nombre de personnes inscrites et connectées, comptes, rôles, suspensions et sécurité.
Elle ne lit que ce que CoachGG lui donne par une API protégée par clé. Elle ne voit jamais les mots de passe, les jetons de session ni les vidéos.

## Mise en route

1. Génère une clé :
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```
2. Dans le `.env` de **CoachGG**, mets `MORJEX_API_KEY="la-clé"` puis redémarre CoachGG.
3. Copie `morjex/.env.example` en `morjex/.env` et remplis : la **même** clé, l'adresse de CoachGG (`COACHGG_URL`) et un mot de passe Morjex (`MORJEX_PASSWORD`, 10 caractères minimum).
4. Lance Morjex : double-clic sur **`Morjex.bat`** (Windows) ou `npm run morjex`, puis ouvre http://localhost:4100.

Morjex n'a besoin d'aucune installation en plus (Node.js seul). Il peut tourner sur ton PC et gérer un CoachGG en ligne :
mets alors `COACHGG_URL="https://ton-domaine.fr"`.

## Ce qu'on peut faire

- **Tableau de bord** : inscrits (total, 24 h, 7 jours, 30 jours), personnes connectées, actives sur 7 jours, sessions, admins, Premium, suspendus, applis PC, vidéos, signalements, inscriptions des 14 derniers jours.
- **Comptes** : recherche par email ou pseudo, filtres (connectés, admins, Premium, suspendus), Riot ID, dernière connexion. Actions : fermer toutes les sessions, suspendre ou réactiver, passer admin ou retirer admin. Chaque action demande une confirmation.
- **Sécurité** : contrôles (HTTPS, emails, mentions légales, admin actif, limitation des essais), administrateurs, adresses IP suspectes (5 échecs ou plus en 1 h), comptes suspendus, journal (échecs de connexion avec email masqué, clés refusées, actions Morjex).

## Sécurité

- La clé reste sur le serveur Morjex ; le navigateur ne la voit jamais.
- Mot de passe Morjex : 5 essais par 15 minutes. Côté CoachGG : 10 clés fausses en 15 minutes bloquent l'adresse IP.
- Morjex écoute sur `127.0.0.1` : il n'est accessible que depuis ce PC. Pour l'ouvrir ailleurs, passe derrière un proxy HTTPS (Caddy) et change `MORJEX_HOST`.
- Un compte suspendu ne peut plus se connecter, ses sessions sont fermées et ses applis PC révoquées. CoachGG refuse de suspendre ou de rétrograder le dernier administrateur actif.
- Le journal de sécurité est gardé en mémoire par CoachGG : il repart de zéro au redémarrage.
