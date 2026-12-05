import { sfx } from '../audio/sfx';
import { applyRun, loadRecords, saveRecords, type KeyValueStore, type Records, type RecordUpdate, type RunResult } from '../logic/records';
import { loadSettings, saveSettings, type Settings } from '../logic/settings';

const memory: KeyValueStore = { getItem: () => null, setItem: () => undefined };

/** localStorage can be missing, or throw in a sandboxed frame; fall back to memory. */
function pickStore(): KeyValueStore {
  try {
    const ls = typeof window !== 'undefined' ? window.localStorage : undefined;
    if (!ls) return memory;
    const probe = 'signal-lost.probe';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    return memory;
  }
}

const store = pickStore();

let settings: Settings = loadSettings(store);
let records: Records = loadRecords(store);

export function getSettings(): Settings {
  return settings;
}

export function updateSettings(patch: Partial<Settings>): Settings {
  settings = { ...settings, ...patch };
  saveSettings(store, settings);
  applyAudio();
  return settings;
}

export function applyAudio(): void {
  sfx.setVolumes(settings.masterVolume, settings.sfxVolume, settings.ambienceVolume);
}

export function getRecords(): Records {
  return records;
}

export function recordRun(result: RunResult): RecordUpdate {
  const out = applyRun(records, result);
  records = out.records;
  saveRecords(store, records);
  return out.update;
}

/** Debug tools are on in dev builds, or with ?debug in the address. */
export const DEBUG = import.meta.env.DEV || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug'));
