#!/usr/bin/env bash
# Installation dans un Codespace (une seule fois, à la création) : outils vidéo, Python de l'analyse, dépendances,
# fichier .env, base de données. Aucune clé secrète écrite ici : à saisir ensuite dans .env si besoin.
set -e
sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg python3-venv >/dev/null
python3 -m venv .venv-analysis
.venv-analysis/bin/pip install -q -r analysis/requirements.txt
npm ci --no-audit --no-fund
if [ ! -f .env ]; then
  cp .env.example .env
  sed -i 's#^DATABASE_URL=.*#DATABASE_URL="postgresql://coachgg:coachgg@db:5432/coachgg"#' .env
fi
# Adresse publique du Codespace (port 3000) : liens des emails et vérification de l'origine des formulaires.
if [ -n "$CODESPACE_NAME" ]; then
  sed -i "s#^APP_URL=.*#APP_URL=\"https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}\"#" .env
fi
npx prisma migrate deploy
echo "CoachGG installé. Le site démarre tout seul (onglet Ports, port 3000)."
