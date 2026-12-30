import { describe, expect, it } from 'vitest';
import { EventBus } from '@/core/EventBus';
import { buildings } from '@/content';
import { City } from '@/sim/City';
import { findSites } from '@/sim/actionTools';
import { pageFound } from '@/sim/chronicle';
import { reclaimPlan, seaMask } from '@/sim/coast';
import { gatesBlocker } from '@/sim/disasters';
import { choirAnswers, choirVoice } from '@/sim/promiseState';
import { breaksShore, builtOnFill, promiseReport, reefTarget } from '@/sim/promises';
import { policyBlock } from '@/sim/policies';
import { DAY_LENGTH, PULSE_TICKS } from '@/sim/pulseConst';
import { SAVE_VERSION, deserializeCity, migrateSave, serializeCity, type SaveData } from '@/sim/save';
import { applyScenario } from '@/sim/scenario';
import { updateWonders, wonderHarmony } from '@/sim/wonders';
import { makeSim } from './helpers';

function fresh() {
  const s = makeSim(20261024);
  applyScenario(s.city, 'fresh-island');
  s.step(20);
  s.city.credits = 1e6;
  return s;
}
type Sim = ReturnType<typeof makeSim>;
const pulses = (s: Sim, n: number, f?: () => void) => {
  for (let i = 0; i < n; i++) {
    f?.();
    s.step(PULSE_TICKS);
  }
};

/** Reclaims a stretch of shallow sea: the first coast tile (row-major) with a big enough shelf beside it. */
function reclaim(s: Sim): number[] {
  const c = s.city;
  const sea = seaMask(c); // once: building it per tile takes minutes
  for (let z = 4; z < c.size - 8; z += 4)
    for (let x = 4; x < c.size - 8; x += 4) {
      const plan = reclaimPlan(c, x, z, x + 7, z + 7, sea);
      if (plan.tiles.length < 40) continue;
      expect(s.commands.execute('reclaim', { x0: x, z0: z, x1: x + 7, z1: z + 7 })).toBe(true);
      return plan.tiles;
    }
  throw new Error('no shelf');
}
/** A lot of `id` that stands (partly) on filled land. */
function lotOnFill(s: Sim, id: string, tiles: number[]) {
  const c = s.city;
  const def = buildings.get(id);
  for (const t of tiles) {
    const x = t % c.size;
    const z = (t / c.size) | 0;
    if (c.checkPlacement(def, x, z, 0).ok) return { x, z, rot: 0 };
  }
  throw new Error(`no filled lot for ${id}`);
}

