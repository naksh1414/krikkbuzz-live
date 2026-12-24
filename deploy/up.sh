#!/usr/bin/env bash
# Pull, build, start, wait for health. Run from anywhere.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f deploy/.env ] || { echo "run deploy/gen-secrets.sh first"; exit 1; }
git pull --ff-only
# one image at a time: parallel next builds exhaust 8 GB
export COMPOSE_PARALLEL_LIMIT=1
dc() { docker compose -f deploy/compose.prod.yml --env-file deploy/.env "$@"; }
dc up -d --build
for _ in $(seq 60); do
  [ -z "$(dc ps --format '{{.Health}}' | grep -v '^healthy$' || true)" ] && break
  sleep 5
done
dc ps
site=$(grep ^SITE_ADDRESS= deploy/.env | cut -d= -f2)
echo "site:   https://$site"
echo "health: https://$site/api/health"
echo "smoke:  bash deploy/smoke.sh https://$site"
