#!/usr/bin/env bash
# Nightly Postgres backup — see docs/deploy/DEPLOY.md §7 for the full backup
# strategy this is one half of (the other half is enabling scheduled disk
# snapshots on the VPS provider, which this script can't do for you).
# Intended to run from cron on the HOST, not inside a container, so it
# keeps working across `docker compose down`/restarts:
#   0 3 * * * bridgeguru /home/bridgeguru/app/src/web/deploy/backup.sh >> /var/log/bridgeguru-backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."

STAMP=$(date +%Y%m%d-%H%M%S)
BACKUP_DIR="${BRIDGEGURU_BACKUP_DIR:-$HOME/backups}"
OUT="$BACKUP_DIR/bridgeguru-${STAMP}.sql.gz"
mkdir -p "$BACKUP_DIR"

docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U bridgeguru bridgeguru | gzip > "$OUT"

echo "Backed up to $OUT"

# Keep 14 days of local copies — local disk alone is not a real backup
# strategy (see the off-box step below), just a fast local restore path.
find "$BACKUP_DIR" -name 'bridgeguru-*.sql.gz' -mtime +14 -delete

# Ship a copy off the box — pick one and configure it (`rclone config`
# supports S3, Backblaze B2, and most other object storage) before relying
# on this backup strategy for real. Uncomment once configured:
# rclone copy "$OUT" remote:bridgeguru-backups/
