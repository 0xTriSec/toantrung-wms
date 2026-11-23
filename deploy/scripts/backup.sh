#!/usr/bin/env bash
# Backup PostgreSQL dinh ky - chay bang cron tren VPS, luu local + giu 7 ban.
# Cron hang ngay 2h sang: 0 2 * * * /opt/wms/deploy/scripts/backup.sh >>/var/log/wms_backup.log 2>&1
set -euo pipefail
APP_DIR="/opt/wms"
BACKUP_DIR="/var/backups/wms"
RETENTION=7
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
cd "$APP_DIR"
STAMP="$(date +%F_%H%M%S)"
FILE="$BACKUP_DIR/wms_$STAMP.sql.gz"
# Dung env san co trong container db (POSTGRES_USER/POSTGRES_DB tu .env),
# khong can source secret o host, tranh lo mat khau ra log.
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' | gzip > "$FILE"
chmod 600 "$FILE"
ls -1t "$BACKUP_DIR"/wms_*.sql.gz | tail -n +$((RETENTION + 1)) | xargs -r rm -f
echo "Backup OK: $FILE ($(du -h "$FILE" | cut -f1))"
echo "Khoi phuc thu (staging/DB khac, khong de production): gunzip -c $FILE | psql <DATABASE_URL staging>"
