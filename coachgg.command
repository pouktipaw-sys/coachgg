#!/bin/sh
# macOS : double-clique ce fichier pour lancer CoachGG. Linux : ./coachgg.command
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null 2>&1 || { echo "Node.js n'est pas installé : https://nodejs.org"; exit 1; }
exec node scripts/start.mjs
