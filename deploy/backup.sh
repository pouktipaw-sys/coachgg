#!/bin/sh
# Sauvegarde automatique de la base (service « backup » de docker-compose.yml, image postgres officielle).
# • Un export complet (pg_dump, format compressé) toutes les BACKUP_EVERY_HOURS heures (24 par défaut),
#   dans ./backups sur le serveur : coachgg-AAAAMMJJ-HHMM.dump
# • Exports de plus de BACKUP_KEEP_DAYS jours supprimés (14 par défaut), jamais le plus récent.
# • Copie hors du serveur : faite par le worker si un stockage externe est configuré (STORAGE_S3_*).
# Restauration : docs/DEPLOY.md, section « Sauvegardes ».
# BACKUP_ONCE=1 : un seul export puis arrêt (test, sauvegarde manuelle).
set -eu
DIR="${BACKUP_DIR:-/backups}"
EVERY="${BACKUP_EVERY_HOURS:-24}"
KEEP="${BACKUP_KEEP_DAYS:-14}"
mkdir -p "${DIR:?}"

backup() {
  name="coachgg-$(date -u +%Y%m%d-%H%M).dump"
  tmp="${DIR:?}/${name:?}.tmp"
  if pg_dump -h "${PGHOST:-db}" -U "${PGUSER:-coachgg}" -d "${PGDATABASE:-coachgg}" --format=custom --compress=6 --no-owner --file "$tmp"; then
    mv "$tmp" "${DIR:?}/${name:?}"
    echo "$(date -u '+%F %T') sauvegarde : $name ($(du -h "${DIR:?}/${name:?}" | cut -f1))"
  else
    rm -f -- "${DIR:?}/${name:?}.tmp"
    echo "$(date -u '+%F %T') ÉCHEC de la sauvegarde" >&2
    return 1
  fi
  # Rotation : exports plus anciens que KEEP jours (jamais celui qui vient d'être fait).
  find "${DIR:?}" -maxdepth 1 -name 'coachgg-*.dump' -type f -mtime +"$KEEP" ! -name "$name" -print -delete | sed 's/^/supprimé (ancien) : /'
}

if [ "${BACKUP_ONCE:-0}" = "1" ]; then
  backup
  exit $?
fi
# Premier export 2 minutes après le démarrage (base prête), puis à intervalle régulier.
sleep 120
while true; do
  backup || true
  sleep $((EVERY * 3600))
done
