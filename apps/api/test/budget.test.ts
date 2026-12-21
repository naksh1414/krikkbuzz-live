import { describe, expect, it } from 'vitest';
import { LlmBudget, LlmBudgetError } from '../src/ai/budget.js';
import { moderate, shouldAskLlm } from '../src/chat/moderation.js';

let t = 0;
const clock = () => t;
const mk = (opts: { rpm?: number; rpd?: number } = {}, fail?: () => Error | undefined) => {
  let calls = 0;
  const inner = { complete: async () => { calls++; const e = fail?.(); if (e) throw e; return '{"abusive":false}'; } };
  return { b: new LlmBudget(inner, { ...opts, now: clock }), calls: () => calls };
};
const call = (b: LlmBudget, priority: any) => b.complete({ system: '', user: '', priority }).then(() => 'ok', (e) => (e instanceof LlmBudgetError ? 'refused' : 'err'));

describe('LlmBudget', () => {
  it('starves commentary before ask', async () => {
    t = 0;
    const { b, calls } = mk({ rpm: 8, rpd: 100 });
    for (let i = 0; i < 4; i++) expect(await call(b, 'commentary')).toBe('ok'); // free 8 -> 4
    expect(await call(b, 'commentary')).toBe('refused'); // needs more than 50% free
    expect(await call(b, 'moderation')).toBe('ok'); // free 4 > 40%
    expect(await call(b, 'moderation')).toBe('refused'); // free 3 <= 3.2
    for (let i = 0; i < 3; i++) expect(await call(b, 'ask')).toBe('ok'); // reserve is for ask
    expect(await call(b, 'ask')).toBe('refused');
    expect(calls()).toBe(8);
    t = 60_001;
    expect(await call(b, 'commentary')).toBe('ok');
  });

  it('enforces the daily cap and reopens after 24h', async () => {
    t = 0;
    const { b, calls } = mk({ rpm: 100, rpd: 3 });
    for (let i = 0; i < 3; i++) expect(await call(b, 'ask')).toBe('ok');
    t = 120_000;
    expect(await call(b, 'ask')).toBe('refused');
    expect(b.state()).toMatchObject({ dayRemaining: 0 });
    t = 86_400_001;
    expect(await call(b, 'ask')).toBe('ok');
    expect(calls()).toBe(4);
  });

  it('opens the circuit on 429 using Retry-After, then closes', async () => {
    t = 0;
    let fail: Error | undefined = Object.assign(new Error('llm http 429'), { status: 429, retryAfterMs: 30_000 });
    const { b, calls } = mk({}, () => fail);
    expect(await call(b, 'ask')).toBe('err');
    fail = undefined;
    t = 29_000;
    expect(await call(b, 'ask')).toBe('refused');
    expect(b.state().circuit).toBe('open');
    expect(calls()).toBe(1);
    t = 30_001;
    expect(await call(b, 'ask')).toBe('ok');
    expect(b.state().circuit).toBe('closed');
  });
});

describe('moderation gating', () => {
  it('gates plausible insults only', () => {
    for (const s of ['what a shot', 'six!!', 'Kohli is class', 'GO INDIA', 'brilliant bowling']) expect(shouldAskLlm(s), s).toBe(false);
    for (const s of ['you are trash', 'u suck', 'ur team is bad', 'shut up ya', 'what is this!!!', 'x'.repeat(61), 'THIS UMPIRE IS COMPLETELY BLIND']) expect(shouldAskLlm(s), s).toBe(true);
  });

  it('skips the llm for ordinary chatter and caches verdicts', async () => {
    let n = 0;
    const llm = { complete: async () => { n++; return '{"abusive":true}'; } };
    expect(await moderate('what a shot', llm)).toEqual({ ok: true });
    expect(n).toBe(0);
    expect((await moderate('You are  trash', llm)).ok).toBe(false);
    expect((await moderate('you are trash', llm)).ok).toBe(false);
    expect(n).toBe(1);
  });
});
