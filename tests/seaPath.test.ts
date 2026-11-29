import { describe, expect, it } from 'vitest';
import { makeSim } from './helpers';
import { applyScenario } from '@/sim/scenario';
import { wonderObstacles } from '@/modules/scenery/sites';
import { boatRoute, boatSea, nearestWater, Track, type Obstacle } from '@/modules/tutorial/seaPath';
import type { P2 } from '@/modules/ferry/route';

/** The films' boats (D-252): every course stays on water and clear of obstacles, from far out to the shore. */
describe('boat sea paths', () => {
  const { city } = makeSim(20261024);
  applyScenario(city, 'fresh-island');
  const g = city.grid;
  const S = city.size;
  const obstacles: Obstacle[] = wonderObstacles(S).map(([x, z]) => ({ x, z, r: 2 }));
  // A ruin standing in open water off the coast.
  obstacles.push({ x: S * 0.5, z: S * 0.93, r: 0.6 });
  const sea = boatSea(g, 0, obstacles);

  const check = (pts: P2[]) => {
    const track = new Track(pts);
    const p = { x: 0, z: 0, heading: 0 };
    for (let s = 0; s <= track.length; s += 0.25) {
      track.at(s, p);
      // Under the keel there is water (deeper than the hull's draught, less a little for the smoothing).
      expect(g.heightAt(p.x, p.z), `at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBeLessThan(-0.3);
      for (const o of obstacles) expect(Math.hypot(p.x - o.x, p.z - o.z)).toBeGreaterThan(o.r + 0.5);
    }
  };

  it('routes boats round the island over water only', () => {
    // From the four sides of the map in toward the coast on the other side of the island: courses that would cross
    // the island in a straight line.
    const ends: [P2, P2][] = [
      [
        [S * 0.5, 4],
        [S * 0.5, S - 4],
      ],
      [
        [4, S * 0.5],
        [S - 4, S * 0.5],
      ],
      [
        [8, 8],
        [S - 8, S - 8],
      ],
      [
        [S - 8, 8],
        [8, S - 8],
      ],
    ];
    let routed = 0;
    for (const [a, b] of ends) {
      const r = boatRoute(sea, a, b);
      if (!r) continue;
      routed++;
      check(r);
    }
    expect(routed).toBeGreaterThan(2);
  });

  it('finds water near a shore point, and a course into it', () => {
    // Walk in from the south edge to the first land, then ask for water just off it.
    let z = S - 2;
    while (z > S / 2 && g.heightAt(S / 2, z) < 0) z--;
    const near = nearestWater(sea, [S / 2, z + 1]);
    expect(g.heightAt(near[0], near[1])).toBeLessThan(-0.5);
    const r = boatRoute(sea, [S / 2, S - 2], near);
    expect(r).not.toBeNull();
    check(r!);
    expect(new Track(r!).tail(10).length).toBeCloseTo(10, 0);
  });
});
