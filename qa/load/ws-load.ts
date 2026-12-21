// usage: BASE_URL=https://host tsx load/ws-load.ts   (or pass the base url as argv[2])
import WebSocket from 'ws';
import { BASE as ENV_BASE, allBalls, pct } from '../lib.js';

const BASE = (process.argv[2] ?? ENV_BASE).replace(/\/$/, '');
const WS = BASE.replace(/^http/, 'ws');
const N = 50, KILL = 5, BALLS = 3, MAX_MS = 1000, WAIT_MS = 60_000;
const fails: string[] = [];
const fail = (m: string) => { fails.push(m); console.log('  FAIL', m); };

type Client = { id: number; ws: WebSocket; got: Map<number, number> };
const connect = (id: number, since: number, got = new Map<number, number>()) =>
  new Promise<Client>((res, rej) => {
    const ws = new WebSocket(`${WS}/ws?matchId=demo&since=${since}`);
    const c: Client = { id, ws, got };
    ws.on('message', (d) => { try { const m = JSON.parse(String(d)); if (m.type === 'ball' && Number.isInteger(m.seq)) { c.got.set(m.seq, c.got.get(m.seq) === undefined ? performance.now() : -1); } } catch { /* ignore */ } });
    ws.once('open', () => res(c));
    ws.once('error', rej);
  });
const until = async (cond: () => boolean, ms: number) => { const t = Date.now(); while (!cond()) { if (Date.now() - t > ms) return false; await new Promise((r) => setTimeout(r, 25)); } return true; };

const latest = (await allBalls('demo')).at(-1)?.seq ?? 0;
console.log(`target ${BASE}, latest seq ${latest}, connecting ${N} clients`);
const clients = await Promise.all(Array.from({ length: N }, (_, i) => connect(i, latest))).catch((e) => { console.log('FAIL connect:', e.message); process.exit(1); });

// phase 1: 3 consecutive new balls reach every client within MAX_MS of the first arrival
const seen = (s: number) => clients.filter((c) => c.got.has(s)).length;
const want = Array.from({ length: BALLS }, (_, i) => latest + 1 + i);
const ok = await until(() => want.every((s) => seen(s) === N), WAIT_MS);
if (!ok) fail(`not all ${N} clients received seqs ${want.join(',')} within ${WAIT_MS} ms: ${want.map((s) => `${s}:${seen(s)}`).join(' ')}`);
const lat: number[] = [];
for (const s of want) {
  const ts = clients.map((c) => c.got.get(s)).filter((t): t is number => t !== undefined && t > 0);
  if (!ts.length) continue;
  const t0 = Math.min(...ts); // spread from first delivery: server broadcast time is not observable black-box
  ts.forEach((t) => lat.push(t - t0));
  if (Math.max(...ts) - t0 > MAX_MS) fail(`seq ${s} fan-out spread ${(Math.max(...ts) - t0).toFixed(0)} ms > ${MAX_MS}`);
}
clients.forEach((c) => c.got.forEach((v, s) => v === -1 && fail(`client ${c.id} duplicate seq ${s}`)));

// phase 2: kill 5, wait for 2 more balls, reconnect with last seq
const killed = clients.slice(0, KILL);
const lastSeen = killed.map((c) => Math.max(...c.got.keys()));
killed.forEach((c) => c.ws.terminate());
const target = Math.max(...want) + 2;
await until(() => clients.slice(KILL).every((c) => c.got.has(target)), WAIT_MS) || fail(`live clients never reached seq ${target}`);
for (const [i, c] of killed.entries()) {
  const since = lastSeen[i]!;
  const r = await connect(c.id, since, new Map(c.got)).catch(() => null);
  if (!r) { fail(`client ${c.id} reconnect failed`); continue; }
  await until(() => r.got.has(target), 10_000) || fail(`client ${c.id} replay never reached seq ${target}`);
  r.ws.terminate();
  const seqs = [...r.got.keys()].sort((a, b) => a - b);
  for (let k = 1; k < seqs.length; k++) if (seqs[k] !== seqs[k - 1]! + 1) { fail(`client ${c.id} gap ${seqs[k - 1]} -> ${seqs[k]}`); break; }
  if ([...r.got.values()].some((v) => v === -1)) fail(`client ${c.id} duplicate after replay`);
}
clients.slice(KILL).forEach((c) => c.ws.terminate());

const f = (n: number) => (Number.isNaN(n) ? 'n/a' : `${n.toFixed(1)} ms`);
console.log(`spread latency p50 ${f(pct(lat, 50))} p95 ${f(pct(lat, 95))} max ${f(Math.max(...lat, NaN))}`);
console.log(fails.length ? `FAIL (${fails.length})` : 'PASS');
process.exit(fails.length ? 1 : 0);
