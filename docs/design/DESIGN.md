# Krikbuzz Live: design

## Direction
Modern SaaS match centre (Linear / Stripe feel), phone first: white surfaces on a faint blue-tinted page, one confident blue for actions, links, focus, active tabs and the LIVE pulse. Hairline 1px borders, soft blue-tinted layered shadows, 8-12px radii, pill badges, generous whitespace. The scoreboard is the one loud element: a blue gradient hero with white tabular numerals. Light theme only (`color-scheme: light`).

Source of truth: `packages/design/tokens.css` (variables) and `base.css` (classes). Import tokens first. Old token names still exist (`--c-bg`, `--c-surface`, `--c-surface-2`, `--c-line`, `--c-text`, `--c-text-muted`, `--c-accent`, `--c-on-accent`, `--c-live`, `--c-on-live`, `--c-warn`, `--c-wicket`, `--c-boundary`, `--c-focus`, `--r-*`, `--sp-*`, `--shadow-1/2`, `--font-display`). Changed meaning: `--c-live` is blue (was red); `--c-warn` is a text colour on `--c-warn-bg`; `--font-display` is the body sans (no condensed face); `--c-boundary` aliases `--c-four`. Check contrast: `node docs/design/contrast.mjs`.

## Palette (WCAG, computed)
| Token | Value | Use | Ratio |
|---|---|---|---|
| `--c-text` | #0b1b33 | body text on white / bg / surface-2 | 17.2 / 16.2 / 15.2 |
| `--c-text-muted` | #475a78 | secondary text on white / bg / surface-2 | 7.0 / 6.6 / 6.2 |
| `--c-accent` (`--blue-700`) | #1d4ed8 | buttons, links, active tab; on white / bg | 6.7 / 6.3 |
| `--c-on-accent` | #ffffff | text on blue-700 / 800 / 900 | 6.7 / 8.7 / 10.4 |
| `--c-live`, `--c-focus` (`--blue-600`) | #2563eb | live dot, focus ring; on white | 5.2 |
| `--c-wicket` | #b91c1c | wicket, errors; on white / on danger-bg | 6.5 / 5.3 |
| `--c-four` | #0369a1 | four (sky) on white | 5.9 |
| `--c-six` | #b45309 | six (amber) on white | 5.0 |
| `--c-success` | #15803d | on white / on success-bg | 5.0 / 4.6 |
| `--c-warn` | #92400e | on `--c-warn-bg` #fef3c7 | 6.4 |
| `--c-line-strong` | #7b8fb0 | input and control edges (non-text, min 3:1) | 3.3 |
| `--c-line` | #d3deef | decorative dividers only | n/a |
| hero muted text | blue-100 on blue-900 | scoreboard secondary text | 8.5 |

Blue scale `--blue-50` to `--blue-900` is available for tints and borders. White text on four, six, wicket bubbles passes 4.5:1. Wicket, four and six always carry a letter (W, 4, 6): colour is never the only signal.

## Typography
Inter, falling back to `system-ui`. Sizes: `--fs-xs` 12, `sm` 14, `md` 16, `lg` 20, `xl` 26, `2xl` 36, `--fs-score` clamp(44px, 13vw, 72px). Weights 400/500/600/700, score 800. Headings track -0.02em. Numbers use `.num` (tabular-nums); `.scoreboard-main`, `.bubble`, `.table` and `.lb-row .pts` already do.

## Spacing, shape, elevation
Spacing `--sp-1..8` = 4, 8, 12, 16, 24, 32, 48, 64 px. Radius `--r-sm` 6, `--r-md` 8 (controls), `--r-lg` 12 (cards), `--r-pill`. Shadows: `--shadow-1` cards, `--shadow-2` hover and hero, `--shadow-3` toast. Touch target `--tap` 44px on buttons, tabs, inputs, choices, table rows. Focus ring: 2px blue, 2px offset. Hover styles only under `(hover: hover) and (pointer: fine)`.

## Component class reference (`packages/design/base.css`)
Apps apply classes; no extra CSS needed.

| Class | Purpose |
|---|---|
| `.page` | centred container, max 72rem, gutter padding |
| `.stack` `.stack-sm` `.stack-lg` | vertical grid, gap 16 / 8 / 24 |
| `.row` `.row-between` | flex row (wrap) / space-between |
| `.grid2` `.cols` `.list` | 2 columns at 1024px / 60-40 split at 1024px / list reset with gap |
| `.nav` `.brand` `.switcher` `.avatar` `.grow` | sticky top bar: logo, match switcher, user menu |
| `.btn` (`.secondary` `.ghost` `.sm` `.block`) | solid blue / outline / ghost; `disabled` styled |
| `.card` (`.flush` `.tight`) `.card-link` | surface; `.card-link` adds hover lift |
| `.badge` `.chip` (`.success` `.warn` `.neutral`) | pill status |
| `.live-tag` (`.ended`) `.live-dot` | LIVE pill with pulsing dot |
| `.tabs` (`.fill`) `.tab` | underline tabs; `aria-selected="true"` slides the bar in |
| `.field` `.input` `.hint` `.error` | label above input; `aria-invalid="true"` turns the edge red |
| `.row-input` | input plus button on a line (chat composer, ask) |
| `.alert` (`.error` `.success` `.warn`) `.banner` `.toast` | inline message / reconnect bar / transient |
| `.skeleton` `.empty` | shimmer block (set width/height) / empty state with `.icon` svg |
| `.scoreboard` `.teams` `.scoreboard-main` `.scoreboard-meta` `.scoreboard-balls` | blue gradient hero, sticky full-bleed; `.scoreboard.card` for a rounded card |
| `.bubble` + `.dot` `.run` `.four` `.six` `.wicket` `.extra` | ball bubbles (restyled inside the hero) |
| `.feed` `.feed-item` (`.is-wicket`) `.over` `.what` `.comment` | ball-by-ball list |
| `.chat-log` `.msg` (`.me`) `.author` `.composer` `.answer` | chat bubbles, pinned composer, Ask answer |
| `.picker` `.choice` | prediction radios as tiles (native radio inside `label.choice`) |
| `.table` (`tr.me`, `.r`) `.rank` (`.gold` `.silver` `.bronze`) | dense leaderboard; `.board > .lb-row` is the list form |
| `.icon` | inline svg line icon (24 viewBox, stroke currentColor) |
| `.num` `.muted` `.sr-only` | helpers |

