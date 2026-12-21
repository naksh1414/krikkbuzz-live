import { describe, expect, it } from 'vitest';
const { bucketOf, points } = await import('../src/predictions/scoring.js');

describe('scoring', () => {
  it('bucketOf', () => {
    expect([0, 5, 6, 10, 11, 30].map(bucketOf)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  });
  it('points', () => {
    expect(points('0-5', '6-10')).toBe(3);
    expect(points('0-5', '11+')).toBe(0);
    expect(points('6-10', '0-5')).toBe(3);
    expect(points('6-10', '11+')).toBe(3);
    expect(points('11+', '11+')).toBe(10);
    expect(points('11+', '0-5')).toBe(0);
  });
});
