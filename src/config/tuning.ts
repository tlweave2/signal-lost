/**
 * Every balance number in the game lives here, so tuning is a one-file edit.
 * The debug panel (backtick key in dev builds) edits these values live.
 */
export const TUNING = {
  world: {
    cellSize: 64,
    fogCell: 16,
  },
  player: {
    speed: 230,
    maxHealth: 100,
    invulnAfterHit: 0.7,
    dashSpeed: 720,
    dashDuration: 0.16,
    dashCooldown: 0.65,
    dashBatteryCost: 14,
    personalLightRadius: 120,
    flashlightRange: 520,
    flashlightAngleDeg: 62,
  },
  gun: {
    fireInterval: 0.14,
    bulletSpeed: 1050,
    bulletDamage: 10,
    bulletLife: 0.7,
    spreadDeg: 2.5,
  },
  battery: {
    max: 100,
    drainPerSecond: 3.2,
    rechargeDark: 7,
    rechargeTowerLight: 22,
    cellRestore: 22,
  },
  repair: {
    stages: 3,
    baseStageSeconds: 7,
    perTierStageSeconds: 1.1,
    decayPerSecond: 0.35,
    ringRadius: 92,
  },
  tower: {
    lightRadius: 300,
    revealRadius: 620,
    turretRange: 330,
    turretInterval: 1.15,
    turretDamage: 9,
  },
  salvage: {
    lifetime: 6.5,
    cellDropChance: 0.45,
    kitDropChance: 0.11,
    kitHeal: 18,
    /** Health restored when a tower comes online. */
    towerHeal: 30,
  },
  detection: {
    lightOnRange: 560,
    lightOffRange: 150,
    gunshotRange: 330,
    loseTrackSeconds: 2.5,
  },
  flare: {
    duration: 7,
    radius: 260,
    throwDistance: 320,
  },
  spawns: {
    patrolInterval: 7.5,
    patrolIntervalMin: 3.2,
    maxPatrols: 6,
    maxPatrolsPerTower: 2,
    maxDrones: 70,
  },
} as const;

export type Tuning = typeof TUNING;

export interface DroneSpec {
  hp: number;
  speed: number;
  radius: number;
  contactDamage: number;
  score: number;
}

export const DRONES: Record<'scout' | 'gunner' | 'jammer' | 'carrier' | 'guardian', DroneSpec> = {
  scout: { hp: 14, speed: 250, radius: 13, contactDamage: 7, score: 10 },
  gunner: { hp: 34, speed: 150, radius: 17, contactDamage: 6, score: 25 },
  jammer: { hp: 46, speed: 120, radius: 17, contactDamage: 6, score: 40 },
  carrier: { hp: 140, speed: 70, radius: 30, contactDamage: 14, score: 80 },
  guardian: { hp: 1500, speed: 95, radius: 62, contactDamage: 22, score: 1000 },
};

export type DroneKind = keyof typeof DRONES;
