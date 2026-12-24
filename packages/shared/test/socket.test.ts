import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { backoffMs, MatchSocket } from '../src/matchSocket';
import type { Ball } from '../src/types';

class FakeWs {
  static all: FakeWs[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;
  constructor(public url: string) { FakeWs.all.push(this); }
  close() { this.closed = true; }
  open() { this.onopen?.(); }
  send(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }); }
  drop() { this.onclose?.(); }
}
const ball = (seq: number): Ball => ({
  matchId: 'demo', seq, cycle: 0, innings: 1, over: 0, ballInOver: seq, legal: true, runsBat: 1,
  extras: 0, extraType: null, wicket: false, batter: 'a', bowler: 'b', commentary: null,
});
const make = () => new MatchSocket('demo', {
  makeSocket: (u) => new FakeWs(u) as never, baseUrl: 'ws://h', onChange: () => {},
});

beforeEach(() => { FakeWs.all = []; vi.useFakeTimers(); });
afterEach(() => vi.useRealTimers());

describe('MatchSocket', () => {
  it('keeps the latest over_break and match_end', () => {
    vi.setSystemTime(1000);
    const s = make(); s.start(); const w = FakeWs.all[0]!; w.open();
    expect(s.state().end).toBeUndefined();
    w.send({ type: 'over_break', matchId: 'demo', cycle: 0, innings: 2, over: 15, until: 'x', durationMs: 5, reason: 'match_end' });
    w.send({ type: 'match_end', matchId: 'demo', cycle: 0, result: 'India won by 5 runs', winner: 'a', archivedId: 'demo-c0' });
    expect(s.state().brk).toEqual({ matchId: 'demo', cycle: 0, innings: 2, over: 15, until: 'x', durationMs: 5, reason: 'match_end' });
    expect(s.state().end).toEqual({ matchId: 'demo', cycle: 0, result: 'India won by 5 runs', winner: 'a', archivedId: 'demo-c0', at: 1000 });
  });
  it('ignores duplicate seq', () => {
    const s = make(); s.start(); const w = FakeWs.all[0]!; w.open();
    w.send({ type: 'ball', ...ball(1) }); w.send({ type: 'ball', ...ball(1) });
    expect(s.state().balls).toHaveLength(1);
  });
  it('reconnects with since=lastSeq', () => {
    const s = make(); s.start(); const w = FakeWs.all[0]!; w.open();
    expect(w.url).toBe('ws://h/ws?matchId=demo&since=0');
    w.send({ type: 'ball', ...ball(1) }); w.send({ type: 'ball', ...ball(2) });
    w.drop(); expect(s.status()).toBe('reconnecting');
    vi.advanceTimersByTime(500);
    expect(FakeWs.all[1]!.url).toBe('ws://h/ws?matchId=demo&since=2');
  });
  it('sorts out-of-order frames', () => {
    const s = make(); s.start(); const w = FakeWs.all[0]!; w.open();
    [3, 1, 2].forEach((n) => w.send({ type: 'ball', ...ball(n) }));
    expect(s.state().balls.map((b) => b.seq)).toEqual([1, 2, 3]);
  });
  it('backs off exponentially with jitter, capped at 15s, reset after a successful open', () => {
    expect([0, 1, 2, 5, 9].map((a) => backoffMs(a, () => 1))).toEqual([500, 1000, 2000, 15_000, 15_000]);
    expect(backoffMs(3, () => 0)).toBe(2000);
    const s = new MatchSocket('demo', { makeSocket: (u) => new FakeWs(u) as never, baseUrl: 'ws://h', onChange: () => {}, random: () => 1 });
    s.start();
    for (let i = 0; i < 7; i++) { FakeWs.all.at(-1)!.drop(); vi.advanceTimersByTime(15_000); }
    const n = FakeWs.all.length;
    FakeWs.all.at(-1)!.drop(); vi.advanceTimersByTime(14_999);
    expect(FakeWs.all.length).toBe(n);
    vi.advanceTimersByTime(1); expect(FakeWs.all.length).toBe(n + 1);
    FakeWs.all.at(-1)!.open(); FakeWs.all.at(-1)!.drop(); vi.advanceTimersByTime(500);
    expect(FakeWs.all.length).toBe(n + 2);
  });
  it('stores commentary, chat, leaderboard; stop prevents reconnect', () => {
    const s = make(); s.start(); const w = FakeWs.all[0]!; w.open();
    w.send({ type: 'commentary', seq: 1, text: 'four' });
    w.send({ type: 'chat', id: 1, user: { id: 1, name: 'n' }, text: 'hi', at: 'x' });
    w.send({ type: 'chat', id: 1, user: { id: 1, name: 'n' }, text: 'hi', at: 'x' });
    w.send({ type: 'leaderboard', rows: [{ userId: 1, name: 'n', points: 10 }] });
    const st = s.state();
    expect(st.commentary[1]).toBe('four'); expect(st.chat).toHaveLength(1); expect(st.leaderboard).toHaveLength(1);
    s.stop(); w.drop(); vi.advanceTimersByTime(9000); expect(FakeWs.all).toHaveLength(1);
  });
});
