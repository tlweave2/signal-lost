export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface RunResult {
  mode: 'short' | 'full';
  map: 'classic' | 'random';
  won: boolean;
  seconds: number;
  damageTaken: number;
  lightOnSeconds: number;
  dronesDestroyed: number;
  towersOnline: number;
}

export interface ModeRecord {
  bestSeconds: number | null;
  wins: number;
  runs: number;
  noDamageWin: boolean;
  ghostWin: boolean;
  mostDrones: number;
}

export type Records = Record<string, ModeRecord>;

export interface RecordUpdate {
  newBest: boolean;
  earnedNoDamage: boolean;
  earnedGhost: boolean;
  record: ModeRecord;
}

const KEY = 'signal-lost.records.v1';
/** A win with the flashlight on for less than this share of the run earns the Ghost record. */
export const GHOST_LIGHT_SHARE = 0.25;

export function recordKey(mode: RunResult['mode'], map: RunResult['map']): string {
  return `${mode}:${map}`;
}

export function emptyRecord(): ModeRecord {
  return { bestSeconds: null, wins: 0, runs: 0, noDamageWin: false, ghostWin: false, mostDrones: 0 };
}

export function loadRecords(store: KeyValueStore): Records {
  try {
    const raw = store.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Records) : {};
  } catch {
    return {};
  }
}

export function isGhost(result: RunResult): boolean {
  return result.seconds > 0 && result.lightOnSeconds / result.seconds < GHOST_LIGHT_SHARE;
}

/** Pure: folds one finished run into the records. */
export function applyRun(records: Records, result: RunResult): { records: Records; update: RecordUpdate } {
  const key = recordKey(result.mode, result.map);
  const prev = records[key] ?? emptyRecord();
  const rec: ModeRecord = { ...prev, runs: prev.runs + 1, mostDrones: Math.max(prev.mostDrones, result.dronesDestroyed) };
  let newBest = false;
  let earnedNoDamage = false;
  let earnedGhost = false;
  if (result.won) {
    rec.wins += 1;
    if (rec.bestSeconds === null || result.seconds < rec.bestSeconds) {
      rec.bestSeconds = result.seconds;
      newBest = true;
    }
    if (result.damageTaken === 0 && !prev.noDamageWin) {
      rec.noDamageWin = true;
      earnedNoDamage = true;
    }
    if (isGhost(result) && !prev.ghostWin) {
      rec.ghostWin = true;
      earnedGhost = true;
    }
  }
  return { records: { ...records, [key]: rec }, update: { newBest, earnedNoDamage, earnedGhost, record: rec } };
}

export function saveRecords(store: KeyValueStore, records: Records): void {
  try {
    store.setItem(KEY, JSON.stringify(records));
  } catch {
    // Storage can be full or blocked (private mode); records are a nice-to-have.
  }
}

export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const t = Math.floor((seconds * 10) % 10);
  return `${m}:${s.toString().padStart(2, '0')}.${t}`;
}
