import { Rng } from './rng';
import { dist, distToSegment, type Vec } from './vec';

export type ObstacleKind = 'rock' | 'tree' | 'crate' | 'pole' | 'wreck';
export type DecorKind = 'tuft' | 'pebbles' | 'puddle' | 'debris' | 'bush';

export interface Obstacle {
  kind: ObstacleKind;
  x: number;
  y: number;
  r: number;
  variant: number;
  rot: number;
}

export interface Decor {
  kind: DecorKind;
  x: number;
  y: number;
  variant: number;
  rot: number;
  scale: number;
}

export interface TowerSite {
  x: number;
  y: number;
  /** 0 = closest to the start; the final tower has the highest tier. */
  tier: number;
  final: boolean;
}

export interface MapData {
  seed: number;
  width: number;
  height: number;
  start: Vec;
  towers: TowerSite[];
  roads: Vec[][];
  obstacles: Obstacle[];
  decor: Decor[];
}

export interface MapOptions {
  towerCount: number;
  density?: number;
}

export const CLASSIC_SEED = 20261205;

const OBSTACLE_SIZE: Record<ObstacleKind, [number, number]> = {
  tree: [30, 46],
  rock: [20, 42],
  crate: [18, 22],
  pole: [9, 11],
  wreck: [40, 46],
};

const OBSTACLE_WEIGHT: Record<ObstacleKind, number> = {
  tree: 38,
  rock: 32,
  crate: 8,
  pole: 5,
  wreck: 3,
};

export function mapSize(towerCount: number): { width: number; height: number } {
  return { width: 1900 + towerCount * 340, height: 1600 + towerCount * 290 };
}

/**
 * Builds a valley: a start point, towers placed along an outward route,
 * dirt roads linking them, obstacles that keep clear of towers and roads,
 * and decoration. Same seed + options always gives the same map.
 */
export function generateMap(seed: number, opts: MapOptions): MapData {
  const rng = new Rng(seed);
  const { width, height } = mapSize(opts.towerCount);
  const margin = 260;
  const inBounds = (p: Vec) => p.x >= margin && p.y >= margin && p.x <= width - margin && p.y <= height - margin;

  const start: Vec = {
    x: margin + 40 + rng.range(0, width * 0.18),
    y: height - margin - 40 - rng.range(0, height * 0.15),
  };

  const sites = placeTowers(rng, opts.towerCount, start, inBounds, width, height, margin);

  // Tier towers by distance from the start; the farthest is the final stand.
  const order = [...sites].sort((a, b) => dist(a, start) - dist(b, start));
  const towers: TowerSite[] = order.map((p, i) => ({ x: p.x, y: p.y, tier: i, final: i === order.length - 1 }));

  const roads = buildRoads(rng, start, sites);
  const obstacles = scatterObstacles(rng, width, height, start, towers, roads, opts.density ?? 1);
  const decor = scatterDecor(rng, width, height, towers);

  return { seed, width, height, start, towers, roads, obstacles, decor };
}

function placeTowers(
  rng: Rng,
  count: number,
  start: Vec,
  inBounds: (p: Vec) => boolean,
  width: number,
  height: number,
  margin: number,
): Vec[] {
  for (let attempt = 0; attempt < 40; attempt++) {
    const relax = attempt / 40;
    const sites: Vec[] = [];
    let prev = start;
    let ok = true;
    for (let i = 0; i < count && ok; i++) {
      let placed: Vec | null = null;
      for (let t = 0; t < 300 && !placed; t++) {
        const angle = rng.range(-Math.PI, Math.PI);
        const step = rng.range(640, 980) * (1 - relax * 0.3);
        const c = { x: prev.x + Math.cos(angle) * step, y: prev.y + Math.sin(angle) * step };
        if (!inBounds(c)) continue;
        if (dist(c, start) < 600 * (1 - relax * 0.4)) continue;
        if (sites.some((s) => dist(s, c) < 640 * (1 - relax * 0.35))) continue;
        if (i > 0 && dist(c, start) < dist(prev, start) * (0.85 - relax * 0.3)) continue;
        placed = c;
      }
      if (placed) {
        sites.push(placed);
        prev = placed;
      } else ok = false;
    }
    if (ok) return sites;
  }
  // Fallback: an even grid that always fits.
  const cols = Math.ceil(Math.sqrt(count + 1));
  const sites: Vec[] = [];
  for (let i = 1; sites.length < count; i++) {
    const cx = i % cols;
    const cy = Math.floor(i / cols);
    sites.push({
      x: margin + ((width - 2 * margin) * (cx + 0.5)) / cols,
      y: height - margin - ((height - 2 * margin) * (cy + 0.5)) / cols,
    });
  }
  return sites;
}

