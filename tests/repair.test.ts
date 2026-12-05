import { describe, expect, it } from 'vitest';
import { newRepair, stageFraction, stepRepair, type RepairInput } from '../src/logic/repair';

const input: RepairInput = { stages: 3, stageSeconds: 10, speedMultiplier: 1, decayPerSecond: 0.5, working: true, jammed: false };

describe('stepRepair', () => {
  it('fills a stage while working', () => {
    const r = stepRepair(newRepair(), 5, input);
    expect(stageFraction(r.state)).toBeCloseTo(0.5);
    expect(r.stageCompleted).toBe(false);
  });

  it('completes a stage exactly once', () => {
    let s = newRepair();
    let completions = 0;
    for (let i = 0; i < 110; i++) {
      const r = stepRepair(s, 0.1, input);
      if (r.stageCompleted) completions++;
      s = r.state;
    }
    expect(completions).toBe(1);
    expect(s.stagesDone).toBe(1);
  });

  it('does not progress while jammed', () => {
    const r = stepRepair({ progress: 0.4, stagesDone: 0 }, 3, { ...input, jammed: true });
    expect(r.state.progress).toBeCloseTo(0.4);
  });

  it('decays when the player leaves but never below the finished stage', () => {
    const r = stepRepair({ progress: 1.3, stagesDone: 1 }, 100, { ...input, working: false });
    expect(r.state.progress).toBe(1);
    expect(r.state.stagesDone).toBe(1);
  });

  it('upgrades speed it up', () => {
    const r = stepRepair(newRepair(), 5, { ...input, speedMultiplier: 2 });
    expect(r.stageCompleted).toBe(true);
  });

  it('reports finished after the last stage', () => {
    const r = stepRepair({ progress: 2.95, stagesDone: 2 }, 1, input);
    expect(r.finished).toBe(true);
    expect(r.stageCompleted).toBe(true);
  });
});
