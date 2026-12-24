# Deploy on one Google Cloud VM

One VM, one public origin, automatic HTTPS. Graders open `https://<ip-with-dots>.sslip.io`
(sslip.io is a free DNS name that points at the IP inside it, so `34.93.1.2` becomes `34.93.1.2.sslip.io`).
Caddy routes `/api` and `/ws` to the API, `/match` and `/play` to their zones, everything else to the shell.

## 1. Google Cloud (browser, once)
1. console.cloud.google.com: create a project, then Billing: link the free-trial billing account.
2. Compute Engine: enable the API when asked.
3. VPC network > IP addresses > Reserve external static address: name `krik-ip`, region `asia-south1`, type Regional, attached to none. Note the IP.
4. VM instances > Create instance:
   - Region `asia-south1` (Mumbai), machine type `e2-standard-2` (2 vCPU, 8 GB)
   - Boot disk: Ubuntu 24.04 LTS (x86/64), Balanced persistent disk, 50 GB
   - Networking > External IPv4 address: pick `krik-ip`
   - Firewall: tick Allow HTTP traffic and Allow HTTPS traffic
5. If the ticks are missing: VPC network > Firewall > Create rule, targets all instances, source `0.0.0.0/0`, protocols `tcp:80,443` and `udp:443` (HTTP/3).
6. Connect with the SSH button on the instance row (browser SSH needs no key setup).

## 2. On the VM
The app lives on the `feat/krikbuzz-live` branch; `main` does not contain it yet.
```sh
git clone https://github.com/naksh1414/krikkbuzz-live.git
cd krikkbuzz-live
git checkout feat/krikbuzz-live
bash deploy/bootstrap.sh        # docker, compose plugin, 2 GB swap
exit                            # log out, SSH back in (docker group)
cd krikkbuzz-live
bash deploy/gen-secrets.sh      # creates deploy/.env with random secrets
nano deploy/.env                # set SITE_ADDRESS and WS_ALLOWED_ORIGINS, paste GROQ/GEMINI/OPENROUTER keys
bash deploy/up.sh               # first build takes about 5-10 min
bash deploy/smoke.sh https://34.93.1.2.sslip.io
```
Keep `OVER_BREAK_MS=0` and `INNINGS_BREAK_MS=0`: the brief needs a ball at least every 3 s.
The API migrates and seeds on boot and the demo match starts by itself.
Admin login: the `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `deploy/.env` (`grep ADMIN deploy/.env`).

## Operate
All commands from the repo directory; `dc` is shorthand for `docker compose -f deploy/compose.prod.yml --env-file deploy/.env`.
- Logs: `dc logs -f --tail 100 api` (also `caddy`, `shell`, `match`, `play`, `postgres`)
- Status: `dc ps`
- Update: `bash deploy/up.sh` (it runs `git pull --ff-only` first)
- Rotate keys: edit `deploy/.env`, then `dc up -d api`. Changing `JWT_SECRET` logs everyone out.
- Backup: `bash deploy/backup.sh` writes `~/backups/krik-*.sql.gz`, keeps 7. Daily at 03:00: `crontab -e`, add
  `0 3 * * * bash $HOME/krikkbuzz-live/deploy/backup.sh >> $HOME/backups/cron.log 2>&1`
- Restore: `gunzip -c ~/backups/krik-XXXX.sql.gz | dc exec -T postgres psql -U krik -d krik` into an empty database; to start clean first run `dc down`, `docker volume rm krikbuzz_pgdata`, `dc up -d postgres`.

## Local test of this stack
Set `SITE_ADDRESS=:80`, `CADDY_HTTP_PORT=8088`, `CADDY_HTTPS_PORT=8443` in an env file and use `docker compose -p other -f deploy/compose.prod.yml --env-file <file> up -d --build`.

## Troubleshooting
| Symptom | Fix |
|---|---|
| Browser cannot connect, Caddy logs ACME timeouts | Port 80 or 443 blocked: recheck the firewall rule and the two Allow ticks |
| `too many certificates` / rate limit | Set `ACME_CA=https://acme-staging-v02.api.letsencrypt.org/directory` while testing (browser warns), remove it and `dc up -d caddy` when ready |
| Live score stuck, `/ws` 403 | `WS_ALLOWED_ORIGINS` must be exactly `https://<SITE_ADDRESS>`; fix and `dc up -d api` |
| 429 responses | Raise `API_IP_RATE_PER_MIN`, `AUTH_IP_RATE_PER_MIN`, `WS_MAX_PER_IP` in `deploy/.env`, `dc up -d api` |
| Build killed / `exit code 137` | Out of memory: check `free -h` shows 2 GB swap, rerun `bash deploy/up.sh` (images build one at a time) |
| `up.sh` waits forever | `dc ps` then `dc logs api`; a missing env value is named in the error |
| Site works by IP name only | A custom domain needs an A record to the static IP, then `SITE_ADDRESS=your.domain` |
