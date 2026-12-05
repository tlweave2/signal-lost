/** One fixed palette so every sprite, light and UI element belongs to the same game. */
export const PALETTE = {
  night: 0x05080d,
  ground: '#1a2722',
  groundDark: '#121c18',
  groundLight: '#233329',
  grass: '#25382a',
  dirt: '#3a3426',
  dirtDark: '#2b261c',
  steel: '#7d8894',
  steelDark: '#3f4751',
  concrete: '#4b5056',
  hull: '#323843',
  hullLight: '#4c5462',
  hullDark: '#1d2128',

  // Light colors (numbers for tints)
  flashlight: 0xffd8a0,
  towerLight: 0x5ef2ff,
  flareLight: 0xff5a7a,
  muzzle: 0xffcf6b,
  enemy: 0xff3b4e,
  jammer: 0xc04bff,
  carrier: 0xff7a2a,
  salvage: 0x9dff6a,
  kit: 0xffb347,

  // CSS strings for UI
  uiText: '#e8f1f2',
  uiDim: '#8fa3a8',
  uiCyan: '#5ef2ff',
  uiWarm: '#ffc46b',
  uiRed: '#ff4d5e',
  uiGreen: '#9dff6a',
  uiPanel: 'rgba(8, 14, 20, 0.82)',
} as const;

export const FONT = '"Rajdhani", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
export const MONO = '"JetBrains Mono", "Consolas", "Menlo", monospace';

export function hex(n: number): string {
  return `#${n.toString(16).padStart(6, '0')}`;
}
