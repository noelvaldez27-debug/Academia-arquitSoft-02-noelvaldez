#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

if [ "$#" -ne 1 ]; then echo "Uso: sudo $0 <bucket-s3>" >&2; exit 64; fi
BUCKET="$1"
ROOT=/opt/evalua-net/current
ENV_FILE=/etc/evalua-net/.env
DEST=/var/backups/evalua-net
cd "$ROOT"
[ -r "$ENV_FILE" ] || { echo 'Falta el archivo de entorno protegido.' >&2; exit 1; }
mkdir -p "$DEST"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
FILE="$DEST/evalua-net-$STAMP.dump"
compose() { docker compose --env-file "$ENV_FILE" -f docker-compose.aws.yml "$@"; }

compose exec -T postgres sh -ec 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl' >"$FILE"
[ -s "$FILE" ]
pg_restore --list "$FILE" >/dev/null
HASH=$(sha256sum "$FILE" | awk '{print $1}')
printf '%s  %s\n' "$HASH" "$(basename "$FILE")" >"$FILE.sha256"
aws s3 cp "$FILE" "s3://$BUCKET/backups/$(basename "$FILE")" --sse AES256
aws s3 cp "$FILE.sha256" "s3://$BUCKET/backups/$(basename "$FILE").sha256" --sse AES256
aws s3api head-object --bucket "$BUCKET" --key "backups/$(basename "$FILE")" --query ContentLength --output text | awk '$1 > 0 {ok=1} END {exit !ok}'
echo "BACKUP_OK name=$(basename "$FILE") sha256=$HASH local=$FILE s3=s3://$BUCKET/backups/$(basename "$FILE")"
