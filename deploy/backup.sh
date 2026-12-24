#!/usr/bin/env bash
# gzip pg_dump into ~/backups, keep the newest 7
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p ~/backups
f=~/backups/krik-$(date +%Y%m%d-%H%M%S).sql.gz
docker compose -f deploy/compose.prod.yml --env-file deploy/.env exec -T postgres pg_dump -U krik krik | gzip > "$f"
ls -1t ~/backups/krik-*.sql.gz | tail -n +8 | xargs -r rm --
echo "$f"
