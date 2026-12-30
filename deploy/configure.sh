#!/usr/bin/env bash
# Réglages du site, question par question (mentions légales, emails, clé Riot, clé Anthropic, administrateur). Relançable à volonté :
#   ~/coachgg/deploy/configure.sh
# Entrée vide = valeur actuelle gardée. Rien n'est envoyé ailleurs que dans ~/coachgg/.env, sur ce serveur.
set -euo pipefail
cd "$(dirname "$0")/.."
ENV_FILE="${ENV_FILE:-.env}"
[ -f "$ENV_FILE" ] || { echo "Pas de $ENV_FILE : lance d'abord deploy/install.sh"; exit 1; }
DOCKER="docker"; docker info >/dev/null 2>&1 || DOCKER="sudo docker"

get() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- | sed -E "s/^['\"]//; s/['\"]\$//" || true; }
# Entre apostrophes : ni Docker ni le shell n'interprètent alors les caractères spéciaux d'un mot de passe.
put() {
  local tmp; tmp="$(mktemp "$ENV_FILE.XXXXXX")"
  grep -vE "^$1=" "$ENV_FILE" > "$tmp" || true
  printf "%s='%s'\n" "$1" "$2" >> "$tmp"
  chmod 600 "$tmp"; mv "$tmp" "$ENV_FILE"
}
ask() { # nom, question, [secret]
  local cur v; cur="$(get "$1")"
  if [ "${3:-}" = secret ]; then
    read -rsp "$2$([ -n "$cur" ] && echo ' [déjà réglé]') : " v; echo
  else read -rp "$2$([ -n "$cur" ] && echo " [$cur]") : " v; fi
  v="$(printf '%s' "$v" | tr -d '\r')"
  case "$v" in *"'"*) echo "  Les apostrophes droites ne sont pas acceptées ici : écris ’ à la place."; ask "$@"; return;; esac
  if [ -n "$v" ]; then put "$1" "$v"; fi
}
urlenc() { python3 -c 'import sys,urllib.parse; print(urllib.parse.quote(sys.stdin.read().strip(), safe=""))'; }

echo; echo "── 1. Mentions légales (obligatoires, affichées sur le site) ──"
ask LEGAL_PUBLISHER "Nom de l'éditeur (toi ou ta société)"
ask LEGAL_STATUS "Statut (ex. particulier, site non commercial)"
ask LEGAL_ADDRESS "Adresse postale"
ask LEGAL_EMAIL "Email de contact public"

echo; echo "── 2. Emails du site (confirmation d'adresse, mot de passe oublié) ──"
echo "Gmail : crée un « mot de passe d'application » (Compte Google → Sécurité → Validation en deux étapes)."
read -rp "Adresse qui envoie les emails (vide : ne rien changer) : " MAIL
if [ -n "$MAIL" ]; then
  case "$MAIL" in *@gmail.com) H="smtp.gmail.com";; *) read -rp "Serveur SMTP (ex. ssl0.ovh.net) : " H;; esac
  read -rp "Identifiant SMTP [$MAIL] : " LOGIN; LOGIN="${LOGIN:-$MAIL}"
  read -rsp "Mot de passe SMTP (rien ne s'affiche) : " P; echo
  [ "$H" = smtp.gmail.com ] && P="${P// /}"
  put SMTP_URL "smtps://$(printf '%s' "$LOGIN" | urlenc):$(printf '%s' "$P" | urlenc)@$H:465"
  put MAIL_FROM "CoachGG <$MAIL>"
fi

echo; echo "── 3. Riot Games ──"
ask RIOT_API_KEY "Clé Riot (rien ne s'affiche)" secret
ask RIOT_VERIFICATION_CODE "Code de vérification du site donné par Riot (riot.txt)"

echo; echo "── 4. Coach IA (facultatif) ──"
echo "Payant : chaque analyse consomme le crédit de ton compte Anthropic. Fixe d'abord une limite de dépense"
echo "dans la console Anthropic. Sans clé, le site marche avec ses propres règles d'analyse."
ask ANTHROPIC_API_KEY "Clé Anthropic (rien ne s'affiche, vide : passer)" secret

echo; echo "── Application des réglages ──"
if [ -z "$(get VAPID_PUBLIC_KEY)" ]; then # notifications sur téléphone : clés créées une seule fois
  K="$($DOCKER compose run --rm --no-deps -T web node -e 'const k=require("web-push").generateVAPIDKeys();console.log(k.publicKey+" "+k.privateKey)' 2>/dev/null | tail -1 || true)"
  if [ "$(echo "$K" | wc -w)" = 2 ]; then
    put VAPID_PUBLIC_KEY "${K% *}"; put VAPID_PRIVATE_KEY "${K#* }"
    put VAPID_SUBJECT "$(get APP_URL)"
  fi
fi
$DOCKER compose up -d --wait web || { echo "Le site ne redémarre pas : $DOCKER compose logs web"; exit 1; }
$DOCKER compose up -d

if [ -n "$(get SMTP_URL)" ]; then
  read -rp "Envoyer un email de test à (vide : non) : " T
  [ -n "$T" ] && { $DOCKER compose exec -T web npm run -s mail:test -- "$T" || true; }
fi
echo; echo "Crée ton compte sur $(get APP_URL)/register, puis :"
read -rp "Email de ton compte, pour te passer administrateur (vide : plus tard) : " A
[ -n "$A" ] && { $DOCKER compose exec -T web npm run -s admin:promote -- "$A" || echo "Compte introuvable : crée-le puis relance ce script."; }
echo "✔ Terminé : $(get APP_URL)"
