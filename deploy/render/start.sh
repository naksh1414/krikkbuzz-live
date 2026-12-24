#!/usr/bin/env bash
# One container, five processes. Any child exiting takes the container down so Render restarts it.
set -eu
: "${PORT:=10000}"
export PORT
pids=()
run() { # node heap MB, port, command...
  local heap=$1 port=$2; shift 2
  PORT=$port HOSTNAME=127.0.0.1 NODE_OPTIONS="--max-old-space-size=$heap" "$@" &
  pids+=($!)
}
stop() { kill "${pids[@]}" 2>/dev/null || true; wait 2>/dev/null || true; }
trap 'stop; exit 0' TERM INT

cd /srv/apps/api && run "${API_HEAP:-96}" 4000 node dist/src/server.js
for z in shell:3000 match:3001 play:3002; do
  cd "/srv/${z%%:*}/apps/${z%%:*}" && run "${NEXT_HEAP:-64}" "${z##*:}" node server.js
done
cd /srv && run 0 "$PORT" caddy run --config /srv/Caddyfile --adapter caddyfile

wait -n || true
echo "a child exited, stopping container" >&2
stop
exit 1
