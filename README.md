# Krikbuzz Live

Real-time cricket match centre: ball-by-ball feed, live scorecards, fan predictions and chat, and an AI that comments on every ball and answers questions grounded in the stored match data.

## What I built (3 lines)

1. A Node + TypeScript API (Express, `ws`, Postgres) that serves a sequenced ball feed over REST and WebSocket, with replay on reconnect, a correct scorecard, predictions with a leaderboard, rate-limited and moderated chat, and four always-live simulated matches.
2. Three Next.js apps stitched into one origin (home, match centre, predictions) with a shared design system and WebSocket client, installable as a PWA.
3. An AI layer behind a provider interface (Groq, Gemini and OpenRouter in a fallback chain) that writes async commentary, over summaries and innings summaries, and answers "Ask the match" only from numbers it can verify.

Live: https://krikbuzz-live-kia0.onrender.com (demo match id: `demo`)

## Contents

- [Features](#features)
- [Repository layout](#repository-layout)
- [Run it locally](#run-it-locally)
- [Test logins](#test-logins)
- [Feature status](#feature-status)
- [AI usage log](#ai-usage-log)
- [Admin dashboard](#admin-dashboard)
- [API contract](#api-contract)
- [Configuration](#configuration)
- [Tests](#tests)
- [Deploy](#deploy)
- [Walkthrough answers](#walkthrough-answers)
- [Known limits](#known-limits)

Design and internals: [ARCHITECTURE.md](ARCHITECTURE.md). Visual system: [docs/design/DESIGN.md](docs/design/DESIGN.md).

## Features

| Area | What it does |
| --- | --- |
| Auth and roles | Signup and login return `{token, user}`; Bearer JWT; roles `fan` and `admin`; admin-only simulate. |
| Live feed | Per-match sequence (`seq`) that only increases; scorecard counts legal balls only; replay with `since`. |
| Realtime | One hub fans each ball out to every socket in milliseconds; reconnect with `since=<lastSeq>` replays missed balls with no gaps or duplicates. |
| Predictions | Pick `0-5`, `6-10` or `11+` runs for an upcoming over; locks when the over starts; 10 points exact, 3 adjacent; one per fan per over; leaderboard. |
| Chat | 5 messages per 10 s per user; blocklist plus AI moderation, abusive text gets HTTP 422. |
| AI | Commentary on every ball (templates for routine balls, AI for wickets, fours and sixes), over summaries, innings summaries, and Ask the match with a grounding check. |
| Matches | `demo` plus three more live matches, five completed matches with full scorecards and squads, search, and live-score polling on the home page. |
| Product quality | Responsive light theme, loading, empty and error states, keyboard and screen-reader support, reduced-motion support, celebrations for sixes, fours and wickets, offline scorecard via a service worker. |
| Hardening | Idempotency keys on mutations, per-user and per-IP rate limits, WebSocket origin check and connection caps, security headers. |

## Repository layout

```
apps/api        Express + ws API, simulator, AI, Postgres access
apps/shell      Next.js home zone (/) and reverse proxy for the other zones
apps/match      Next.js match centre zone (/match)
apps/play       Next.js predictions zone (/play)
packages/shared Typed API client, WebSocket client with replay, scorecard helpers
packages/design Design tokens and base styles
qa              Contract, security and load tests that run against any base URL
deploy          Single-VM production stack (Docker, Caddy) and runbook
deploy/render   One-container Render deployment
```

## Run it locally

Needs Node 22+, pnpm 10 and Docker.

```bash
pnpm install
docker compose up -d postgres            # Postgres on localhost:5433
cp apps/api/.env.example apps/api/.env   # placeholders only; fill in JWT_SECRET and the admin credentials
pnpm -F api dev                          # API on :4000 (migrates and seeds on boot)
pnpm -F shell dev                        # home on :3000, proxies /api /ws /match /play
pnpm -F match dev                        # :3001
pnpm -F play dev                         # :3002
```

Open http://localhost:3000. Without any AI key the app still runs and uses template commentary.

## Test logins

| Role | Email | Password |
| --- | --- | --- |
| Fan | any new address, use Sign up on the site | choose one (8+ characters) |
| Admin | `admin@krikbuzz.live` | `dWbfEdaFGxGK6Uie` |

These are demo credentials for this assessment deployment only. The admin account is created from the `ADMIN_EMAIL` and `ADMIN_PASSWORD` environment variables on first boot (an existing email is never changed). The admin can call `POST /api/matches/:id/simulate`; fans get 403.

## Feature status

| Item | Status |
| --- | --- |
| M1 Auth and roles | Done |
| M2 Sequenced feed, correct scorecard | Done |
| M3 Realtime fan-out and replay on reconnect | Done (50-client load test and reconnect test pass) |
| M4 Predictions and leaderboard | Done |
| M5 Chat with rate limit and moderation (422) | Done |
| M6 AI commentary and Ask the match | Done; free-tier quotas can fall back to templates or a "busy" reply |
| M7 Product quality (responsive, states, accessibility) | Done |
| G2 AI innings summary | Done |
| PWA offline scorecard | Done (verified on a production build, not under the dev server) |
| Wicket alert | Browser notification only, no true web push |
| G1 Redis scale-out | Not built, see ARCHITECTURE.md |
| Voice Ask | Removed on purpose |

## AI usage log

**In the product (runtime)**

| Feature | Provider | Guard |
| --- | --- | --- |
| Ball commentary (wickets, fours, sixes) | Groq, then Gemini, then OpenRouter | Numbers must match the ball row, else a template is used |
| Over and innings summaries | Same chain | Numbers must exist in the stored data, else a template |
| Ask the match | Same chain | Answers only from a server-built stats JSON; every number checked; fixed refusal otherwise |
| Chat moderation | Same chain, only for borderline text | Blocklist decides first and decides alone if no provider answers |

No prompt contains personal data; user emails and tokens are never sent to a provider.

**During development**

AI coding assistants helped with planning, implementation, tests, design review and writing. Everything they produced was read, run and tested before it was committed: unit and contract tests, a 66-test black-box QA suite, load tests, and manual browser checks. Places where AI output was wrong and had to be fixed included a retired model name that silently disabled the AI stage, a moderation blocklist that missed inflected words, a WebSocket origin check that broke behind a proxy, and a rate limit tuned too tight for a test client behind one IP.

## Admin dashboard

Log in as the admin and open `/admin` (an Admin link appears in the nav for admins only; fans see an admins-only notice and the page is not indexed). It refreshes every 5 seconds from one admin-only request, pauses while the tab is hidden and backs off when refreshes fail.

- **System**: uptime, memory, event-loop lag, database round trip, WebSocket clients, row totals.
- **Live matches**: score, ball sequence, cycle, archived cycles, last ball age (a stale warning on demo after 10 s) and clients per match.
- **AI providers and credits**: per provider, whether a key is set (never the key), model, circuit state, our per-minute and per-day request budget, calls, failures, 429s, timeouts and latency, plus the last rate-limit headers the provider sent.
- **Fallbacks and grounding**: how often each feature used its template or rejected an answer whose numbers were not in the data.
- **Activity**: recent signups (emails masked), blocked chat attempts, predictions per minute, recent 429 and 5xx responses.

About credits: Groq and Gemini free tiers have no balance API, so their numbers are our own budget counters, kept in memory since the API started. Only OpenRouter reports real credit (remaining, limit, usage), read from its key-info endpoint and cached for 60 seconds. Every figure on the page says whether it is counted here or provider reported.

Endpoints: `GET /api/admin/overview`, `/api/admin/ai`, `/api/admin/activity?limit=50` and `/api/admin/dashboard` (all three in one response); admin only, 401 without a token, 403 for fans.

## API contract

| Method and path | Notes |
| --- | --- |
| `GET /api/health` | `{"status":"ok"}` |
| `POST /api/auth/signup`, `POST /api/auth/login` | `{token, user}` |
| `GET /api/matches` | List with live score, status and result |
| `GET /api/matches/:id` | Teams, squads, innings |
| `GET /api/matches/:id/balls?since=<seq>` | `{balls:[...]}` in `seq` order |
| `GET /api/matches/:id/scorecard` | Batting, bowling, extras, fall of wickets per innings |
| `WS /ws?matchId=<id>&since=<seq>` | `ball` messages with an increasing integer `seq`, plus `commentary`, `chat`, `leaderboard`, `over_break`, `over_summary` |
| `POST /api/matches/:id/predictions` | `{innings, over, bucket}` |
| `GET /api/matches/:id/leaderboard` | Ranked fans |
| `POST /api/matches/:id/chat` | `{text}`; 429 when limited, 422 when moderated |
| `POST /api/matches/:id/ask` | `{question}` returns `{answer}` |
| `POST /api/matches/:id/simulate` | Admin only, fast-forwards the simulator |

Mutations accept an optional `Idempotency-Key` header. Every 429 carries `Retry-After`.

## Configuration

Names only, see the `.env.example` files for the placeholders.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Core |
| `LLM_PROVIDER` | Comma list in priority order: `groq,gemini,openrouter` |
| `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY` | A provider without a key is skipped |
| `TICK_MS` | Delay between simulated balls (default 3000) |
| `OVER_BREAK_MS`, `INNINGS_BREAK_MS` | Pause for `demo` only. Keep at 0: the brief needs a ball at least every 3 s |
| `LIVE_BREAK_MS` | Pause between overs on the other live matches (default 30000) |
| `WS_ALLOWED_ORIGINS` | Public origin(s) allowed to open the WebSocket |
| `TRUST_PROXY_HOPS` | Proxy hops in front of the API, for correct per-IP limits |

## Tests

```bash
DATABASE_URL=postgres://krik:krik@localhost:5433/krik_test NODE_ENV=test pnpm -F api test
pnpm -F @krik/shared test && pnpm -F match test && pnpm -F shell test
pnpm -F api exec tsc --noEmit
```

`qa/` holds black-box contract and security tests plus load scripts and refuses a non-local `BASE_URL` unless `QA_ALLOW_REMOTE=1`:

```bash
cd qa && pnpm test                   # against http://localhost:4000
pnpm tsx load/ws-load.ts             # 50 WebSocket clients, latency percentiles
pnpm tsx load/reconnect.ts           # drop, reconnect, verify ordered replay
```

Measured locally with 50 clients: p50 0.8 ms, p95 1.3 ms fan-out latency. A reconnect replayed 25 missed balls in order.

## Deploy

- One VM with automatic HTTPS: [deploy/README.md](deploy/README.md)
- Render, one container plus Postgres: [deploy/render/README.md](deploy/render/README.md) (`render.yaml`)

Vercel cannot hold the WebSocket connections, so the app needs a host with a long-running process.

## Walkthrough answers

### How does reconnect replay work?

Every ball gets a per-match `seq` that only goes up. It is assigned inside the insert transaction while the match row is locked, and the broadcast happens after commit, so a client never sees a ball that is not stored. The client remembers the highest `seq` it has shown. When it reconnects it opens `/ws?matchId=<id>&since=<lastSeq>`. The server registers the socket in a buffering mode first, reads every ball with `seq > since` from the database, sends them in order, then flushes any live balls that arrived meanwhile with `seq` above the last one sent, and only then switches to live mode. Registering before reading closes the race where a ball lands between the query and the switch. The client also drops any `seq` it has already shown, and `GET /balls?since=` uses the same query, so REST and WebSocket agree. A load test drops a client mid-match and checks that the replayed run is gapless and ordered.

### How is the AI kept grounded?

The model never sees the raw database and never decides what is true. For Ask, the server computes a stats JSON from stored balls (top scorer, wickets, bowling figures, extras, run rate, recent overs) and gives only that to the model. After the answer comes back, every number in it must appear in that JSON or the answer is replaced by a fixed refusal. Questions the data cannot answer (predictions, weather, anything off-topic, prompt-injection attempts) get the refusal text. Commentary is generated from the single ball row and checked the same way, and falls back to a template if a number does not match, if the call times out, or if the quota is gone, so the feed never waits on AI. If every provider fails, Ask returns a clear "busy" message instead of a guess. Chat moderation runs a blocklist first and calls the model only for borderline text.

### What breaks first at 100,000 fans?

In this order: first the single Node process, which has to write every ball to 100,000 sockets from one event loop and holds all the connections, then egress bandwidth. Next, reconnect storms: after a blip, 100,000 clients ask for `since` replays at once and each one is a database read, so recent balls should come from an in-memory ring buffer and only older gaps from Postgres. The leaderboard and Ask need caching, and the in-process rate limiters and counters are per process, so they stop being accurate once there is more than one instance. The fix is to shard sockets across several API instances, publish balls between them over Redis pub/sub, keep the simulator or ingest on one writer, serve the read-only GETs from a CDN or edge cache, and move the limiters to Redis. This is not built: Redis fan-out is the open item, so the current system is a single instance by design.

## Known limits

- One API instance. Socket fan-out, rate limiters and counters live in process memory. Redis scale-out is not built.
- Replay reads from Postgres. The ring buffer described above is not implemented.
- AI providers are free tiers with small daily quotas. When they run out, commentary falls back to templates and Ask says it is busy.
- The browser wicket alert uses the page's own notifications, not true web push.
- Dismissals show `b <bowler>` because the simulator has no fielders.
- The simulator's squads are fictional players.
