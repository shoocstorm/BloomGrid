import { describe, expect, it } from 'vitest';
import { City } from '@/sim/City';
import { EventBus } from '@/core/EventBus';
import { SAVE_VERSION, deserializeCity, migrateSave, serializeCity, type SaveData } from '@/sim/save';
import { buildings } from '@/content';
import { applyScenario } from '@/sim/scenario';
import { Building, Service } from '@/ecs/components';
import { RoadNetworks } from '@/sim/networks';
import { openingView } from '@/game/opening';
import { GRID, GRID_N, GRID_S, GRID_W, HERO_IDS, aerolineRoute } from '@/content/scenarios/founding-city';
import { LoopPath } from '@/modules/aeroline/path';
import { findBridgeSpans } from '@/sim/bridges';
import { terrainHeight } from '@/sim/terrain';
import { WONDER_SITES } from '@/modules/scenery/sites';
import { buildingTemplate, tierPieces } from '@/modules/construction/BuildingRenderer';
import { makeSim } from './helpers';

describe('save migrations', () => {
  it('a version-1 save migrates through every step to the current format and loads', () => {
    const s = makeSim(7);
    applyScenario(s.city, 'founding-city');
    s.step(20);
    const cur = serializeCity(s.city);
    // Rebuild the oldest format: buildings as [def, x, z, rot, greenery], no later sections.
    const v1 = {
      version: 1,
      seed: cur.seed,
      tick: cur.tick,
      timeOfDay: cur.timeOfDay,
      day: cur.day,
      credits: cur.credits,
      rngState: cur.rngState,
      buildings: cur.buildings.map((b) => b.slice(0, 5)),
      roads: cur.roads,
      modules: {},
    } as unknown as SaveData;
    const m = migrateSave(structuredClone(v1));
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.buildings[0]!.length).toBe(9);
    expect(m.districts).toEqual([]);
    expect(m.channels).toEqual([]);
    expect(m.terrain).toEqual([]);
    expect(m.bridges).toEqual([]);
    expect(m.steward.seaRise).toBe(0);
    const c2 = new City(new EventBus(), 1);
    deserializeCity(c2, structuredClone(v1));
    expect(c2.buildingEntities().length).toBe(s.city.buildingEntities().length);
    expect(c2.roadTiles().length).toBe(s.city.roadTiles().length);
  });

  it('refuses unknown future versions instead of loading garbage', () => {
    const s = makeSim(7);
    const data = { ...serializeCity(s.city), version: SAVE_VERSION + 1 };
    expect(() => migrateSave(data)).toThrow(/Unsupported save version/);
  });
});

describe('hero models', () => {
  it('landmarks are procedural (D-082): no GLB recipes, and designed levels add pieces at each tier', () => {
    expect(buildings.all().filter((d) => typeof d.recipe !== 'function').map((d) => d.id)).toEqual([]);
    for (const id of ['supertree-grove', 'lotus-pavilion']) {
      const def = buildings.get(id);
      expect(def.levels, id).toBeTypeOf('function');
      expect(def.retrofit, id).toBe(false);
      const t = buildingTemplate(def, 0);
      const [l1, l2, l3] = [0, 1, 2].map((tier) => tierPieces(t, tier).length);
      expect(l1, id).toBe(0);
      expect(l2!, id).toBeGreaterThan(0);
      expect(l3!, id).toBeGreaterThan(l2!);
      // Same pieces every run (templates are cached per variant, levels are seeded on their own).
      expect(tierPieces(t, 2)[0]!.piece).toBe(tierPieces(t, 1)[0]!.piece);
    }
  });
});

describe('central landmark', () => {
  it('the founding city grades a street grid at the island centre for the Aurora Gemini and its hero district, with road access, and saves it', () => {
    const s = makeSim(7);
    applyScenario(s.city, 'founding-city');
    const g = s.city.grid;
    const h = s.city.size / 2;
    const eid = g.occupant[g.index(h, h)]!;
    expect(eid).toBeGreaterThanOrEqual(0);
    expect(buildings.at(Building.def[eid]!).id).toBe('aurora-gemini');
    const [x, z] = [Building.x[eid]!, Building.z[eid]!];
    const { min, max } = g.rangeOver(x, z, 14, 14);
    expect(max - min).toBeLessThan(0.01);
    expect(RoadNetworks.touchesRoad(g, x, z, 14, 14)).toBe(true);
    expect(s.city.terrainEdits.size).toBeGreaterThan(200);
    // The hero district around it: every hero placed, each with highway access, and empty graded lots left
    // on the grid for future heroes.
    // The Wellspring Spire is one of them now, smaller, out in the Working Hills (D-135).
    // The Solstice Fountain (D-264) is the first hero of the Civic Ring.
    expect(HERO_IDS.length).toBe(43);
    expect(HERO_IDS).toContain('solstice-fountain');
    expect(HERO_IDS).toContain('wellspring-spire');
    // The Aegis Watch Precinct, the police HQ, in The Exchange (D-138).
    expect(HERO_IDS).toContain('aegis-precinct');
    for (const id of HERO_IDS) {
      const e = s.city.buildingEntities().find((b) => buildings.at(Building.def[b]!).id === id);
      expect(e, id).toBeDefined();
      expect(RoadNetworks.touchesRoad(g, Building.x[e!]!, Building.z[e!]!, Building.w[e!]!, Building.d[e!]!), id).toBe(true);
    }
    let lots = 0;
    for (let j = -GRID_N; j <= GRID_S; j++)
      for (let i = -GRID_W; i <= GRID_W; i++) {
        const [bx, bz] = [x + GRID * i, z + GRID * j];
        let free = true;
        for (let k = 0; k < (GRID - 1) ** 2 && free; k++) {
          const t = g.index(bx + (k % (GRID - 1)), bz + Math.floor(k / (GRID - 1)));
          free = g.occupant[t] === -1 && !g.road[t] && !s.city.isWaterTile(bx + (k % (GRID - 1)), bz + Math.floor(k / (GRID - 1)));
        }
        if (free && g.rangeOver(bx, bz, GRID - 1, GRID - 1).max - g.rangeOver(bx, bz, GRID - 1, GRID - 1).min < 0.01) lots++;
      }
    // Spare blocks went to the Wellspring Spire (Working Hills, D-135) and the Aegis Watch Precinct (The Exchange, D-138).
    expect(lots).toBeGreaterThanOrEqual(8);
    expect(openingView(s.city).x).toBeLessThan(h);
    s.step(10);
    const c2 = new City(new EventBus(), 1);
    deserializeCity(c2, structuredClone(serializeCity(s.city)));
    expect(c2.grid.rangeOver(x, z, 14, 14).max).toBeCloseTo(max, 2);
    expect(c2.hash()).toBe(s.city.hash());
  });
});

