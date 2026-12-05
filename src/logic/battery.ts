export interface BatteryInput {
  lightOn: boolean;
  inTowerLight: boolean;
  max: number;
  drainPerSecond: number;
  rechargeDark: number;
  rechargeTowerLight: number;
}

/**
 * One battery powers the flashlight and the dash. Light on drains it,
 * light off recharges it, and standing in a lit tower's zone recharges it fast
 * (even with the light on).
 */
export function stepBattery(level: number, dt: number, input: BatteryInput): number {
  let delta: number;
  if (input.inTowerLight) {
    delta = input.rechargeTowerLight;
  } else if (input.lightOn) {
    delta = -input.drainPerSecond;
  } else {
    delta = input.rechargeDark;
  }
  return clamp(level + delta * dt, 0, input.max);
}

export function canSpend(level: number, cost: number): boolean {
  return level >= cost;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}
