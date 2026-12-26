#!/usr/bin/env bash
# Installation dans un Codespace (une seule fois, à la création) : outils vidéo, Python de l'analyse, dépendances,
# fichier .env, base de données. Aucune clé secrète écrite ici : à saisir ensuite dans .env si besoin.
set -e
cd "$(dirname "$0")/.."
sudo apt-get update -qq || true # un dépôt tiers de l'image peut être indisponible
sudo apt-get install -y -qq --no-install-recommends ffmpeg python3-venv fonts-dejavu-core >/dev/null
python3 -m venv .venv-analysis
.venv-analysis/bin/pip install -q -r analysis/requirements.txt
npm ci --no-audit --no-fund
if [ ! -f .env ]; then
  cp .env.example .env
  sed -i 's#^DATABASE_URL=.*#DATABASE_URL="postgresql://coachgg:coachgg@db:5432/coachgg"#' .env
fi
# Montage du récap : navigateur sans écran.
npx playwright install --with-deps chromium-headless-shell >/dev/null 2>&1 || echo "Navigateur du récap non installé."
echo "CoachGG installé."
