import type { KeyValueStore } from './records';

export interface Settings {
  masterVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  screenShake: boolean;
  bloom: boolean;
  showFps: boolean;
}

const KEY = 'signal-lost.settings.v1';

export const DEFAULT_SETTINGS: Settings = {
  masterVolume: 0.8,
  sfxVolume: 0.9,
  ambienceVolume: 0.6,
  screenShake: true,
  bloom: true,
  showFps: false,
};

export function loadSettings(store: KeyValueStore): Settings {
  try {
    const raw = store.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return sanitize({ ...DEFAULT_SETTINGS, ...parsed });
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(store: KeyValueStore, s: Settings): void {
  try {
    store.setItem(KEY, JSON.stringify(sanitize(s)));
  } catch {
    // ignore storage failures
  }
}

function unit(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
}

export function sanitize(s: Settings): Settings {
  return {
    masterVolume: unit(s.masterVolume, DEFAULT_SETTINGS.masterVolume),
    sfxVolume: unit(s.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    ambienceVolume: unit(s.ambienceVolume, DEFAULT_SETTINGS.ambienceVolume),
    screenShake: typeof s.screenShake === 'boolean' ? s.screenShake : DEFAULT_SETTINGS.screenShake,
    bloom: typeof s.bloom === 'boolean' ? s.bloom : DEFAULT_SETTINGS.bloom,
    showFps: typeof s.showFps === 'boolean' ? s.showFps : DEFAULT_SETTINGS.showFps,
  };
}
