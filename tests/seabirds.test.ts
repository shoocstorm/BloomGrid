import { describe, expect, it } from 'vitest';
import { FLOCKS, flockBirds, gullModel, seabirdAt, type Bird } from '@/modules/scenery/Seabirds';

describe('seabirds (D-263)', () => {
  const g = gullModel();
  const pos = g.attributes.position!;
  const col = g.attributes.color!;
  const part = g.attributes.aPart!;
  /** Luminance of vertex `i`'s baked (linear) colour. */
  const lum = (i: number) => col.getX(i) * 0.3 + col.getY(i) * 0.59 + col.getZ(i) * 0.11;
  const wings: number[] = [];
  let [minX, maxX] = [Infinity, -Infinity];
  for (let i = 0; i < pos.count; i++) {
    if (part.getX(i) === 1) wings.push(i);
    minX = Math.min(minX, pos.getX(i));
    maxX = Math.max(maxX, pos.getX(i));
  }

  it('spans one gull unit across the wings and leans on its vertex budget', () => {
    expect(maxX - minX).toBeGreaterThan(0.95);
    expect(maxX - minX).toBeLessThan(1.02);
    // Forty-odd gulls share one mesh: a gull stays under 1,900 vertices (≈ 75k for a full island).
    expect(pos.count).toBeLessThan(1900);
  });

  it('bakes the plumage: grey coverts, black primaries with white mirrors, a white head', () => {
    // The outer wing: near black at the tips, with white mirrors among it.
    const outer = wings.filter((i) => Math.abs(pos.getX(i)) > 0.3);
    expect(outer.length).toBeGreaterThan(150);
    expect(Math.min(...outer.map(lum))).toBeLessThan(0.1);
    expect(Math.max(...outer.map(lum))).toBeGreaterThan(0.5);
    // The black starts on the wing itself, before the primaries: its last quarter is black but for the mirror.
    const lastQuarter = wings.filter((i) => Math.abs(pos.getX(i)) > 0.31 && Math.abs(pos.getX(i)) <= 0.4001);
    expect(lastQuarter.length).toBeGreaterThan(60);
    expect(lastQuarter.filter((i) => lum(i) < 0.12).length).toBeGreaterThan(lastQuarter.length * 0.85);
    // The inner wing above is the mantle's grey (0.44 linear)...
    const inner = wings.filter((i) => Math.abs(pos.getX(i)) < 0.15 && pos.getY(i) > 0.028);
    expect(inner.length).toBeGreaterThan(20);
    const mean = inner.map(lum).reduce((a, b) => a + b, 0) / inner.length;
    expect(mean).toBeGreaterThan(0.3);
    expect(mean).toBeLessThan(0.6);
    // ...while the head is white (eyes aside) and the beak yellow.
    const front = Array.from({ length: pos.count }, (_, i) => i).filter(
      (i) => pos.getZ(i) > 0.14 && pos.getY(i) > 0.04,
    );
    const yellow = (i: number) => col.getX(i) > col.getZ(i) * 3 && col.getY(i) > col.getZ(i) * 3;
    const heads = front.filter((i) => !yellow(i) && part.getW(i) === 0);
    expect(heads.length).toBeGreaterThan(5);
    expect(Math.min(...heads.map(lum))).toBeGreaterThan(0.85);
    const beak = Array.from({ length: pos.count }, (_, i) => i).filter(yellow);
    // The whole model's yellow is the beak (a five-sided cone) and nothing else.
    expect(beak.length).toBeGreaterThan(20);
    expect(beak.every((i) => pos.getZ(i) > 0.15)).toBe(true);
  });

  it('keeps every flock clear of the ground under its whole circle, the same from run to run', () => {
    const ground = (x: number, z: number) => Math.max(0, 8 - Math.hypot(x - 256, z - 256) / 10);
    const flocks = flockBirds(512, ground);
    expect(flocks).toHaveLength(FLOCKS.length);
    const n = flocks.reduce((a, f) => a + f.length, 0);
    expect(n).toBeGreaterThanOrEqual(36);
    expect(n).toBeLessThanOrEqual(54);
    for (const birds of flocks)
      for (const b of birds) {
        const [x, , z] = seabirdAt(b, 0);
        // The lowest the bird swoops is 3 units under its slot's height: never under 16 above the sea.
        expect(b.bird[2] - 3).toBeGreaterThan(ground(x, z) + 4);
        expect(b.bird[2] - 3).toBeGreaterThanOrEqual(16);
      }
    expect(JSON.stringify(flockBirds(512, ground))).toBe(JSON.stringify(flocks));
  });

  it('mirrors the shader path on the CPU: a steady circle with a bounded drift', () => {
    const b: Bird = { orbit: [100, 100, 34, 0.16], bird: [0.5, 0, 28, 3.37] };
    for (const t of [0, 13, 400, 3600]) {
      const [x, y, z] = seabirdAt(b, t);
      const [dx, dz] = [x - 100, z - 100];
      const r = Math.hypot(dx, dz);
      const angle = Math.atan2(dz, dx);
      expect(r).toBeGreaterThan(34 - 3.5);
      expect(r).toBeLessThan(34 + 3.5);
      // Round the circle the shader's way (its angular speed), give or take the drift.
      const off = Math.atan2(Math.sin(angle - 0.5 - t * 0.16), Math.cos(angle - 0.5 - t * 0.16));
      expect(Math.abs(off)).toBeLessThan(0.2);
      expect(y).toBeGreaterThan(28 - 3.5);
      expect(y).toBeLessThan(28 + 3.5);
    }
  });

  it('spreads each bird’s randomness over the flock (no two birds flap alike)', () => {
    const birds = flockBirds(512, () => 0).flat();
    const sizes = birds.map((b) => b.bird[3]);
    expect(new Set(sizes.map((s) => s.toFixed(3))).size).toBe(birds.length);
    // Seeds step by one: every Weyl value of the first bird covers 0..1 within a few percent across the flock.
    const vals = birds.map((b) => {
      const x = Math.fround(Math.fround(b.bird[3]) * Math.fround(Math.SQRT2 - 1));
      return x - Math.floor(x);
    });
    const mean = vals.reduce((a, v) => a + v, 0) / vals.length;
    expect(mean).toBeGreaterThan(0.35);
    expect(mean).toBeLessThan(0.65);
  });
});
