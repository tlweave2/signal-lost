import { describe, expect, it } from 'vitest';
import { hashSeed, Rng } from '../src/logic/rng';

describe('Rng', () => {
  it('is deterministic for a seed', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 50; i++) expect(a.next()).toBe(b.next());
  });

  it('stays within [0, 1)', () => {
    const r = new Rng(7);
    for (let i = 0; i < 1000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('int covers both ends inclusively', () => {
    const r = new Rng(3);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) seen.add(r.int(1, 3));
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });

  it('weighted never picks zero-weight items', () => {
    const r = new Rng(9);
    for (let i = 0; i < 300; i++) expect(r.weighted(['a', 'b'], (x) => (x === 'a' ? 0 : 1))).toBe('b');
  });

  it('hashSeed is stable', () => {
    expect(hashSeed('valley')).toBe(hashSeed('valley'));
    expect(hashSeed('valley')).not.toBe(hashSeed('valley2'));
  });
});
