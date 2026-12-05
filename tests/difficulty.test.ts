import { describe, expect, it } from 'vitest';
import { buildWave, healthScale, patrolInterval, unlockedKinds, waveSize } from '../src/logic/difficulty';
import { Rng } from '../src/logic/rng';

describe('difficulty', () => {
  it('unlocks drones as towers come online', () => {
    expect(unlockedKinds(0, true)).toEqual(['scout']);
    expect(unlockedKinds(1, true)).toEqual(['scout', 'gunner']);
    expect(unlockedKinds(3, true)).toEqual(['scout', 'gunner', 'jammer', 'carrier']);
    expect(unlockedKinds(5, false)).toEqual(['scout', 'gunner']);
  });

  it('waves grow with towers online and stage', () => {
    const small = waveSize({ towersOnline: 0, totalTowers: 3, stage: 1, isFinalTower: false, fullRun: false });
    const big = waveSize({ towersOnline: 4, totalTowers: 7, stage: 3, isFinalTower: true, fullRun: true });
    expect(big).toBeGreaterThan(small);
  });

  it('builds waves only from unlocked kinds', () => {
    const rng = new Rng(1);
    const wave = buildWave({ towersOnline: 1, totalTowers: 3, stage: 2, isFinalTower: false, fullRun: false }, rng);
    expect(wave.every((k) => k === 'scout' || k === 'gunner')).toBe(true);
  });

  it('adds a jammer on later stages once jammers are unlocked', () => {
    for (let seed = 0; seed < 30; seed++) {
      const wave = buildWave({ towersOnline: 2, totalTowers: 7, stage: 2, isFinalTower: false, fullRun: true }, new Rng(seed));
      expect(wave).toContain('jammer');
    }
  });

  it('patrols get more frequent but respect the floor', () => {
    expect(patrolInterval(3, 8, 3)).toBeLessThan(patrolInterval(0, 8, 3));
    expect(patrolInterval(50, 8, 3)).toBe(3);
  });

  it('health scale grows', () => {
    expect(healthScale(4)).toBeGreaterThan(healthScale(0));
  });
});
