import { describe, expect, it } from 'vitest';
import { canSpend, stepBattery } from '../src/logic/battery';

const base = { max: 100, drainPerSecond: 4, rechargeDark: 6, rechargeTowerLight: 20 };

describe('stepBattery', () => {
  it('drains with the light on', () => {
    expect(stepBattery(50, 1, { ...base, lightOn: true, inTowerLight: false })).toBe(46);
  });
  it('recharges in the dark with the light off', () => {
    expect(stepBattery(50, 1, { ...base, lightOn: false, inTowerLight: false })).toBe(56);
  });
  it('recharges fast in tower light even with the light on', () => {
    expect(stepBattery(50, 1, { ...base, lightOn: true, inTowerLight: true })).toBe(70);
  });
  it('clamps to [0, max]', () => {
    expect(stepBattery(2, 1, { ...base, lightOn: true, inTowerLight: false })).toBe(0);
    expect(stepBattery(99, 1, { ...base, lightOn: false, inTowerLight: true })).toBe(100);
  });
  it('canSpend checks cost', () => {
    expect(canSpend(10, 14)).toBe(false);
    expect(canSpend(14, 14)).toBe(true);
  });
});
