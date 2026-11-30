#!/usr/bin/env bash
# Noćni backup baze ERVBLE (cron: 30 2 * * * bash /opt/ervbl/deploy/backup.sh).
# Pristup bazi iz posebnog fajla (ne dira postojeći ~/.my.cnf): /root/.my-ervbl.cnf
set -euo pipefail
DIR="${BACKUP_DIR:-/opt/ervbl-backup}"
BAZA="${DB_NAME:-almaks_erv_bla}"
CNF="${MYCNF:-/root/.my-ervbl.cnf}"
mkdir -p "$DIR"
DUMP=$(command -v mariadb-dump || command -v mysqldump)
"$DUMP" --defaults-extra-file="$CNF" --single-transaction "$BAZA" | gzip > "$DIR/erv-$(date +%F).sql.gz"
find "$DIR" -name 'erv-*.sql.gz' -mtime +30 -delete
