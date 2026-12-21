# QA findings

Run against `apps/api` at branch base (auth, balls, scorecard only; no ws, simulator, simulate, predictions, chat, ask, leaderboard yet).
Server: `tsx src/server.ts`, db `krik_test`, `PORT=4000`, `TICK_MS=1000`, `JWT_SECRET=qa-secret-xyz`.
Run: `cd qa && QA_JWT_SECRET=<server secret> BASE_URL=http://localhost:4000 pnpm test`. `BASE_URL` must be absolute (vitest overrides relative values).

## Verified defects in current source

| # | Sev | Endpoint | Repro | Fix |
|---|-----|----------|-------|-----|
| 1 | High | `GET /api/matches/demo/balls?since=` | `since=3000000000` or `99999999999999999999` returns 500 (pg int4 overflow, `pg_strtoint32_safe`). Same input on `/ws?since=` will hit the same query. | In `routes.ts` clamp: `Number.isSafeInteger(since) && since>0 ? Math.min(since, 2147483647) : 0`; a since above the max seq returns `[]`. |
| 2 | High | `POST /api/auth/login`, `/signup`, any `/:id` path | NUL byte: `{"email":"a\u0000b@x.co","password":"x"}` -> 500; signup `name:"n\u0000"` -> 500; `GET /api/matches/%00/balls` -> 500. Postgres text rejects `\0`. | zod `.refine(s => !s.includes('\0'))` on every string, plus a router-level param guard; map pg error class 22xxx to 400. |
| 3 | Med | `POST /api/auth/login` | 30 wrong passwords in a row are never throttled. Unlimited guessing (bcrypt cost 10 also a CPU DoS vector). | Per-IP and per-email sliding-window limiter, 429 after ~10 failures/min. |
| 4 | Med | all | `X-Powered-By: Express` sent; no `Referrer-Policy`, no `X-Frame-Options`; `X-Content-Type-Options` only appears on the default 404 page, not on JSON. | `app.disable('x-powered-by')`; small middleware setting `nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`. Caddy may add these but the API should not depend on it. |
| 5 | Med | `POST /api/auth/*` | No `Cache-Control: no-store` on token responses. | Set on `/api/auth`. |
| 6 | Low | unknown `/api/*` | 404 is `text/html` Express default, not JSON. | Add JSON 404 handler before the error handler. |
| 7 | Low | `GET /api/matches/demo/balls?since=abc` | Garbage `since` silently becomes 0 and returns the full history (unbounded response as the match loops forever). | 400 on non-integer; cap page size (e.g. 500) or require a window. |
| 8 | Low | `GET /api/matches` | Loads every ball of every match per request to compute the score: O(all balls) per call, grows forever since `seq` never resets. Cheap amplification attack. | Compute score in SQL, or cache for 1 s. |
| 9 | Info | config | `.env.example` ships `JWT_SECRET=change-me`, `ADMIN_PASSWORD=change-me`. Anyone can forge an admin token or log in as admin if deployed unchanged. Tests `token signed with ... change-me` and `admin ... change-me` guard this. | `config.ts` should refuse to start in production with these defaults. |
| 10 | Info | `requireAuth` | One DB read per request (intentional, role demotion). Fine at demo scale; note for 100k-fans answer. | none |

Not found wrong in source: alg-none and tampered JWTs are rejected (`algorithms: ['HS256']`), password hash is not selected into responses, login uses a dummy hash for unknown emails (timing test passes), body limit 10kb gives 413, malformed JSON gives 400.

## Suite status (last run, current api)

Overall: 26 passed, 23 failed, 17 skipped by vitest because `play.test.ts` `beforeAll` fails (demo has no simulator, so no balls to derive an open over from).

| Suite | Result | Why |
|-------|--------|-----|
| contract/core health, signup, login, matches list, 404, overs legal | pass | implemented |
| contract/core balls ordering, demo ticks, simulate 401/403/200 | fail | no simulator, `simulate` route absent (404) |
| contract/play (predictions 400/409/423, leaderboard, chat 429/422, ask) | blocked | endpoints absent; fails in `beforeAll` with "simulator not running" |
| security/auth JWT and role tests | fail | they probe `simulate`, which returns 404 not 401/403; re-run after backend merges it. Alg-none/tamper logic itself is sound per source read |
| security/auth hygiene (hash, enumeration, timing) | pass | |
| security/auth brute force throttle | fail | finding 3 |
| security/input SQLi (signup/login, query/path) | fail | findings 1, 2 (500s). No injection succeeded; all queries are parameterised |
| security/input body size, shape, stack-leak | pass | |
| security/input XSS, prompt injection | fail | chat/ask endpoints absent (404) |
| security/transport headers | fail | findings 4, 5 |
| security/transport CORS | pass | no CORS headers at all |
| security/transport websocket | fail | `/ws` absent (404); unknown-matchId and missing-matchId pass trivially, re-check once ws exists |
| load/ws-load.ts, load/reconnect.ts | fail | `/ws` returns 404 |

## Things to re-check once the backend lands

- Prediction lock race: tests fire 6 concurrent duplicate submits (exactly one 2xx, five 409). A same-instant first-ball race is not black-box reproducible; backend needs a unit test with a held transaction.
- ws: hostile `Origin` is expected to be refused (test `hostile Origin on handshake refused`); drop it if the proxy enforces same-origin instead.
- `ask` numeric grounding test derives allowed numbers from `/balls`; if the stats JSON exposes other derived numbers (strike rate, economy) add them to `allowed()` in `contract/play.test.ts` rather than loosening the check.
- Unanswerable-question test requires one identical fixed refusal string across all four probes.
