import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

process.env.DATABASE_URL = 'postgres://krik:krik@localhost:5433/krik_test';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'adminpass1';

const { ballEvents } = await import('../src/matches/ballStore.js');
const { startSimulator } = await import('../src/sim/simulator.js');

// fake simulator: each run emits the next scripted ball, no database
const script = (over: number, ballInOver: number, extra: Record<string, unknown> = {}) =>
  ({ matchId: 'demo', seq: 1, cycle: 0, innings: 1, over, ballInOver, legal: true, runsBat: 0, extras: 0, extraType: null, wicket: false, batter: 'a', nonStriker: 'b', bowler: 'x', commentary: null, ...extra });
let balls: any[] = [];
let runs = 0;
const sim = { run: async () => { ballEvents.emit('ball', balls[runs++]); return { inserted: 1, lastSeq: runs }; } };
const sent: any[] = [];
const out = { broadcast: (_m: string, msg: any) => sent.push(msg) };
let stop = () => {};

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-01-01T00:00:00Z')); runs = 0; sent.length = 0; });
afterEach(() => { stop(); vi.useRealTimers(); });

describe('over break', () => {
  it('OVER_BREAK_MS=0 keeps the plain tick and sends nothing', async () => {
    balls = [script(0, 5), script(0, 6), script(1, 1)];
    stop = startSimulator('demo', 100, sim, { out, overBreakMs: 0 }).stop;
    await vi.advanceTimersByTimeAsync(300);
    expect(runs).toBe(3);
    expect(sent).toHaveLength(0);
  });
  it('announces the break, delivers nothing during it, then bowls', async () => {
    balls = [script(0, 5), script(0, 6), script(1, 1)];
    stop = startSimulator('demo', 100, sim, { out, overBreakMs: 5000 }).stop;
    await vi.advanceTimersByTimeAsync(200); // balls 1 and 2
    expect(runs).toBe(2);
    expect(sent).toEqual([{ type: 'over_break', matchId: 'demo', cycle: 0, innings: 1, over: 0, until: '2026-01-01T00:00:05.200Z', durationMs: 5000 }]);
    await vi.advanceTimersByTimeAsync(4900);
    expect(runs).toBe(2);
    await vi.advanceTimersByTimeAsync(100);
    expect(runs).toBe(3);
  });
  it('last over of an innings uses the innings break', async () => {
    balls = [script(19, 6)];
    stop = startSimulator('demo', 100, sim, { out, overBreakMs: 5000, inningsBreakMs: 7000 }).stop;
    await vi.advanceTimersByTimeAsync(100);
    expect(sent[0]).toMatchObject({ over: 19, durationMs: 7000 });
  });
});
