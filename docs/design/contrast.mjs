// Run: node docs/design/contrast.mjs  (reads packages/design/tokens.css, exits 1 on failure)
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("../../packages/design/tokens.css", import.meta.url), "utf8");
const t = {};
for (const m of css.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6}|var\(--[\w-]+\))/gi)) t[m[1]] = m[2];
for (const k in t) if (t[k].startsWith("var(")) t[k] = t[t[k].slice(6, -1)];
const lum = (h) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// [fg, bg, min]
const pairs = [
  ["c-text", "c-surface", 4.5], ["c-text", "c-bg", 4.5], ["c-text", "c-surface-2", 4.5],
  ["c-text-muted", "c-surface", 4.5], ["c-text-muted", "c-bg", 4.5], ["c-text-muted", "c-surface-2", 4.5],
  ["blue-700", "c-surface", 4.5], ["blue-700", "c-bg", 4.5], ["blue-700", "blue-50", 4.5],
  ["c-on-accent", "blue-700", 4.5], ["c-on-accent", "blue-800", 4.5], ["c-on-accent", "blue-900", 4.5],
  ["c-on-live", "c-live", 4.5], ["c-live", "c-surface", 4.5],
  ["c-wicket", "c-surface", 4.5], ["c-on-accent", "c-wicket", 4.5], ["c-wicket", "c-danger-bg", 4.5],
  ["c-four", "c-surface", 4.5], ["c-on-accent", "c-four", 4.5],
  ["c-six", "c-surface", 4.5], ["c-on-accent", "c-six", 4.5],
  ["c-success", "c-surface", 4.5], ["c-success", "c-success-bg", 4.5],
  ["c-warn", "c-warn-bg", 4.5],
  ["blue-100", "blue-900", 4.5], ["blue-200", "blue-800", 4.5],
  ["c-focus", "c-surface", 3], ["c-focus", "c-bg", 3], ["c-line-strong", "c-surface", 3],
];
let bad = 0;
for (const [f, b, min] of pairs) {
  const r = ratio(t[f], t[b]); const ok = r >= min; if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${r.toFixed(2).padStart(5)}  (min ${min})  ${f} ${t[f]} on ${b} ${t[b]}`);
}
process.exit(bad ? 1 : 0);
