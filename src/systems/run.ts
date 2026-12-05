import Phaser from 'phaser';
import type { MapData } from '../logic/mapgen';
import type { PlayerStats, UpgradeId } from '../logic/upgrades';

export type RunMode = 'short' | 'full';
export type MapKind = 'classic' | 'random';

export interface RunConfig {
  mode: RunMode;
  map: MapKind;
  seed: number;
}

export interface TowerView {
  x: number;
  y: number;
  final: boolean;
  state: 'dead' | 'repairing' | 'online';
  stagesDone: number;
  stageFraction: number;
  jammed: boolean;
  locked: boolean;
}

/** Everything the HUD needs to draw, written by the game scene each frame. */
export interface RunState {
  config: RunConfig;
  map: MapData;
  health: number;
  maxHealth: number;
  battery: number;
  batteryMax: number;
  lightOn: boolean;
  flares: number;
  flaresUnlocked: boolean;
  stats: PlayerStats;
  towers: TowerView[];
  towersOnline: number;
  elapsed: number;
  dronesDestroyed: number;
  damageTaken: number;
  lightOnSeconds: number;
  player: { x: number; y: number };
  cameraView: { x: number; y: number; w: number; h: number };
  explored: (x: number, y: number) => boolean;
  guardian: { hp: number; maxHp: number } | null;
  nearTower: TowerView | null;
  over: boolean;
}

export interface BannerEvent {
  title: string;
  sub?: string;
  tone: 'info' | 'warn' | 'good';
}

/** Events from the game scene to the HUD and overlays. */
export const runEvents = new Phaser.Events.EventEmitter();

export const RunEvent = {
  Banner: 'banner',
  Hint: 'hint',
  HideHint: 'hide-hint',
  Hurt: 'hurt',
  UpgradeOffered: 'upgrade-offered',
  UpgradeChosen: 'upgrade-chosen',
  RunEnded: 'run-ended',
} as const;

export interface UpgradeOffer {
  choices: UpgradeId[];
}
