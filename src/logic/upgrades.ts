import type { Rng } from './rng';

export type UpgradeId =
  | 'fireRate'
  | 'damage'
  | 'pierce'
  | 'dash'
  | 'battery'
  | 'repairSpeed'
  | 'maxHealth'
  | 'turret'
  | 'flare';

export interface PlayerStats {
  fireIntervalMult: number;
  damageMult: number;
  pierce: number;
  dashDistanceMult: number;
  batteryMax: number;
  repairSpeedMult: number;
  maxHealth: number;
  turretLevel: number;
  flareCharges: number;
  flaresUnlocked: boolean;
  stacks: Partial<Record<UpgradeId, number>>;
}

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  blurb: string;
  maxStacks: number;
  weight: number;
  apply: (s: PlayerStats) => void;
}

export function baseStats(maxHealth: number, batteryMax: number): PlayerStats {
  return {
    fireIntervalMult: 1,
    damageMult: 1,
    pierce: 0,
    dashDistanceMult: 1,
    batteryMax,
    repairSpeedMult: 1,
    maxHealth,
    turretLevel: 0,
    flareCharges: 0,
    flaresUnlocked: false,
    stacks: {},
  };
}

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'fireRate',
    name: 'Rewired Trigger',
    blurb: 'Fire 18% faster.',
    maxStacks: 4,
    weight: 10,
    apply: (s) => {
      s.fireIntervalMult *= 0.82;
    },
  },
  {
    id: 'damage',
    name: 'Hot Rounds',
    blurb: 'Shots deal 25% more damage.',
    maxStacks: 4,
    weight: 10,
    apply: (s) => {
      s.damageMult *= 1.25;
    },
  },
  {
    id: 'pierce',
    name: 'Rail Slugs',
    blurb: 'Shots pass through one more drone.',
    maxStacks: 3,
    weight: 7,
    apply: (s) => {
      s.pierce += 1;
    },
  },
  {
    id: 'dash',
    name: 'Kick Boots',
    blurb: 'Dash 35% farther.',
    maxStacks: 2,
    weight: 6,
    apply: (s) => {
      s.dashDistanceMult *= 1.35;
    },
  },
  {
    id: 'battery',
    name: 'Spare Cells',
    blurb: '+35 battery capacity.',
    maxStacks: 3,
    weight: 8,
    apply: (s) => {
      s.batteryMax += 35;
    },
  },
  {
    id: 'repairSpeed',
    name: 'Field Kit',
    blurb: 'Repair 30% faster.',
    maxStacks: 3,
    weight: 8,
    apply: (s) => {
      s.repairSpeedMult *= 1.3;
    },
  },
  {
    id: 'maxHealth',
    name: 'Plated Vest',
    blurb: '+25 max health, and heal 25.',
    maxStacks: 4,
    weight: 8,
    apply: (s) => {
      s.maxHealth += 25;
    },
  },
  {
    id: 'turret',
    name: 'Tower Sentry',
    blurb: 'Online towers shoot nearby drones. Stacks fire faster.',
    maxStacks: 3,
    weight: 6,
    apply: (s) => {
      s.turretLevel += 1;
    },
  },
  {
    id: 'flare',
    name: 'Signal Flares',
    blurb: 'Gain 3 flares (Q): light an area and pull drones to it.',
    maxStacks: 3,
    weight: 6,
    apply: (s) => {
      s.flaresUnlocked = true;
      s.flareCharges += 3;
    },
  },
];

export function getUpgrade(id: UpgradeId): UpgradeDef {
  const def = UPGRADES.find((u) => u.id === id);
  if (!def) throw new Error(`unknown upgrade ${id}`);
  return def;
}

export function stacksOf(stats: PlayerStats, id: UpgradeId): number {
  return stats.stacks[id] ?? 0;
}

/** Returns a new stats object with the upgrade applied (input is not mutated). */
export function applyUpgrade(stats: PlayerStats, id: UpgradeId): PlayerStats {
  const def = getUpgrade(id);
  if (stacksOf(stats, id) >= def.maxStacks) return stats;
  const next: PlayerStats = { ...stats, stacks: { ...stats.stacks } };
  def.apply(next);
  next.stacks[id] = stacksOf(stats, id) + 1;
  return next;
}

/** Rolls `count` different upgrades the player hasn't maxed, weighted by rarity. */
export function rollChoices(stats: PlayerStats, rng: Rng, count = 3, pool: readonly UpgradeDef[] = UPGRADES): UpgradeId[] {
  const available = pool.filter((u) => stacksOf(stats, u.id) < u.maxStacks);
  const picks: UpgradeId[] = [];
  const remaining = [...available];
  while (picks.length < count && remaining.length > 0) {
    const chosen = rng.weighted(remaining, (u) => u.weight);
    picks.push(chosen.id);
    remaining.splice(remaining.indexOf(chosen), 1);
  }
  return picks;
}
