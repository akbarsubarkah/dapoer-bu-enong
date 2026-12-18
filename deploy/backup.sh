#!/usr/bin/env bash
# Backup harian PostgreSQL + unggahan (jalankan via cron di server produksi).
# Contoh crontab (02:30 WIB setiap hari):
#   30 2 * * * /opt/dapoer-bu-enong/deploy/backup.sh >> /var/log/dbe-backup.log 2>&1
set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-/opt/dapoer-bu-enong}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/dapoer-bu-enong}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"

mkdir -p "$BACKUP_DIR"
cd "$PROJECT_DIR"

# 1) Dump database dari container postgres compose
docker compose exec -T db pg_dump -U "${POSTGRES_USER:-dapoer}" -d "${POSTGRES_DB:-dapoer_bu_enong}" --clean --if-exists   | gzip > "$BACKUP_DIR/db-$STAMP.sql.gz"

# 2) Arsipkan berkas unggahan (volume uploads)
docker run --rm -v dapoer-bu-enong_uploads:/data -v "$BACKUP_DIR":/backup alpine   tar czf "/backup/uploads-$STAMP.tar.gz" -C /data . 2>/dev/null || true

# 3) Hapus backup lebih lama dari RETENTION_DAYS
find "$BACKUP_DIR" -type f -name '*.gz' -mtime +"$RETENTION_DAYS" -delete

echo "[$(date -Is)] Backup selesai: $BACKUP_DIR/db-$STAMP.sql.gz"
