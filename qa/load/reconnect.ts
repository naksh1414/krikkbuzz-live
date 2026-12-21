// replay-only check: connect with an old since, expect exactly the missed balls in order, no dups; REST must agree
import { BASE, allBalls, openWs, sleep } from '../lib.js';

const back = Number(process.argv[2] ?? 25);
const latest = (await allBalls('demo')).at(-1)?.seq ?? 0;
const since = Math.max(0, latest - back);
console.log(`target ${BASE}, latest ${latest}, replay since ${since}`);
const got: number[] = [];
const w = await openWs(`matchId=demo&since=${since}`).catch((e) => { console.log('FAIL', e.message); process.exit(1); });
w.on('message', (d) => { try { const m = JSON.parse(String(d)); if (m.type === 'ball') got.push(m.seq); } catch { /* ignore */ } });
await sleep(2500);
w.terminate();
const errs: string[] = [];
const rest = (await allBalls('demo', since)).map((b) => b.seq);
if (new Set(got).size !== got.length) errs.push('duplicate seqs');
got.forEach((s, i) => { if (s !== since + 1 + i) errs.push(`order/gap at index ${i}: ${s}`); });
if (got.length < rest.length) errs.push(`ws delivered ${got.length} < rest ${rest.length}`);
if (got[0] !== since + 1) errs.push(`first seq ${got[0]} != ${since + 1}`);
// since beyond latest: nothing old may arrive
const w2 = await openWs(`matchId=demo&since=${latest + 100000}`);
const stale: number[] = [];
w2.on('message', (d) => { try { const m = JSON.parse(String(d)); if (m.type === 'ball' && m.seq <= latest) stale.push(m.seq); } catch { /* ignore */ } });
await sleep(1000); w2.terminate();
if (stale.length) errs.push(`stale balls for huge since: ${stale.slice(0, 5)}`);
console.log(`replayed ${got.length} balls (rest ${rest.length})`);
errs.forEach((e) => console.log('  FAIL', e));
console.log(errs.length ? 'FAIL' : 'PASS');
process.exit(errs.length ? 1 : 0);