```html
<header class="nav"><a class="brand" href="/">Krikbuzz</a><span class="grow"></span><span class="avatar">AK</span></header>
<section class="scoreboard"><div class="teams"><span>IND batting</span><span class="live-tag"><span class="live-dot"></span>LIVE</span></div>
  <p class="scoreboard-main">142/4</p>
  <div class="scoreboard-meta"><span>Overs <b>16.2</b></span><span>RR <b>8.71</b></span></div>
  <div class="scoreboard-balls"><span class="bubble four">4</span><span class="bubble wicket">W</span></div></section>
<li class="feed-item"><span class="over">16.2</span><span class="bubble four">4</span><div><p class="what">Kohli to Starc, FOUR</p><p class="comment">Cracked through cover.</p></div></li>
<fieldset class="picker"><legend>Runs in this over?</legend><label class="choice"><input type="radio" name="b">0-5</label></fieldset>
<div class="field"><label for="e">Email</label><input id="e" type="email"></div>
<button class="btn">Lock in</button> <button class="btn secondary">Cancel</button> <button class="btn ghost">Skip</button>
```

## Delivery effects (pure CSS)
Effect layers sit absolutely inside `.scoreboard`, transform and opacity only, so there is no layout shift.
| Class | On | Effect |
|---|---|---|
| `.fx-six` | `.scoreboard` | blue/gold particle burst, "SIX" pops with spring overshoot, 1.2s |
| `.fx-four` | `.scoreboard` | blue light sweep across the hero, "FOUR" slides in, 0.9s |
| `.fx-wicket` | `.scoreboard` | red edge pulse, "WICKET" stamp, wicket bubble shakes, 1s |
| `.ball-in` | new `.feed-item` | slides down 12px and fades in, 200ms |
| `.score-tick` | changed score digits span | rolls up 8px and fades in, 300ms |

Trigger pattern: add the class, remove it when the `*-word` animation ends.
```js
const fx = ["fx-six", "fx-four", "fx-wicket"];
function play(el, cls) { el.classList.remove(...fx); void el.offsetWidth; el.classList.add(cls); }
el.addEventListener("animationend", (e) => { if (e.animationName.endsWith("-word")) el.classList.remove(...fx); });
```
Only for balls arriving live, never on first load or a replay batch. Under `prefers-reduced-motion` the same classes show a 1s colour tint and the word with no movement, and the same `-word` event fires. Demo buttons: `mockups/match.html`.

## Screens
### Home (shell `/`)
360px: sticky nav (logo left, Log in right), "Matches" heading, one `.card.card-link` per match (live tag, score, buttons). 1024px: 2-column `.grid2`, max 72rem.

### Live match (match `/match/:id`)
360px: `.banner` when reconnecting, `.nav` with match switcher and avatar, sticky `.scoreboard` (score, overs, RR, last six bubbles), `.tabs.fill` Feed / Chat / Ask, then `.feed`. Chat `.composer` pinned above the bottom inset.
1024px: `.cols` 60/40: feed left, chat and Ask cards right. Scoreboard stays full-bleed on top.

### Play (play `/play/:id`)
360px: card with "Next over", `.picker` of 3 tiles, `.btn.block`; below it the leaderboard card with `.table`. 1024px: two equal columns.

### Login / signup
One `.card` max 24rem, centred; `.alert.error` above the fields; each `.field` has a visible label and inline `.error`.

## States
| State | Treatment |
|---|---|
| Loading | `.skeleton` blocks shaped like the final layout |
| Empty | `.empty`: line icon, bold title, one line of help |
| Error | `.alert.error` with `role="alert"` plus Retry `.btn.secondary` |
| Reconnecting | `.banner` with `role="status"`; last score stays visible |
| Locked prediction | `.choice` inputs disabled; text names the open over |
| Chat logged out | composer disabled, "Log in to chat" |
| Hover / press | lift on `.card-link`, `scale(0.97)` on press, 120-200ms ease-out |

## Motion
Tokens `--dur-fast` 120ms, `--dur-base` 200ms, `--dur-slow` 360ms, `--ease-out`. Used by tab underline, hover lift, press, live-dot pulse, skeleton shimmer, `.ball-in`, `.score-tick`, `.fx-*`. Under `prefers-reduced-motion` durations collapse to ~0, the dot ring and shimmer stop, effects fall back to colour only.

## Accessibility
Score line `aria-live="polite" aria-atomic="true"`; the feed is not a live region. Visible label on every input. Tabs: roving tabindex, arrow keys. 44px targets, 16px inputs (no iOS zoom), `100dvh`, safe-area insets, `theme-color` `#ffffff`. Errors `role="alert"`, reconnect `role="status"`.
