#!/usr/bin/env bash
# À chaque démarrage du Codespace : dernière version de GitHub, base à jour, puis site (version de production) et
# tâches de fond. Les deux sont relancés s'ils s'arrêtent. Journaux : /tmp/coachgg-site.log et /tmp/coachgg-worker.log.
cd "$(dirname "$0")/.."
pkill -f coachgg-boucle 2>/dev/null; pkill -f "next-server" 2>/dev/null; pkill -f "src/worker/index.ts" 2>/dev/null

AVANT=$(git rev-parse HEAD 2>/dev/null)
git pull --ff-only --quiet 2>/dev/null || echo "Pas de mise à jour récupérée : version déjà présente."
if [ "$AVANT" != "$(git rev-parse HEAD 2>/dev/null)" ] && ! git diff --quiet "$AVANT" HEAD -- package-lock.json; then npm ci --no-audit --no-fund; fi

# Le nom du Codespace fixe l'adresse publique (liens, vérification de l'origine des formulaires).
if [ -n "$CODESPACE_NAME" ]; then
  sed -i "s#^APP_URL=.*#APP_URL=\"https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}\"#" .env
fi
for i in $(seq 1 30); do npx prisma migrate deploy >/tmp/coachgg-base.log 2>&1 && break; sleep 2; done

# Compilation seulement si le code a changé depuis la dernière.
VERSION=$(git rev-parse HEAD 2>/dev/null)
if [ ! -f .next/BUILD_ID ] || [ "$(cat .next/coachgg-version 2>/dev/null)" != "$VERSION" ]; then
  echo "Préparation du site (2 à 5 minutes)…"
  npx prisma generate >/dev/null && npm run build >/tmp/coachgg-build.log 2>&1 || { tail -30 /tmp/coachgg-build.log; echo "La préparation du site a échoué."; exit 1; }
  echo "$VERSION" > .next/coachgg-version
fi

boucle() { # $1 = commande npm, $2 = journal
  setsid nohup bash -c "while true; do npm run $1; sleep 3; done # coachgg-boucle" >"$2" 2>&1 </dev/null &
}
boucle start /tmp/coachgg-site.log
boucle worker /tmp/coachgg-worker.log
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:3000/ && break; sleep 1; done
curl -sf -o /dev/null http://localhost:3000/ && echo "CoachGG est prêt : onglet Ports → port 3000 → icône globe." || { tail -20 /tmp/coachgg-site.log; exit 1; }
