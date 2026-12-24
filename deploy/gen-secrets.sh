#!/usr/bin/env bash
# Creates deploy/.env from the example with random secrets. Never overwrites.
set -euo pipefail
cd "$(dirname "$0")"
[ -e .env ] && { echo "deploy/.env exists, not touching it"; exit 0; }
umask 077
rnd() { openssl rand -hex "$1"; }
sed -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(rnd 16)|" \
    -e "s|^JWT_SECRET=.*|JWT_SECRET=$(rnd 32)|" \
    -e "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=$(rnd 12)|" .env.example > .env
chmod 600 .env
echo "created deploy/.env (mode 600)"
echo "admin email: $(grep ^ADMIN_EMAIL= .env | cut -d= -f2)"
echo "admin password: stored in deploy/.env as ADMIN_PASSWORD"
