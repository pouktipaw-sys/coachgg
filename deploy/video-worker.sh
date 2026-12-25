#!/bin/bash
# Machine temporaire (Vercel Sandbox) : installe FFmpeg, OpenCV et le strict nécessaire de Node, traite les vidéos en
# attente, puis demande au site d'éteindre la machine pour ne pas consommer le quota gratuit.
finish() {
  curl -sS -m 60 --retry 3 -X POST "$APP_URL/api/internal/video-done" -H 'content-type: application/json' \
    -d "{\"name\":\"$MACHINE_NAME\",\"sig\":\"$MACHINE_SIG\"}"
}
trap finish EXIT
set -e
( sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends ffmpeg fonts-dejavu-core ) >/tmp/apt.log 2>&1 &
APT=$!
( uv venv -q .venv-analysis && uv pip install -q -p .venv-analysis/bin/python -r analysis/requirements.txt ) &
PY=$!
# Le site lui-même (Next.js, React…) ne sert pas ici : dépendances retirées avant l'installation (versions du lockfile).
node -e '
const fs = require("fs"), p = JSON.parse(fs.readFileSync("package.json", "utf8"));
for (const d of ["next", "@vercel/sandbox", "mediabunny"]) delete p.dependencies[d];
p.dependencies.tsx = p.devDependencies.tsx; p.dependencies.prisma = p.devDependencies.prisma;
p.devDependencies = {}; delete p.scripts.postinstall;
fs.writeFileSync("package.json", JSON.stringify(p));'
npm install --no-audit --no-fund --loglevel=error
npx prisma generate >/dev/null
wait $PY
wait $APT
echo "[video] prêt en ${SECONDS} s"
# Montage des clips et du récap : Chromium est nécessaire ; sans lui, ancien rendu Python.
npx playwright-core install --with-deps chromium-headless-shell >/tmp/chromium.log 2>&1 || export MONTAGE_ENGINE=classic
npx tsx src/worker/video.ts
