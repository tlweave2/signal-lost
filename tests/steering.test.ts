import { describe, expect, it } from 'vitest';
import { arrive, avoidCircle, separation, steer } from '../src/logic/steering';
import { inCone, len } from '../src/logic/vec';

describe('steering', () => {
  it('arrive points at the target at max speed', () => {
    const v = arrive({ x: 0, y: 0 }, { x: 100, y: 0 }, 50);
    expect(v.x).toBeCloseTo(50);
    expect(v.y).toBeCloseTo(0);
  });

  it('separation pushes apart', () => {
    const f = separation({ x: 0, y: 0 }, [{ x: 10, y: 0 }], 30);
    expect(f.x).toBeLessThan(0);
  });

  it('avoidCircle is zero outside the margin and pushes out inside', () => {
    expect(len(avoidCircle({ x: 500, y: 0 }, { x: 0, y: 0 }, 100, 50))).toBe(0);
    expect(avoidCircle({ x: 50, y: 0 }, { x: 0, y: 0 }, 100, 50).x).toBeGreaterThan(0);
  });

  it('steer limits the turn per frame', () => {
    const v = steer({ x: 0, y: 0 }, { x: 100, y: 0 }, 10, 1);
    expect(len(v)).toBeCloseTo(10);
  });

  it('inCone respects angle and range', () => {
    const o = { x: 0, y: 0 };
    expect(inCone(o, 0, Math.PI / 6, 100, { x: 50, y: 5 })).toBe(true);
    expect(inCone(o, 0, Math.PI / 6, 100, { x: 0, y: 50 })).toBe(false);
    expect(inCone(o, 0, Math.PI / 6, 100, { x: 150, y: 0 })).toBe(false);
  });
});
