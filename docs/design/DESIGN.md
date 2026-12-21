# Krikbuzz Live: design

## Brand direction
Match centre for Indian fans on a phone, often on patchy 4G, often in a crowd or on a commute. It should feel like a broadcast scorebug, not a SaaS dashboard: big condensed numerals, one loud live signal, calm everything else.

- Palette is taken from the ground. Light mode "chalk": pale green-white outfield (`--c-bg #f4f7f3`), ink text, pitch green accent for runs and actions, ball red reserved for LIVE and wickets. Dark mode "floodlit": deep green-black (`#0a1411`), mint accent, coral red. Red means one thing only (live or wicket), so it keeps its signal value.
- Type: Barlow Condensed (display, scores, over numbers) for the scorebug feel and narrow-screen density; Inter (body, chat, forms) for legibility at 14-16px. Fallbacks are system condensed and system sans, so nothing blocks render. Scores use `font-variant-numeric: tabular-nums` so digits do not jitter on tick.
- Shape: 12px radius on surfaces, 6px on chips, pill only for the LIVE tag and tabs. No gradients, no grid of identical tiles; the scoreboard is a full-bleed band, the feed is a ruled list.
- Contrast: all text pairs at or above 4.5:1 (ratios noted in `tokens.css`); focus ring 3px, 6:1 against bg in both themes.

## Tokens
Source of truth: `packages/design/tokens.css` and `base.css`. Zones import both. Never hard-code colours; use `var(--c-*)`.

## Screens
Legend: `[ ]` button, `( )` radio, `~~~` skeleton.

### Home: match list (shell zone `/`)
360px
```
[Krikbuzz]            [Log in]
-------------------------------
Matches
+---------------------------+
| (LIVE) Demo T20           |
| IND  142/4  (16.2)        |
| AUS  yet to bat           |
| [Open match]   [Play]     |
+---------------------------+
```
1024px: header with nav right; list in a 2-column grid, max 72rem.

### Live match (match zone `/match/:id`)
360px
```
(LIVE) Demo T20      [Reconnecting banner above]
=============================== sticky
 142/4     Overs 16.2   RR 8.71
 Last: 1 W 4 0 6 1
===============================
[Feed] [Chat] [Ask]   (tabs)
-------------------------------
16.2  Kohli to Starc, FOUR
      "Cracked through cover."
16.1  Kohli to Starc, 1 run
```
Sticky band holds score, overs, run rate, last six balls. Feed is the default tab. Chat has the composer pinned above the bottom safe area; Ask has an input plus answer area.
1024px: two columns. Left (60%): sticky scoreboard + feed. Right (40%): Chat and Ask as tabs.

### Play (play zone `/play/:id`)
360px
```
Next over: 17
Runs in this over?
( ) 0-5   ( ) 6-10   ( ) 11+
[Lock in prediction]
Closes when ball 1 is bowled
-------------------------------
Leaderboard
1  Asha     120
2  Rohan     95
3  You       80   (highlighted)
```
1024px: picker left, leaderboard right, equal columns.

### Login / signup (shell `/login`, `/signup`)
360px: single column. Email, Password (plus Name on signup), `[Log in]`, link to the other form. Error alert sits above the first field. 1024px: same form centred, max 24rem.

## States (every data screen)
| State | Treatment |
|---|---|
| Loading | Skeleton blocks matching final layout; no spinner |
| Empty feed | "No balls yet. The first ball will appear here." |
| Empty match list | "No matches right now. Check back soon." |
| Error | What failed + `[Retry]`, `role="alert"` |
| Reconnecting | Banner above header, `--c-warn`, "Reconnecting, catching up..."; score stays visible; banner removes itself on success |
| Locked prediction | Radios disabled, "Over 17 is locked. Predictions for over 18 are open." plus the user's chosen bucket |
| Chat logged out | Composer disabled, "Log in to chat" link |
| Chat 429 / 422 | Inline: "Slow down, 5 messages per 10 seconds." / "Message not allowed." |

## Components
| Component | Props |
|---|---|
| `Scorebug` | `runs, wickets, overs, runRate, lastBalls: Ball[], live: boolean` |
| `LiveTag` | `status: 'live' or 'ended'` |
| `ConnectionBanner` | `status: 'live' or 'connecting' or 'reconnecting'` |
| `BallRow` | `ball: Ball, commentary?: string`; wicket and boundary variants use colour plus text label |
| `Tabs` | `tabs: {id,label}[], value, onChange` (roving tabindex, arrow keys) |
| `ChatPanel` | `messages, canSend, onSend, error?` |
| `AskPanel` | `onAsk(question) => Promise<string>` |
| `BucketPicker` | `value, locked, onChange, onSubmit, submitting` |
| `LeaderboardList` | `rows: {userId,name,points}[], meId?` |
| `MatchRow` | `match, score?` |
| `Field` | `label, type, error?, ...input props` |
| `Skeleton` | `width, height` |
| `ErrorState` | `message, onRetry` |
| `EmptyState` | `message` |

## Motion
Durations and easings come from tokens. All motion is disabled under `prefers-reduced-motion` (tokens collapse to ~0ms, base.css also forces it). Meaning never depends on motion.
- Score tick: changed digit slides up 8px and fades in, `--dur-base`, `--ease-out`, transform and opacity only.
- New ball: row slides in from -12px with fade, `--dur-base`, `--ease-out`; only for balls arriving live, never for initial load or replay batch.
- Wicket flash: row background pulses `--c-wicket` at 15% once, `--dur-slow`; the "WICKET" label is always shown.
- Press: `scale(0.97)` for `--dur-fast` on buttons and tabs.

## Accessibility
- Score line: `aria-live="polite"`, `aria-atomic="true"` on runs/wickets/overs only. The feed is not a live region (too chatty); a wicket adds a visually hidden polite announcement.
- Every input has a visible `<label>`; icon buttons have `aria-label`; prediction radios are native inside a `fieldset` with `legend`.
- Keyboard order follows visual order: header, scoreboard, tabs, panel, composer. Tabs use arrow keys. `:focus-visible` ring always shown.
- Touch targets at least 44px (`--tap`). Inputs 16px, so iOS does not zoom.
- Errors use `role="alert"`; reconnect banner uses `role="status"`.
- Never colour alone: wickets and boundaries carry text ("W", "4", "6").
- `100dvh` and safe-area insets; pinned composer and tabs respect the bottom inset.
