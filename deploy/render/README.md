# Deploy on Render (free plan works)

One Docker web service runs everything (api, match, play, shell, Caddy on `$PORT`) behind one URL, plus a Render Postgres. Config: `render.yaml` at the repo root.

## First deploy
1. Push the branch: `git push origin feat/krikbuzz-live`. Render needs the repo on GitHub or GitLab.
2. Render dashboard > **New > Blueprint** > pick the repo and branch. It reads `render.yaml` and proposes `krikbuzz-live` (web) and `krikbuzz-db` (Postgres).
   Manual alternative: New > Web Service > Docker, Dockerfile path `deploy/render/Dockerfile`, context `.`, health check `/api/health`, and add the env vars below; create a Postgres and paste its Internal Database URL into `DATABASE_URL`.
3. When asked for the `sync: false` values, fill `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY` (any may stay empty; empty providers are skipped). Leave `WS_ALLOWED_ORIGINS` blank for now. Set `ADMIN_EMAIL`.
4. Apply. First build takes about 5 to 8 min (three Next builds). Watch **Logs**: you want `api on :4000`, three `Ready in`, and a Caddy `serving initial configuration`.
5. Note the URL: `https://<name>.onrender.com`. Service > Environment > set `WS_ALLOWED_ORIGINS` to exactly that URL (https, no trailing slash, the final name Render gave you, which may carry a suffix if `krikbuzz-live` was taken). Save: Render redeploys.
6. Admin password: Environment tab, `ADMIN_PASSWORD` (generated). Never commit it.

## Verify
- Open `https://<name>.onrender.com/match/demo`: score updates every 3 s.
- `bash deploy/smoke.sh https://<name>.onrender.com` (needs curl and node 22+, or the `krikbuzz-api` image). All lines must PASS.

## Keep it awake
Free web services sleep after about 15 min without inbound traffic; the next request waits for a cold start. Create a free monitor at UptimeRobot (or cron-job.org): HTTP(s), URL `https://<name>.onrender.com/api/health`, every 5 min.
- Free plan gives 750 instance-hours a month: one always-on service uses about 720, so run only this one service in the workspace.
- Cold start: the process is ready about 2-3 s after the container starts (measured locally against an existing database); on Render add image pull and VM wake, typically 30-60 s (unmeasured).
- The **free Postgres expires 30 days after creation** (Render emails a warning). Then create a new free DB or upgrade it, and update `DATABASE_URL`.
- Simulator after a wake: each tick appends exactly one ball read from the DB (`latestState`), with no timestamps and no catch-up. While the service sleeps nothing is simulated, and after the wake balls, overs and innings continue from the last stored ball at one per 3 s. No gap, no burst. Open websocket clients reconnect and replay with `since`.

## Proxy and IP limits
Chain: client > Render edge > Caddy > api. Caddy trusts the edge and keeps `X-Forwarded-For`, then appends the edge address. The api reads `TRUST_PROXY_HOPS=2` (Caddy peer plus the edge entry) to land on the real client. Tested locally by sending a forged `X-Forwarded-For: <spoof>, <client>` through Caddy: with 1 hop everybody shared one bucket, with 2 hops each client got its own and the leftmost spoofed entry was ignored. The assumption that Render's edge appends exactly the client address is not verified on Render. If everyone gets 429 together, try `TRUST_PROXY_HOPS=3`; if the limits never trigger per user, try 1.

## Database SSL
`DATABASE_URL` from the blueprint is the **internal** URL (same region), which needs no SSL. For the external URL append `?sslmode=require`; if you get a certificate error use `?uselibpqcompat=true&sslmode=require`. `PGSSLMODE=require` also works (pg reads it); no code change needed.

## Memory
Idle about 150 MiB, 50 websocket clients for 2 min about 160 MiB (cgroup, including page cache), never near 512 MiB. Heap caps per process: api 96 MB, each Next 64 MB (`API_HEAP` / `NEXT_HEAP` env override).

## Troubleshooting
| Symptom | Cause / fix |
|---|---|
| Deploy loops, logs end with `Out of memory` / exit 137 | Over 512 MB. Upgrade the service to Starter (paid) and raise `API_HEAP` / `NEXT_HEAP` if wanted |
| Browser websocket fails, api answers 403 | `WS_ALLOWED_ORIGINS` is not exactly `https://<name>.onrender.com` |
| 429 for everyone | wrong `TRUST_PROXY_HOPS`, or raise `API_IP_RATE_PER_MIN` / `WS_MAX_PER_IP` |
| `no pg_hba.conf entry` / `SSL required` | external DB URL: add `?sslmode=require` (see above), or use the internal URL in the same region |
| `missing env ...` and the service exits at boot | a required var is empty (`ADMIN_EMAIL`, secrets); production needs `ADMIN_PASSWORD` at least 16 chars |
| First request takes 30-60 s | service was asleep; set up the pinger |
| Everything fails after 30 days | free Postgres expired |
| Health check fails during deploy | DB unreachable (different region than the service) or api crashed; read logs |
