import { describe, expect, it } from 'vitest';
import { ago, compact, fmtDuration, fmtUsd, intervalLatency, isStale, oversLabel, pct, pollDelay, sparkPoints } from './format';

describe('admin formatters', () => {
  it('pollDelay backs off and caps', () => {
    expect([0, 1, 2, 3, 10].map(pollDelay)).toEqual([5000, 5000, 10000, 20000, 60000]);
  });
  it('fmtDuration picks the two largest units', () => {
    expect(fmtDuration(42)).toBe('42s');
    expect(fmtDuration(125)).toBe('2m 5s');
    expect(fmtDuration(3 * 3600 + 120)).toBe('3h 2m');
    expect(fmtDuration(90000)).toBe('1d 1h');
    expect(fmtDuration(null)).toBe('–');
  });
  it('isStale only for demo past 10 s', () => {
    expect(isStale('demo', 11)).toBe(true);
    expect(isStale('demo', 10)).toBe(false);
    expect(isStale('demo', null)).toBe(false);
    expect(isStale('live-ind-eng', 300)).toBe(false);
  });
  it('oversLabel rolls the sixth ball into the next over', () => {
    expect(oversLabel(3, 2)).toBe('3.2');
    expect(oversLabel(3, 6)).toBe('4.0');
    expect(oversLabel(null, null)).toBe('–');
  });
  it('pct clamps and handles a zero limit', () => {
    expect(pct(3, 8)).toBe(38);
    expect(pct(9, 8)).toBe(100);
    expect(pct(1, 0)).toBe(0);
  });
  it('fmtUsd', () => {
    expect(fmtUsd(7.5)).toBe('$7.50');
    expect(fmtUsd(0.0123)).toBe('$0.0123');
    expect(fmtUsd(null)).toBe('–');
  });
  it('compact', () => {
    expect([0, 950, 1200, 13049, 1_400_000, null].map(compact)).toEqual(['0', '950', '1.2k', '13k', '1.4M', '–']);
  });
  it('ago', () => {
    expect([0, 12, 180, 7300, null].map(ago)).toEqual(['just now', '12 s ago', '3 min ago', '2 h ago', '–']);
  });
  it('sparkPoints scales to the box and skips gaps', () => {
    expect(sparkPoints([0, 5, 10], 20, 10)).toBe('0,10 10,5 20,0');
    expect(sparkPoints([2, null, 2], 20, 10)).toBe('0,0 20,0');
    expect(sparkPoints([3], 20, 10)).toBe('');
  });
  it('intervalLatency uses only new calls', () => {
    expect(intervalLatency({ calls: 2, latencyMsTotal: 1000 }, { calls: 4, latencyMsTotal: 1600 })).toBe(300);
    expect(intervalLatency({ calls: 2, latencyMsTotal: 1000 }, { calls: 2, latencyMsTotal: 1000 })).toBeNull();
    expect(intervalLatency(null, null)).toBeNull();
  });
});
