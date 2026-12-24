import { expect, it } from 'vitest';
import { latestSummaries } from '../src/api';

const r = (cycle: number, innings: number, highlights: string[] = ['a']) => ({ cycle, innings, text: '', highlights });

it('keeps the newest cycle, ordered by innings, without empty rows', () => {
  expect(latestSummaries([r(0, 1), r(1, 2), r(1, 1), r(1, 3, [])]).map((x) => [x.cycle, x.innings])).toEqual([[1, 1], [1, 2]]);
  expect(latestSummaries([])).toEqual([]);
});
