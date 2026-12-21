import { describe, expect, it } from 'vitest';
const { numbersGrounded } = await import('../src/ai/grounding.js');

describe('numbersGrounded', () => {
  const data = { topScorer: { name: 'Rahul', runs: 45 }, rate: 8.5, overs: '12.3', list: [1, 2, 3] };
  it('accepts numbers present in data', () => {
    expect(numbersGrounded('Rahul scored 45', data)).toBe(true);
    expect(numbersGrounded('run rate 8.5', { r: 8.5 })).toBe(true);
    expect(numbersGrounded('after 12.3 overs', data)).toBe(true);
  });
  it('rejects invented numbers', () => {
    expect(numbersGrounded('Rahul scored 46', data)).toBe(false);
    expect(numbersGrounded('scored 4', data)).toBe(false); // substring of 45 is not a token
    expect(numbersGrounded('12 overs', data)).toBe(false);
  });
  it('no numbers is fine; ordinals ignored; trailing period and commas handled', () => {
    expect(numbersGrounded('He is the top scorer', data)).toBe(true);
    expect(numbersGrounded('in the 1st innings', { x: 0 })).toBe(true);
    expect(numbersGrounded('Rahul scored 45.', data)).toBe(true);
    expect(numbersGrounded('scored 1,200', { r: 1200 })).toBe(true);
  });
});
