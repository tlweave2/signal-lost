import { describe, expect, it } from 'vitest';
import { Rng } from '../src/logic/rng';
import { applyUpgrade, baseStats, rollChoices, stacksOf, UPGRADES } from '../src/logic/upgrades';

describe('upgrades', () => {
  it('applies without mutating the input', () => {
    const s = baseStats(100, 100);
    const n = applyUpgrade(s, 'battery');
    expect(n.batteryMax).toBe(135);
    expect(s.batteryMax).toBe(100);
    expect(stacksOf(n, 'battery')).toBe(1);
  });

  it('caps stacks', () => {
    let s = baseStats(100, 100);
    for (let i = 0; i < 10; i++) s = applyUpgrade(s, 'dash');
    expect(stacksOf(s, 'dash')).toBe(2);
  });

  it('flares unlock and add charges', () => {
    const s = applyUpgrade(baseStats(100, 100), 'flare');
    expect(s.flaresUnlocked).toBe(true);
    expect(s.flareCharges).toBe(3);
  });

  it('rolls distinct choices', () => {
    const picks = rollChoices(baseStats(100, 100), new Rng(5), 3);
    expect(picks).toHaveLength(3);
    expect(new Set(picks).size).toBe(3);
  });

  it('never offers maxed upgrades', () => {
    let s = baseStats(100, 100);
    for (const u of UPGRADES) if (u.id !== 'damage') for (let i = 0; i < u.maxStacks; i++) s = applyUpgrade(s, u.id);
    for (let seed = 0; seed < 20; seed++) expect(rollChoices(s, new Rng(seed), 3)).toEqual(['damage']);
  });
});
