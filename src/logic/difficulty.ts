import type { DroneKind } from '../config/tuning';
import type { Rng } from './rng';

export interface WaveContext {
  towersOnline: number;
  totalTowers: number;
  /** 1-based stage just completed (1..3) on the tower being repaired. */
  stage: number;
  isFinalTower: boolean;
  fullRun: boolean;
}

/** Which drone types can appear, given how far the run has gone. */
export function unlockedKinds(towersOnline: number, fullRun: boolean): DroneKind[] {
  const kinds: DroneKind[] = ['scout'];
  if (towersOnline >= 1) kinds.push('gunner');
  if (fullRun && towersOnline >= 2) kinds.push('jammer');
  if (fullRun && towersOnline >= 3) kinds.push('carrier');
  return kinds;
}

const KIND_WEIGHT: Record<DroneKind, number> = {
  scout: 10,
  gunner: 4.5,
  jammer: 2,
  carrier: 0.9,
  guardian: 0,
};

/** Size of the wave a repair stage sets off. Grows with towers online and stage. */
export function waveSize(ctx: WaveContext): number {
  const base = 3 + ctx.towersOnline * 1.6 + (ctx.stage - 1) * 1.4;
  const finalBonus = ctx.isFinalTower ? 4 : 0;
  return Math.round(base + finalBonus);
}

export function buildWave(ctx: WaveContext, rng: Rng): DroneKind[] {
  const kinds = unlockedKinds(ctx.towersOnline, ctx.fullRun);
  const size = waveSize(ctx);
  const wave: DroneKind[] = [];
  let carriers = 0;
  let jammers = 0;
  for (let i = 0; i < size; i++) {
    let kind = rng.weighted(kinds, (k) => KIND_WEIGHT[k]);
    if (kind === 'carrier' && carriers >= 1 + Math.floor(ctx.towersOnline / 4)) kind = 'gunner';
    if (kind === 'jammer' && jammers >= 2) kind = 'scout';
    if (kind === 'carrier') carriers++;
    if (kind === 'jammer') jammers++;
    wave.push(kind);
  }
  // Every stage after the first on a tower worth jamming gets at least one jammer.
  if (kinds.includes('jammer') && ctx.stage >= 2 && jammers === 0) wave[0] = 'jammer';
  return wave;
}

/** Seconds between ambient patrol spawns; the swarm notices you as towers come online. */
export function patrolInterval(towersOnline: number, base: number, min: number): number {
  return Math.max(min, base * Math.pow(0.84, towersOnline));
}

export function maxPatrols(towersOnline: number, base: number, perTower: number): number {
  return base + towersOnline * perTower;
}

/** Drone health scales gently so late drones need a second burst. */
export function healthScale(towersOnline: number): number {
  return 1 + towersOnline * 0.08;
}
