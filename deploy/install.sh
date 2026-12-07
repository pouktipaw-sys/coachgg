#!/usr/bin/env bash
# Installation de CoachGG sur un serveur Ubuntu neuf (VPS OVH, Oracle Cloud, ou tout VPS Ubuntu 22.04/24.04, ARM ou x86).
# À lancer UNE fois, connecté au serveur :
#   curl -fsSL https://raw.githubusercontent.com/pouktipaw-sys/coachgg/claude/modest-feynman-vzjd9t/deploy/install.sh | bash
# Avec ton nom de domaine (enregistrement A déjà pointé vers l'IP du serveur, voir docs/DEPLOY.md) :
#   curl -fsSL https://raw.githubusercontent.com/pouktipaw-sys/coachgg/claude/modest-feynman-vzjd9t/deploy/install.sh | DOMAIN=coachgg.mondomaine.fr bash
# Relançable sans risque : ne remplace jamais un .env existant (relancé avec DOMAIN=…, il change seulement l'adresse du site).
set -euo pipefail

REPO="${REPO:-https://github.com/pouktipaw-sys/coachgg.git}"
BRANCH="${BRANCH:-claude/modest-feynman-vzjd9t}"
WANTED_DOMAIN="${DOMAIN:-}"
DIR="${DIR:-$HOME/coachgg}"

say() { printf '\n\033[1;34m▶ %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m⚠ %s\033[0m\n' "$*" >&2; }

server_ip() { curl -4 -fsS https://api.ipify.org || curl -4 -fsS https://ifconfig.me; }

# Ton domaine pointe-t-il bien vers CE serveur ? Sinon le certificat HTTPS ne peut pas être créé (et Let's Encrypt
# bloque après plusieurs échecs) : on reste alors sur l'adresse sslip.io, qui marche toujours.
domain_ok() {
  local d="$1" ip="$2" a aaaa
  a="$(getent ahostsv4 "$d" 2>/dev/null | awk '{print $1}' | sort -u | tr '\n' ' ')"
  if [ "${a% }" != "$ip" ]; then
    a="${a% }"; warn "$d pointe vers « ${a:-rien} » au lieu de $ip."
    warn "Dans l'espace client OVH : Noms de domaine → ton domaine → Zone DNS : un seul enregistrement A vers $ip"
    warn "(la propagation prend de quelques minutes à quelques heures ; relance ensuite ce script avec DOMAIN=$d)."
    return 1
  fi
  aaaa="$(getent ahostsv6 "$d" 2>/dev/null | awk '{print $1}' | grep -v '^::ffff:' | sort -u | tr '\n' ' ')"
  if [ -n "$aaaa" ] && ! ip -6 addr show scope global 2>/dev/null | grep -qF "${aaaa%% *}"; then
    warn "$d a aussi une adresse IPv6 ($aaaa) qui n'est pas ce serveur (souvent la page de parking OVH)."
    warn "Supprime cet enregistrement AAAA dans la Zone DNS OVH, sinon le HTTPS échoue pour une partie des visiteurs."
    return 1
  fi
}

pick_domain() {
  local ip; ip="$(server_ip)"
  if [ -n "$WANTED_DOMAIN" ] && domain_ok "$WANTED_DOMAIN" "$ip"; then echo "$WANTED_DOMAIN"; else echo "coachgg.${ip//./-}.sslip.io"; fi
}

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
  DOMAIN="$(pick_domain)"
  cat > .env <<EOF
# ─── Mise en ligne (créé par deploy/install.sh) ───
DOMAIN="$DOMAIN"
APP_URL="https://$DOMAIN"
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
FFMPEG_THREADS=2
ANALYSIS_AI_BUDGET_USD="1.5"
ANALYSIS_AI_MAX_MOMENTS="3"
EOF
  chmod 600 .env
  echo "Adresse du site : https://$DOMAIN"
else
  echo ".env déjà présent : conservé."
  CURRENT="$(grep -E '^DOMAIN=' .env | cut -d= -f2- | tr -d '"')"
  if [ -n "$WANTED_DOMAIN" ] && [ "$WANTED_DOMAIN" != "$CURRENT" ]; then
    if domain_ok "$WANTED_DOMAIN" "$(server_ip)"; then
      cp .env ".env.avant-$(date +%Y%m%d-%H%M%S)"
      sed -i -E "s|^DOMAIN=.*|DOMAIN=\"$WANTED_DOMAIN\"|; s|^APP_URL=.*|APP_URL=\"https://$WANTED_DOMAIN\"|; s|no-reply@$CURRENT|no-reply@$WANTED_DOMAIN|" .env
      echo "Adresse du site : $CURRENT → https://$WANTED_DOMAIN (ancien .env sauvegardé)"
    else
      warn "Adresse inchangée : https://$CURRENT"
    fi
  fi
fi

say "5/6 Construction et démarrage (5 à 15 minutes la première fois)"
$DOCKER compose up -d --build

say "6/6 Mise à jour automatique toutes les 5 minutes"
chmod +x deploy/auto-update.sh
LINE="*/5 * * * * $DIR/deploy/auto-update.sh >> $HOME/coachgg-update.log 2>&1"
( crontab -l 2>/dev/null | grep -v 'deploy/auto-update.sh' ; echo "$LINE" ) | crontab -
# cron tourne sans le groupe docker tant que la session n'est pas rouverte : sudo n'est pas nécessaire ensuite.

DOMAIN_NOW="$(grep -E '^DOMAIN=' .env | cut -d= -f2- | tr -d '"')"
printf '\n\033[1;32m✔ CoachGG est en ligne : https://%s\033[0m\n' "$DOMAIN_NOW"
echo "  (le certificat HTTPS peut prendre 1 minute à apparaître la première fois)"
echo "  Ajouter tes clés :  cd $DIR && nano .env && docker compose up -d"
echo "  Journal des mises à jour : tail -f ~/coachgg-update.log"
