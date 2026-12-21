# Deploy (single VPS, Docker Compose + Caddy)

One origin: `/api`, `/ws` -> api; `/match`, `/play` -> zones; the rest -> shell. Caddy gets the TLS certificate automatically.

## Fresh VPS
Point a DNS A record for your domain at the VPS first (ports 80, 443 open).
```sh
curl -fsSL https://get.docker.com | sh
git clone <repo-url> krikbuzz-live && cd krikbuzz-live/deploy
cp .env.example .env && nano .env        # set every value
docker compose -f compose.prod.yml up -d --build
curl https://$DOMAIN/api/health          # {"status":"ok"}
```
Pull prebuilt images instead of building: set `IMAGE_PREFIX`/`TAG` in `.env`, then `docker compose -f compose.prod.yml pull && docker compose -f compose.prod.yml up -d`. Private GHCR needs `docker login ghcr.io` first.

## Env
| Var | Meaning |
|---|---|
| DOMAIN | public hostname for Caddy/HTTPS |
| POSTGRES_PASSWORD | db password; must match DATABASE_URL |
| DATABASE_URL | `postgres://krik:<pw>@postgres:5432/krik` |
| JWT_SECRET | long random string |
| ADMIN_EMAIL / ADMIN_PASSWORD | seeded admin account |
| LLM_PROVIDER | default `groq` |
| GROQ_API_KEY | LLM key; empty = AI falls back |
| TICK_MS | demo ball interval, default 3000 |
| IMAGE_PREFIX / TAG | image source and version |

## CI/CD
`ci.yml`: typecheck, lint, tests (Postgres service), build, image builds. `deploy.yml` (tag `v*` or manual): push images to GHCR, SSH in, `pull && up -d`, poll `/api/health`.
Repo secrets: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_PATH` (the `deploy/` dir on the VPS, holding `.env` and `compose.prod.yml`).

## Rollback
Set `TAG=<previous tag>` in `.env`, then `docker compose -f compose.prod.yml pull && docker compose -f compose.prod.yml up -d`. Schema migrations are `IF NOT EXISTS` only, so older images keep working.

## Scale api to 2 instances (later)
Not safe yet: the ws hub and simulator are in-process, so a second api would miss balls broadcast by the first and double-run the simulator. First add Redis pub/sub: publish each inserted ball, every instance subscribes and fans out to its own sockets; elect one simulator (Postgres advisory lock). Then `docker compose up -d --scale api=2` (Caddy resolves `api` round-robin; no sticky sessions needed because clients replay with `since`).