describe('amusement park', () => {
  it('the founding city opens Bloomtopia on the south islet, its gate on the bridge from downtown', () => {
    for (const seed of [7, 4242]) {
      const s = makeSim(seed);
      applyScenario(s.city, 'founding-city');
      const g = s.city.grid;
      const e = s.city.buildingEntities().find((b) => buildings.at(Building.def[b]!).id === 'bloomtopia');
      expect(e, `seed ${seed}`).toBeDefined();
      const [x, z] = [Building.x[e!]!, Building.z[e!]!];
      expect(z).toBeGreaterThan(s.city.size * 0.8);
      // The bridge lands at the gate, mid-way along the north fence.
      const gate = g.index(x + Building.w[e!]! / 2, z - 1);
      expect(g.road[gate]).toBeGreaterThan(0);
      expect(g.road[gate - g.w * 14]).toBe(2); // a bridge tile over the strait
    }
  });
});


describe('signature bridges', () => {
  it('finds the founding city’s long straight bridge spans, including the strait to Bloomtopia', () => {
    const s = makeSim(7);
    applyScenario(s.city, 'founding-city');
    const spans = findBridgeSpans(s.city.grid, 8);
    expect(spans.length).toBeGreaterThanOrEqual(6);
    expect(spans.some((sp) => !sp.alongX && sp.len >= 45)).toBe(true);
    for (const sp of spans)
      for (let k = 0; k < sp.len; k++) expect(s.city.grid.road[s.city.grid.index(sp.x + (sp.alongX ? k : 0), sp.z + (sp.alongX ? 0 : k))]).toBe(2);
  });
});

describe('sea wonders', () => {
  it('every wonder site is open deep sea on any seed (nothing stands on land or blocks a bridge)', () => {
    const S = 512;
    const sites = Object.values(WONDER_SITES).flatMap((v) => (typeof v[0] === 'number' ? [v as readonly number[]] : (v as readonly (readonly number[])[])));
    for (const seed of [1, 42, 4242, 20261024, 31337])
      for (const [nx, nz] of sites)
        for (let a = 0; a < 12; a++)
          for (const r of [0, 15, 30]) {
            const h = terrainHeight(nx! * S + Math.cos(a) * r, nz! * S + Math.sin(a) * r, seed, S);
            expect(h).toBeLessThan(-4);
          }
  });
});

describe('aeroline', () => {
  it('the founding city builds all four stations on any seed; they carry rail riders, not pod sky-lanes', () => {
    for (const seed of [1, 42, 31337]) {
      const s = makeSim(seed);
      applyScenario(s.city, 'founding-city');
      const stations = s.city.buildingEntities().filter((e) => buildings.at(Building.def[e]!).id === 'aeroline-station');
      expect(stations.length, `seed ${seed}`).toBe(aerolineRoute(s.city.size).stations.length);
      s.step(120);
      expect(stations.some((e) => Service.riders[e]! > 0), `seed ${seed}`).toBe(true);
      for (const e of stations) {
        const [x, z] = [Building.x[e]! + Building.w[e]! / 2, Building.z[e]! + Building.d[e]! / 2];
        expect(s.city.pulse.podRoutes.some((r) => r.ax === x && r.az === z)).toBe(false);
      }
    }
  });

  it('the loop is closed and continuous, and every station lies on it', () => {
    const route = aerolineRoute(512);
    const path = new LoopPath(route.corners, route.radius);
    const p = { x: 0, z: 0, tx: 0, tz: 0, curv: 0 };
    let prev = { ...path.at(0, p) };
    for (let s = 0.5; s <= path.length + 1e-6; s += 0.5) {
      const q = { ...path.at(s, p) };
      expect(Math.hypot(q.x - prev.x, q.z - prev.z)).toBeLessThan(0.5001);
      prev = q;
    }
    for (const st of route.stations) {
      const q = path.at(path.project(st.x, st.z), p);
      expect(Math.hypot(q.x - st.x, q.z - st.z)).toBeLessThan(0.05);
    }
  });
});