function buildRoads(rng: Rng, start: Vec, route: Vec[]): Vec[][] {
  const roads: Vec[][] = [];
  let prev = start;
  for (const p of route) {
    const pts: Vec[] = [prev];
    const steps = Math.max(3, Math.round(dist(prev, p) / 160));
    const nx = -(p.y - prev.y);
    const ny = p.x - prev.x;
    const nl = Math.hypot(nx, ny) || 1;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const wobble = Math.sin(t * Math.PI) * rng.range(-70, 70);
      pts.push({ x: prev.x + (p.x - prev.x) * t + (nx / nl) * wobble, y: prev.y + (p.y - prev.y) * t + (ny / nl) * wobble });
    }
    pts.push(p);
    roads.push(pts);
    prev = p;
  }
  return roads;
}

function distToRoads(p: Vec, roads: Vec[][]): number {
  let best = Infinity;
  for (const road of roads) {
    for (let i = 1; i < road.length; i++) best = Math.min(best, distToSegment(p, road[i - 1], road[i]));
  }
  return best;
}

function scatterObstacles(
  rng: Rng,
  width: number,
  height: number,
  start: Vec,
  towers: TowerSite[],
  roads: Vec[][],
  density: number,
): Obstacle[] {
  const kinds = Object.keys(OBSTACLE_WEIGHT) as ObstacleKind[];
  const target = Math.round(((width * height) / 52000) * density);
  const groves: Vec[] = Array.from({ length: 4 + Math.round(width / 900) }, () => ({
    x: rng.range(100, width - 100),
    y: rng.range(100, height - 100),
  }));
  const out: Obstacle[] = [];
  let tries = 0;
  while (out.length < target && tries < target * 40) {
    tries++;
    const kind = rng.weighted(kinds, (k) => OBSTACLE_WEIGHT[k]);
    const [rmin, rmax] = OBSTACLE_SIZE[kind];
    const r = rng.range(rmin, rmax);
    let p: Vec;
    if (kind === 'tree' && rng.next() < 0.55) {
      const g = rng.pick(groves);
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(0, 300);
      p = { x: g.x + Math.cos(a) * d, y: g.y + Math.sin(a) * d };
    } else {
      p = { x: rng.range(60, width - 60), y: rng.range(60, height - 60) };
    }
    if (p.x < 40 || p.y < 40 || p.x > width - 40 || p.y > height - 40) continue;
    if (dist(p, start) < 230) continue;
    if (towers.some((t) => dist(p, t) < 250 + r)) continue;
    if (distToRoads(p, roads) < r + 62) continue;
    if (out.some((o) => dist(o, p) < o.r + r + 34)) continue;
    out.push({ kind, x: p.x, y: p.y, r, variant: rng.int(0, 3), rot: rng.range(0, Math.PI * 2) });
  }
  return out;
}

function scatterDecor(rng: Rng, width: number, height: number, towers: TowerSite[]): Decor[] {
  const kinds: DecorKind[] = ['tuft', 'pebbles', 'puddle', 'debris', 'bush'];
  const weights: Record<DecorKind, number> = { tuft: 50, pebbles: 22, puddle: 5, debris: 8, bush: 15 };
  const count = Math.round((width * height) / 8500);
  const out: Decor[] = [];
  for (let i = 0; i < count; i++) {
    const kind = rng.weighted(kinds, (k) => weights[k]);
    const p = { x: rng.range(0, width), y: rng.range(0, height) };
    if (towers.some((t) => dist(p, t) < 120)) continue;
    out.push({ kind, x: p.x, y: p.y, variant: rng.int(0, 3), rot: rng.range(0, Math.PI * 2), scale: rng.range(0.75, 1.25) });
  }
  return out;
}
