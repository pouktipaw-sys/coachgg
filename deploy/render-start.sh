#!/bin/sh
# Démarrage sur Render : migrations, worker en arrière-plan, puis le site.
# Le site démarre toujours : si la base ne répond pas, l'accueil s'affiche et la cause est écrite dans les logs.
cd "$(dirname "$0")/.." || exit 1
(
  n=1
  until npx prisma migrate deploy; do
    echo "[render] base indisponible ou migration en échec (essai $n) : vérifier coachgg-db et DATABASE_URL"
    n=$((n + 1))
    sleep 15
  done
  echo "[render] base à jour"
  while true; do
    npm run worker
    echo "[render] worker arrêté, relance dans 10 s"
    sleep 10
  done
) &
exec npx next start -H 0.0.0.0 -p "${PORT:-10000}"
