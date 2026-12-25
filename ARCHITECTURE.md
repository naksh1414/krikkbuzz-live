# Architecture

## Overview

```
                      one public origin
 browser ──────────────────────────────────────────────┐
                                                       ▼
                                              ┌─────────────────┐
                                              │  Caddy (proxy)  │  TLS, routing, WebSocket upgrade
                                              └──┬───┬───┬───┬──┘
                       /api/*  /ws               │   │   │   │  /   /match*   /play*
                    ┌────────────────────────────┘   │   │   └────────────────────────┐
                    ▼                                ▼   ▼                            ▼
          ┌───────────────────┐          ┌────────────────┐ ┌──────────┐ ┌──────────────┐
          │      API (Node)   │          │ shell  (Next)  │ │ match    │ │ play (Next)  │
          │ Express + ws      │          │ home + proxy   │ │ (Next)   │ │ predictions  │
          │ simulator, AI     │          └────────────────┘ └──────────┘ └──────────────┘
          └───┬───────────┬───┘                  all three share packages/shared + packages/design
              │           │
              ▼           ▼
        ┌──────────┐  ┌────────────────────────────┐
        │ Postgres │  │ LLM providers (fallback)   │
        └──────────┘  │ Groq → Gemini → OpenRouter │
                      └────────────────────────────┘
```

The frontend is three Next.js apps served as Multi-Zones behind one origin: the home page owns `/`, the match centre owns `/match`, predictions own `/play`. The shell proxies `/api`, `/ws` and the other zones, so the browser sees a single site, one cookie scope and no CORS. The API is one long-running Node process because WebSockets need one.

## API layering

`routes → service → repository`, wired in one composition root (`container.ts`). Routes validate input with zod and map errors to HTTP. Services hold the rules. Repositories are the only code that writes SQL. Collaborators (clock, rng, LLM provider, hub, limiters) are passed in through interfaces, so tests replace them with fakes.

| Module | Responsibility |
| --- | --- |
| `auth` | bcrypt hashing, HS256 JWT (7 days), role read on every request, signup and login throttles |
| `matches` | Ball store, scorecard, match detail, per-innings cards |
| `sim` | Outcome model, per-match simulator loops, squads, seeded history |
| `realtime` | Hub (rooms, fan-out, replay) and the WebSocket server |
| `predictions` | Lock, scoring, settlement, leaderboard |
| `chat` | Rate limit, moderation, storage, broadcast |
| `ai` | Provider interface and implementations, budget, fallback chain, commentary, ask, summaries, grounding check |
| `news` | Feed reader with cache and seeded fallback |
| `common` | Idempotency middleware, trust-proxy helper |

## Data model

```
users(id, email unique, name, password_hash, role)
matches(id, title, status, result, started_at, team_a/b, codes)
squad_players(match_id, team, batting_order, name, role, is_captain)
balls(match_id, seq, cycle, innings, over, ball_in_over, legal, runs_bat, extras,
      extra_type, wicket, batter, non_striker, bowler, commentary)   pk(match_id, seq)
predictions(user_id, match_id, cycle, innings, over, bucket, points)
      unique(user_id, match_id, cycle, innings, over)
chat_messages(id, match_id, user_id, text, created_at)
summaries / over_summaries(match_id, cycle, innings, [over], text, ...)
idempotency_keys(user_id, key, request_hash, status_code, response)
news_items, app_meta
```

Everything on screen is derived from `balls`. The scorecard is one pure function over the ball rows (overs count legal balls only), unit-tested, and used by REST, the AI stats and the completed-match page alike.

## Realtime and replay

1. **Write path.** Appending a ball runs in one transaction: lock the match row (`SELECT … FOR UPDATE`), take the next `seq`, insert, commit. Only after commit is the ball emitted. Per-match `seq` therefore has no gaps and no reordering, even with concurrent writers such as the simulator and the admin simulate call.
2. **Fan-out.** The hub keeps a set of sockets per match, serialises the message once and writes the same string to every socket. A socket whose send buffer is too large is dropped rather than slowing everyone.
3. **Join with replay.** `/ws?matchId&since`: register the socket in buffering mode, read balls with `seq > since`, send them in order, flush buffered live messages with a higher `seq`, switch to live. The client dedupes by `seq` and reconnects with exponential backoff and jitter, always with its latest `seq`.
4. **Side channels.** Commentary, chat, leaderboard, over breaks and summaries are separate messages, so a ball is never delayed by AI or by anything else.
5. **Guards.** The handshake validates the match id and the `Origin`, per-IP connection caps apply, frames are capped at 4 KB, and clients that send too many messages are closed.

## Simulator

One loop per live match, started with its own seeded random source and staggered tick phase. Each tick appends one ball through the same path as everything else. The state (striker, non-striker, bowler rotation, whose innings it is) is rebuilt from stored balls, so a restart resumes where it stopped. `demo` ticks every `TICK_MS` with no pauses, as the brief requires; the other live matches pause between overs and innings and announce it with an `over_break` message.

