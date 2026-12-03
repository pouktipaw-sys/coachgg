#!/usr/bin/env bash
# À chaque démarrage du Codespace : base prête, puis site et tâches de fond en arrière-plan (journaux dans /tmp).
for i in $(seq 1 30); do npx prisma migrate deploy >/dev/null 2>&1 && break; sleep 2; done
pgrep -f "next dev" >/dev/null || nohup npm run dev > /tmp/coachgg-site.log 2>&1 &
pgrep -f "src/worker/index.ts" >/dev/null || nohup npm run worker > /tmp/coachgg-worker.log 2>&1 &
echo "Site en cours de démarrage : onglet Ports → port 3000 → ouvrir."
