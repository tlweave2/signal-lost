import { describe, expect, it } from 'vitest';
import { CLASSIC_SEED, generateMap } from '../src/logic/mapgen';
import { dist, distToSegment } from '../src/logic/vec';

describe('generateMap', () => {
  it('is deterministic', () => {
    expect(generateMap(123, { towerCount: 3 })).toEqual(generateMap(123, { towerCount: 3 }));
  });

  for (const towerCount of [3, 7]) {
    for (const seed of [CLASSIC_SEED, 1, 2, 3, 99, 4242]) {
      it(`makes a valid ${towerCount}-tower map for seed ${seed}`, () => {
        const m = generateMap(seed, { towerCount });
        expect(m.towers).toHaveLength(towerCount);
        expect(m.towers.filter((t) => t.final)).toHaveLength(1);
        const final = m.towers.find((t) => t.final)!;
        for (const t of m.towers) {
          expect(t.x).toBeGreaterThan(0);
          expect(t.y).toBeGreaterThan(0);
          expect(t.x).toBeLessThan(m.width);
          expect(t.y).toBeLessThan(m.height);
          expect(dist(t, m.start)).toBeLessThanOrEqual(dist(final, m.start));
          for (const u of m.towers) if (u !== t) expect(dist(t, u)).toBeGreaterThan(300);
        }
        for (const o of m.obstacles) {
          for (const t of m.towers) expect(dist(o, t)).toBeGreaterThan(200);
          expect(dist(o, m.start)).toBeGreaterThan(200);
          for (const road of m.roads)
            for (let i = 1; i < road.length; i++) expect(distToSegment(o, road[i - 1], road[i])).toBeGreaterThan(o.r);
        }
        expect(m.roads).toHaveLength(towerCount);
      });
    }
  }
});
