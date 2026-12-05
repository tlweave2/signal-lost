export interface RepairState {
  /** 0..stages, fractional. Stage n is complete once progress >= n. */
  progress: number;
  stagesDone: number;
}

export interface RepairInput {
  stages: number;
  stageSeconds: number;
  speedMultiplier: number;
  decayPerSecond: number;
  /** Player is inside the ring and holding repair. */
  working: boolean;
  /** A jammer or the guardian is stalling this tower. */
  jammed: boolean;
}

export interface RepairStep {
  state: RepairState;
  stageCompleted: boolean;
  finished: boolean;
}

export function newRepair(): RepairState {
  return { progress: 0, stagesDone: 0 };
}

/**
 * Advances a tower's repair. Progress only moves forward while the player works
 * the ring and nothing jams it. Walking away drains the current stage back
 * toward its start, but never undoes a finished stage.
 */
export function stepRepair(state: RepairState, dt: number, input: RepairInput): RepairStep {
  if (state.stagesDone >= input.stages) {
    return { state, stageCompleted: false, finished: true };
  }
  let progress = state.progress;
  const floor = state.stagesDone;
  if (input.working && !input.jammed) {
    progress += (dt * input.speedMultiplier) / input.stageSeconds;
  } else if (!input.working) {
    progress = Math.max(floor, progress - (dt * input.decayPerSecond) / input.stageSeconds);
  }
  let stagesDone = state.stagesDone;
  let stageCompleted = false;
  if (progress >= stagesDone + 1) {
    stagesDone += 1;
    progress = stagesDone;
    stageCompleted = true;
  }
  const finished = stagesDone >= input.stages;
  return { state: { progress, stagesDone }, stageCompleted, finished };
}

/** Fraction 0..1 of the stage in progress, for the ring meter. */
export function stageFraction(state: RepairState): number {
  return state.progress - state.stagesDone;
}

export function stageSecondsForTier(tier: number, base: number, perTier: number): number {
  return base + perTier * tier;
}