describe('the Three Promises (plan v9)', () => {
  it('a new island keeps all three', () => {
    const s = fresh();
    expect(promiseReport(s.city).map((p) => p.standing)).toEqual(['kept', 'kept', 'kept']);
    expect(choirAnswers(s.city)).toBe(true);
  });

  it('an emptied sea breaks the second promise, and it mends only once the stock is well back', () => {
    const s = fresh();
    pulses(s, 2, () => (s.city.growth.fish = 0.1));
    expect(s.city.promises.broken).toEqual(['catch']);
    pulses(s, 1, () => (s.city.growth.fish = 0.33)); // above the breaking line, below the mending one
    expect(s.city.promises.broken).toEqual(['catch']);
    pulses(s, 1, () => (s.city.growth.fish = 0.5));
    expect(s.city.promises.broken).toEqual([]);
  });

  it('the reef-lime kilns earn at once and break the first promise days later; repeal mends it slowly', () => {
    const s = fresh();
    s.city.stats.population = 600;
    expect(policyBlock(s.city, 'reef-lime', true)).toBeNull();
    expect(s.commands.execute('setPolicy', { id: 'reef-lime', on: true })).toBe(true);
    pulses(s, 2);
    expect(s.city.stats.policyCost).toBeLessThan(0);
    expect(s.city.promises.broken).toEqual([]); // pays off now...
    expect(s.city.promises.taken).toContain('reef-lime');
    pulses(s, 2 * DAY_LENGTH);
    expect(s.city.promises.broken).toContain('reef'); // ...hurts later
    expect(s.city.consequences.rules['reef-loss']!.level).toBeGreaterThan(0);
    expect(pageFound(s.city, 'paving')).toBe(true);
    s.commands.execute('setPolicy', { id: 'reef-lime', on: false });
    pulses(s, 60);
    expect(s.city.promises.broken).toContain('reef');
    pulses(s, 4 * DAY_LENGTH);
    expect(s.city.promises.broken).not.toContain('reef');
    expect(reefTarget(s.city)).toBeGreaterThan(0.65);
  });

  it('the Concord wall costs more each day and takes no ordinance slot', () => {
    const s = fresh();
    s.city.stats.population = 600;
    s.commands.execute('setPolicy', { id: 'concord-wall', on: true });
    pulses(s, 2);
    const first = s.city.stats.policyCost;
    pulses(s, DAY_LENGTH);
    expect(s.city.stats.policyCost).toBeGreaterThan(first * 1.5);
    expect(s.city.consequences.mods.flood).toBeLessThan(1);
    // An ordinance can still be enacted beside it.
    s.city.stats.population = 600;
    expect(policyBlock(s.city, 'night-sky', true)).toBeNull();
    expect(pageFound(s.city, 'one-more-wall')).toBe(true);
  });

  it('building on land taken from the sea breaks the third promise; a park does not, and removing it mends', () => {
    const s = fresh();
    const tiles = reclaim(s);
    pulses(s, 2);
    expect(s.city.promises.broken).toEqual([]);
    expect(s.city.promises.taken).toEqual(['reclaim']);
    const park = lotOnFill(s, 'pocket-park', tiles);
    s.commands.execute('build', { def: 'pocket-park', ...park });
    pulses(s, 2);
    expect(s.city.promises.broken).toEqual([]);
    const home = lotOnFill(s, 'garden-residence', tiles);
    const def = buildings.get('garden-residence');
    expect(breaksShore(s.city, def, home.x, home.z, ...def.footprint)).toBe(true);
    expect(s.commands.execute('build', { def: def.id, ...home })).toBe(true);
    pulses(s, 2);
    expect(s.city.promises.broken).toEqual(['shore']);
    s.commands.undo();
    pulses(s, 2);
    expect(s.city.promises.broken).toEqual([]);
    expect(builtOnFill(s.city)).toEqual([]);
  });

  it('never suggests a lot that would break a promise, and undoing a reclaim forgets the fill', () => {
    const s = fresh();
    const tiles = reclaim(s);
    const filled = new Set(tiles);
    const def = buildings.get('garden-residence');
    const centre = { x: tiles[0]! % s.city.size, z: (tiles[0]! / s.city.size) | 0 };
    for (const site of findSites(s.city, def, centre, 8, 40))
      expect(breaksShore(s.city, def, site.x, site.z, ...s.city.footprint(def, site.rot))).toBe(false);
    expect(filled.size).toBe(s.city.promises.filled.length);
    s.commands.undo();
    expect(s.city.promises.filled).toEqual([]);
  });

  it('a broken promise quiets the Choir: no new wonder, dimmer ones, open Tide Gates', () => {
    const s = fresh();
    const c = s.city;
    c.stats.population = 2000;
    c.growth.wonders.push('lotus');
    const joy = wonderHarmony(c);
    c.promises.broken = ['catch'];
    expect(choirVoice(c)).toBeCloseTo(2 / 3);
    expect(wonderHarmony(c)).toBeCloseTo((joy * 2) / 3);
    c.pulse.count = 10;
    updateWonders(c);
    expect(c.growth.wonders).not.toContain('tideGates');
    c.growth.wonders.push('tideGates');
    c.steward.crises.push({ def: 'tsunami', phase: 'forecast' } as never);
    expect(gatesBlocker(c)).toMatch(/promise/);
    c.promises.broken = [];
    expect(gatesBlocker(c)).toBeNull();
    c.growth.wonders.pop();
    updateWonders(c);
    expect(c.growth.wonders).toContain('tideGates');
  });

  it('round-trips through a save (v31), migrates v30 and is deterministic', () => {
    const run = () => {
      const s = fresh();
      reclaim(s);
      s.city.stats.population = 600;
      s.commands.execute('setPolicy', { id: 'reef-lime', on: true });
      pulses(s, 40);
      return s;
    };
    const s = run();
    expect(run().city.hash()).toBe(s.city.hash());
    const data = serializeCity(s.city);
    expect(data.version).toBe(SAVE_VERSION);
    const copy = new City(new EventBus(), 1);
    deserializeCity(copy, structuredClone(data));
    expect(copy.hash()).toBe(s.city.hash());
    expect(copy.promises).toEqual(s.city.promises);
    const v30 = structuredClone(data) as unknown as Record<string, unknown>;
    v30.version = 30;
    delete v30.promises;
    expect(migrateSave(v30 as unknown as SaveData).promises).toMatchObject({ reef: 1, broken: [], filled: [] });
  });
});
