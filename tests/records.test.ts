import { describe, expect, it } from 'vitest';
import { applyRun, formatTime, loadRecords, saveRecords, type RunResult } from '../src/logic/records';
import { loadSettings, saveSettings, DEFAULT_SETTINGS } from '../src/logic/settings';

const win: RunResult = { mode: 'short', map: 'classic', won: true, seconds: 300, damageTaken: 20, lightOnSeconds: 200, dronesDestroyed: 50, towersOnline: 3 };

function memoryStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe('records', () => {
  it('sets a best time on the first win', () => {
    const { update } = applyRun({}, win);
    expect(update.newBest).toBe(true);
    expect(update.record.bestSeconds).toBe(300);
  });

  it('keeps the faster time', () => {
    const a = applyRun({}, win).records;
    const { update } = applyRun(a, { ...win, seconds: 320 });
    expect(update.newBest).toBe(false);
    expect(update.record.bestSeconds).toBe(300);
  });

  it('losses count runs but not wins or bests', () => {
    const { update } = applyRun({}, { ...win, won: false });
    expect(update.record.runs).toBe(1);
    expect(update.record.wins).toBe(0);
    expect(update.record.bestSeconds).toBeNull();
  });

  it('awards no-damage and ghost once', () => {
    const r1 = applyRun({}, { ...win, damageTaken: 0, lightOnSeconds: 30 });
    expect(r1.update.earnedNoDamage).toBe(true);
    expect(r1.update.earnedGhost).toBe(true);
    const r2 = applyRun(r1.records, { ...win, damageTaken: 0, lightOnSeconds: 30 });
    expect(r2.update.earnedNoDamage).toBe(false);
  });

  it('round-trips through storage and survives junk', () => {
    const store = memoryStore();
    saveRecords(store, applyRun({}, win).records);
    expect(loadRecords(store)['short:classic'].bestSeconds).toBe(300);
    store.setItem('signal-lost.records.v1', '{not json');
    expect(loadRecords(store)).toEqual({});
  });

  it('formats times', () => {
    expect(formatTime(125.37)).toBe('2:05.3');
  });
});

describe('settings', () => {
  it('defaults and clamps', () => {
    const store = memoryStore();
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);
    saveSettings(store, { ...DEFAULT_SETTINGS, masterVolume: 4 });
    expect(loadSettings(store).masterVolume).toBe(1);
  });
});
