# Checklist de mise en ligne (VPS + nom de domaine)

À cocher dans l'ordre. Les étapes détaillées sont dans `DEPLOY.md`.

## 0. Publier le code
- [ ] Valider la branche de test `claude/modest-maxwell-4yl4r6` (aperçu Vercel de la branche).
- [ ] Avancer `claude/peaceful-pasteur-j5bzj9` jusqu'à elle (avance rapide, sans conflit : elle contient déjà tout).
      C'est la branche que le VPS (`DEPLOY_BRANCH`) et Vercel (production) déploient : le site se met à jour tout seul
      en ~5 min.

## 1. Serveur
- [ ] CoachGG installé sur le VPS (`deploy/install.sh`, une commande, voir `DEPLOY.md` §2).
- [ ] `docker compose ps` : `db`, `web`, `worker`, `caddy` sont « running ».

## 2. Nom de domaine
- [ ] Chez le registrar : enregistrement **A** `@` → IP du VPS (et `www` si tu veux, A ou CNAME vers `@`).
- [ ] Vérifier : `ping ton-domaine.fr` répond avec l'IP du VPS (la propagation prend de 5 min à quelques heures).
- [ ] Sur le VPS, dans `~/coachgg/.env` : `DOMAIN=ton-domaine.fr` et `APP_URL=https://ton-domaine.fr`, puis `docker compose up -d`.
      Le certificat HTTPS est créé tout seul par Caddy.

## 3. Clés (dans `~/coachgg/.env`, puis `docker compose up -d`)
| Clé | Sans elle | Où l'obtenir |
|---|---|---|
| `RIOT_API_KEY` | plus aucune game importée | developer.riotgames.com. La clé de développement expire en 24 h : demander une clé **Personal/Production** |
| `ANTHROPIC_API_KEY` | coach et analyse vidéo en mode sans IA (règles) | console.anthropic.com ; plafonds `ANALYSIS_AI_BUDGET_USD`, `COACH_MONTHLY_BUDGET_USD` |
| `SMTP_URL`, `MAIL_FROM` | pas de « mot de passe oublié » ni d'invitations par email | ton fournisseur email (OVH, Brevo…) |
| `STORAGE_S3_*` (conseillé) | vidéos uniquement sur le disque du VPS | Cloudflare R2 ou Oracle Object Storage (offres gratuites), `DEPLOY.md` « Stockage externe » |
| Clés VAPID (push) | pas de notifications sur téléphone | `docker compose exec web npx web-push generate-vapid-keys` |

## 4. Avant d'ouvrir aux joueurs
- [ ] Pages légales : dans `.env`, remplir `LEGAL_PUBLISHER`, `LEGAL_STATUS`, `LEGAL_ADDRESS`, `LEGAL_EMAIL` (l'hébergeur OVH est mis par défaut). Tant qu'un champ manque, `/legal/mentions` l'affiche en rouge.
- [ ] Créer un compte sur le site, associer un Riot ID, vérifier qu'une game arrive (Historique) et que le rapport s'ouvre.
- [ ] Envoyer une vidéo courte et vérifier que l'analyse se termine (page de la vidéo).
- [ ] Sauvegardes : `ls ~/coachgg/backups` montre un fichier du jour (automatique, `DEPLOY.md` « Sauvegardes »).

## 5. À savoir
- La vidéo de démo de la page d'accueil montre le compte KWSK NINJA H2R#MOTO (pseudo Riot, rang, champions).
  La remplacer avant l'ouverture si tu ne veux pas qu'il soit public.
- Vercel déploie aussi la branche de production, mais sans worker ni stockage durable : le VPS est le site complet.
