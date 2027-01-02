#!/usr/bin/env bash
# Installation de CoachGG sur un serveur Ubuntu neuf (VPS OVH, Oracle Cloud, ou tout VPS Ubuntu 22.04/24.04, ARM ou x86).
# À lancer UNE fois, connecté au serveur :
#   curl -fsSL https://raw.githubusercontent.com/pouktipaw-sys/coachgg/claude/exciting-brahmagupta-snpwg2/deploy/install.sh | bash
# Avec ton propre domaine (DNS déjà pointé vers le serveur, www compris) : … | DOMAIN=coachgg.fr bash
# Relançable sans risque : ne remplace jamais un .env existant.
set -euo pipefail

REPO="${REPO:-https://github.com/pouktipaw-sys/coachgg.git}"
BRANCH="${BRANCH:-claude/exciting-brahmagupta-snpwg2}"
DIR="${DIR:-$HOME/coachgg}"

say() { printf '\n\033[1;34m▶ %s\033[0m\n' "$*"; }

say "1/6 Docker et Git"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo apt-get install -y -qq git cron >/dev/null
sudo usermod -aG docker "$USER" || true
DOCKER="docker"; docker info >/dev/null 2>&1 || DOCKER="sudo docker"

say "2/6 Ouverture des ports 80 et 443 (pare-feu du serveur) + mémoire d'appoint"
# Certaines images (Oracle) bloquent tout sauf SSH ; sur OVH tout est ouvert : la règle ne gêne pas.
for p in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null || sudo iptables -I INPUT 1 -p tcp --dport "$p" -j ACCEPT
done
if command -v ufw >/dev/null && sudo ufw status 2>/dev/null | grep -q "Status: active"; then
  sudo ufw allow 80/tcp >/dev/null; sudo ufw allow 443/tcp >/dev/null
fi
if command -v netfilter-persistent >/dev/null; then sudo netfilter-persistent save >/dev/null 2>&1 || true; else
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq iptables-persistent >/dev/null && sudo netfilter-persistent save >/dev/null 2>&1 || true
fi
# Fichier d'échange de 4 Go si le serveur n'en a pas : évite les plantages pendant la construction (petits VPS).
if [ -z "$(swapon --show --noheadings 2>/dev/null)" ] && [ ! -f /swapfile ]; then
  sudo fallocate -l 4G /swapfile 2>/dev/null || sudo dd if=/dev/zero of=/swapfile bs=1M count=4096 status=none
  sudo chmod 600 /swapfile && sudo mkswap /swapfile >/dev/null && sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

say "3/6 Code de CoachGG ($BRANCH)"
if [ ! -d "$DIR/.git" ]; then git clone -q --branch "$BRANCH" "$REPO" "$DIR"; fi
cd "$DIR"
git fetch -q origin "$BRANCH" && git checkout -q "$BRANCH" && git reset -q --hard "origin/$BRANCH"

say "4/6 Fichier de configuration (.env)"
if [ ! -f .env ]; then
  if [ -n "${DOMAIN:-}" ]; then
    WWW_REDIRECT="on"   # domaine personnel : www.<domaine> renvoie vers <domaine>
  else
    IP="$(curl -fsS https://api.ipify.org || curl -fsS https://ifconfig.me)"
    DOMAIN="coachgg.${IP//./-}.sslip.io"
    WWW_REDIRECT="off"
  fi
  # Vidéos : 60 % du disque au plus ; au-delà, les plus anciennes sont retirées (leurs analyses restent).
  KEEP_BYTES=$(( $(df -B1 --output=size "$DIR" | tail -1 | tr -d " ") * 60 / 100 ))
  cat > .env <<EOF
# ─── Mise en ligne (créé par deploy/install.sh) ───
DOMAIN="$DOMAIN"
APP_URL="https://$DOMAIN"
WWW_REDIRECT="$WWW_REDIRECT"
DEPLOY_BRANCH="$BRANCH"
DB_PASSWORD="$(openssl rand -hex 24)"

# ─── Clés (à remplir : nano .env, puis docker compose up -d) ───
RIOT_API_KEY=""
ANTHROPIC_API_KEY=""
SMTP_URL=""
MAIL_FROM="CoachGG <no-reply@$DOMAIN>"

# ─── Limites (à adapter à la taille du disque : df -h /) ───
MAX_UPLOAD_BYTES=4294967296
USER_STORAGE_QUOTA_BYTES=5368709120
STORAGE_KEEP_BYTES=$KEEP_BYTES
FFMPEG_THREADS=2
ANALYSIS_AI_BUDGET_USD="1.5"
COACH_MONTHLY_BUDGET_USD="1"
ANALYSIS_AI_MAX_MOMENTS="3"
EOF
  chmod 600 .env
  echo "Adresse du site : https://$DOMAIN"
else
  echo ".env déjà présent : conservé."
fi

say "5/6 Construction et démarrage (5 à 15 minutes la première fois)"
$DOCKER compose up -d --build

say "6/6 Mise à jour automatique toutes les 5 minutes"
chmod +x deploy/auto-update.sh deploy/configure.sh
LINE="*/5 * * * * $DIR/deploy/auto-update.sh >> $HOME/coachgg-update.log 2>&1"
# « || true » : sur un serveur neuf la liste est vide, et grep renverrait une erreur qui arrêterait le script (set -e).
( { crontab -l 2>/dev/null | grep -v 'deploy/auto-update.sh' || true; } ; echo "$LINE" ) | crontab -
# cron tourne sans le groupe docker tant que la session n'est pas rouverte : sudo n'est pas nécessaire ensuite.

DOMAIN_NOW="$(grep -E '^DOMAIN=' .env | cut -d= -f2- | tr -d '"')"
printf '\n\033[1;32m✔ CoachGG est en ligne : https://%s\033[0m\n' "$DOMAIN_NOW"
echo "  (le certificat HTTPS peut prendre 1 minute à apparaître la première fois)"
echo "  Réglages (clé Riot, emails, mentions légales) : $DIR/deploy/configure.sh"
echo "  Journal des mises à jour : tail -f ~/coachgg-update.log"
# Réglages tout de suite si quelqu'un est devant l'écran (« curl … | bash » occupe l'entrée standard : on lit le terminal).
if [ -z "${NO_CONFIGURE:-}" ] && (: < /dev/tty) 2>/dev/null; then ./deploy/configure.sh < /dev/tty; fi