## Predictions

The picker targets the next over that has not started. The server inserts a prediction only if no ball of that over exists yet. The check and the insert run under a shared row lock on the match, so a ball cannot be inserted between them. A repeat for the same over hits the unique constraint and returns 409. After the sixth legal ball of an over, the over is settled: exact bucket 10 points, adjacent bucket 3, otherwise 0; the leaderboard is the sum, pushed over the socket.

## Chat and moderation

Limit of 5 messages per 10 seconds per user with a sliding window. Moderation runs a blocklist (with stems that catch inflections), then asks the model only when the text looks insulting and the blocklist is clean; verdicts are cached. If the model is unavailable the blocklist result decides. Abusive text returns HTTP 422 and is never stored or broadcast.

## AI

All model calls go through `LLMProvider { complete(...) }`. `FallbackProvider` tries Groq, then Gemini, then OpenRouter, each with its own request budget and circuit breaker (a 429 or timeout opens the circuit and the chain moves on), inside a total time cap.

- **Commentary**: queued after the ball is stored; the prompt contains only that ball; the output must pass the grounding check or a template is used. Routine balls use templates directly to save quota.
- **Ask the match**: the server builds a stats JSON from stored balls and the model may answer only from it. Every number in the answer must appear in that JSON, else a fixed refusal is returned. Answers are cached for a few seconds per match state, and identical concurrent questions share one model call.
- **Summaries**: after each over and each innings, 2 to 3 sentences or highlights, same number check, template fallback.
- **Budget**: priorities (Ask first, then moderation and summaries, then commentary, then the extra matches) decide who gets quota when it runs low.

## Admin monitoring

`admin/` follows the same routes, service and repository split. The service reads in-memory state that already exists (the hub's rooms, each provider's budget and circuit) plus small counters added where data was missing: `ai/metrics.ts` counts calls, failures, 429s, timeouts, latency and template fallbacks and keeps the last `x-ratelimit-*` headers per provider host; `ChatService` counts blocked attempts; a response hook keeps the last 200 429 and 5xx responses. Database figures are a few aggregate queries (overview cached for 2 s, predictions per minute on an index over `created_at`). Each section fails on its own, so one bad source never blanks the page. Counters are per process and reset on restart; OpenRouter credit comes from its key-info endpoint, cached 60 s and refreshed in the background. No key, prompt or full chat message is ever returned.

## Security and abuse controls

JWT bearer auth with the role read from the database on each request. Auth throttles per email and per IP. Per-user limits on Ask, predictions and simulate and a global per-IP backstop. Idempotency keys make retried chat and prediction posts safe: the first request claims the key, a repeat replays the stored response, a different request with the same key gets 422. Security headers on API responses, WebSocket origin allow-list, request validation with zod at every boundary.

## Frontend

- `packages/design`: CSS tokens and base styles shared by all zones; light theme with checked contrast.
- `packages/shared`: typed API client, the replaying WebSocket client with backoff and dedupe, scorecard helpers.
- Live pages render from a single ball list: scorecard, at-the-crease panel, over strip, charts and feed are derived with pure functions that have unit tests.
- Accessibility: live regions for score changes, labelled controls, keyboard navigation for tabs, reduced-motion variants for every animation.
- PWA: a service worker caches the app shell and the last scorecard responses so a reload offline shows the last saved score.

## Deployment

Single origin everywhere: Caddy (VM) or Caddy inside one container (Render) routes `/api` and `/ws` to the API and the rest to the three Next apps. The API migrates and seeds on boot and starts the simulators. `TRUST_PROXY_HOPS` must match the number of proxies in front of the API, otherwise per-IP limits see the proxy and throttle everyone together. See `deploy/README.md` and `deploy/render/README.md`.

## Scaling to 100,000 fans

Not built, planned:

1. **Shard sockets.** Run N API instances behind a load balancer; each holds a share of the sockets.
2. **Redis pub/sub.** One writer appends balls and publishes them; every instance fans out to its own sockets. Rate limiters, idempotency and caches move to Redis so they are global.
3. **Ring buffer for replay.** Keep the last few hundred balls per match in memory (or Redis) so a reconnect storm is served from memory and only deep gaps reach Postgres.
4. **Edge caching.** Serve `GET /matches`, scorecards and balls with short cache lifetimes from a CDN.
5. **Pre-serialised frames.** Already done: one serialisation per ball, shared by all sockets.

## Trade-offs

- Postgres is both the source of truth and the replay source, which keeps the system simple and correct at one instance.
- One process owns the simulators, so there is a single writer and no coordination, at the price of horizontal scale.
- Free-tier model quotas are the weakest link; the grounding check and template fallback mean a quota failure degrades quality, not correctness.
