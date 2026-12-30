import { createCharterState, type CharterState } from './charterState';
import { createStoryState, type StoryState } from './storyState';
import { createPromiseState, type PromiseState } from './promiseState';
import { createChronicleState, type ChronicleState } from './chronicleState';
import { createHistoryState, packTimes, unpackTimes, type GoneRecord, type HistoryMark, type HistorySample } from './historyState';
import { createPolicyState, type PolicyState } from './policyState';
import type { ApprovalState } from './approvalState';
import { roadLevels, roadWear } from './roads';
import type { ZoneKind } from '@/content/types';
import { Service } from '@/ecs/components';
import type { BuildingRecord, City } from './City';
import { createPulseState, type PulseState } from './pulseState';
import { createStewardState, createDirectorState, type StewardState } from './stewardState';
import { createFireworksState, type FireworksState } from './fireworksState';
import { createGrowthState, type GrowthState } from './growthState';
import { createConsequenceState, neutralMods, type ConsequenceState } from './consequenceState';
import { createHappeningState, type HappeningState } from './happeningState';
import { createArchipelagoState, type ArchipelagoState } from './archipelagoState';
import { builderCode, builderFromCode } from './builders';
import { loadBridges, saveBridges, type BridgeSave } from './bridges';

export const SAVE_VERSION = 31;

export interface SaveData {
  version: number;
  seed: number;
  tick: number;
  timeOfDay: number;
  day: number;
  credits: number;
  rngState: number;
  /** [def, x, z, rot, greenery, occupancy, condition, level, uid, tier, age, thrive, scorch, off, builder, spent] (tier/age/thrive v12+, scorch/off v14+, builder code and credits spent v19+). */
  buildings: [string, number, number, number, number, number, number, number, number?, number?, number?, number?, number?, number?, string?, number?][];
  /** Next building serial (readable ids are never reused while the game lives). */
  nextUid: number;
  /** Named areas as [name, x0, z0, x1, z1], most specific first. */
  /** Name, inclusive tile rectangle, and (v8+) the zone kind or '' for none. */
  districts: [string, number, number, number, number, (ZoneKind | '')?][];
  roads: number[];
  /** Sparse [tile, value] pairs of highway overgrowth. */
  overgrowth: [number, number][];
  /** v15 (D-096): [tile, level, wear] for highway tiles above raw or with wear. */
  roadLevels: [number, number, number][];
  /** Sparse [tile, value] filtration channels (1 channel, 2 lush). */
  channels: [number, number][];
  pulse: Pick<PulseState, 'taxRate' | 'history'> & { happiness: number };
  steward: Omit<StewardState, 'modifiers' | 'overgrown'>;
  /** Flora-Net soil per zone (row-major, 3 decimals); empty = defaults. */
  soil: { hydration: number[]; nutrients: number[] };
  /** Sparse [corner, height] terrain edits on top of the generated terrain (land reclamation). */
  terrain: [number, number][];
  /** Green Weaver sky-bridges as [ax, az, bx, bz] tower anchors. */
  bridges: [number, number, number, number][];
  /** Fireworks stock, show and afterglow (v10+, D-068). */
  fireworks: FireworksState;
  /** Name, unlocks, wonders, fish stock, Flora's bill (v11+, D-072). */
  growth: GrowthState;
  /** Consequence rules, credit rating, reputation, feed (v13+, D-074; modifiers are recomputed). */
  consequences: Omit<ConsequenceState, 'mods'>;
  /** Residents' requests and good surprises (v18+, D-123). */
  happenings: HappeningState;
  /** The neighbouring islands, trade agreements and the envoy on the table (v30+, plan v8). */
  archipelago: ArchipelagoState;
  /** Charters, era and a challenge's objectives (v23+, plan v5 Phase 28). */
  charters: CharterState;
  /** Resident stories (v24+, plan v5 Phase 29). */
  stories: StoryState;
  /** The Chronicle (v26+, D-192). */
  chronicle: ChronicleState;
  promises: PromiseState;
  /** The history ledger (v28+, D-219): births and highway tiles grouped by tick (`packTimes`, v29), the rest as in `HistoryState`. */
  history: HistorySave;
  /** Named highway bridges as [key, name, built tick, builder code] (v19+, D-128). */
  roadBridges: BridgeSave[];
  /** Ordinances, sector budgets and the business tax (v20+, plan v5 Phase 25). */
  policies: PolicyState;
  /** District approval, streaks and moods by district name (v21+, plan v5 Phase 26). */
  approval: ApprovalState['districts'];
  /** Set by the v19 migration: bridge decks before named bridges carried the highway level, reset to Standard. */
  resetBridgeLevels?: boolean;
  /** Feature modules persist their own state under their module id. */
  modules: Record<string, unknown>;
}

export interface HistorySave {
  born: number[][];
  roads: number[][];
  gone: GoneRecord[];
  tiers: [number, number, number][];
  marks: HistoryMark[];
  samples: HistorySample[];
  every: number;
}

const emptyHistorySave = (): HistorySave => ({ born: [], roads: [], gone: [], tiers: [], marks: [], samples: [], every: createHistoryState().every });

/** Steward state minus derived fields (recomputed every pulse / on load). */
function persistable(st: StewardState): SaveData['steward'] {
  const { modifiers, overgrown, ...rest } = st;
  void modifiers;
  void overgrown;
  return rest;
}

/** Upgrades older saves in place. Add a step here whenever SAVE_VERSION is bumped. */
export function migrateSave(data: SaveData): SaveData {
  if (data.version === 1) {
    data.buildings = data.buildings.map((b) => [b[0], b[1], b[2], b[3], b[4], b[5] ?? 0.6, 1, 0]);
    const p = createPulseState();
    data.pulse = { taxRate: p.taxRate, history: p.history, happiness: 60 };
    data.version = 2;
  }
  if (data.version === 2) {
    data.buildings = data.buildings.map((b) => [b[0], b[1], b[2], b[3], b[4], b[5], b[6] ?? 1, 0]);
    data.overgrowth = [];
    data.steward = persistable(createStewardState('steward'));
    data.version = 3;
  }
  if (data.version === 3) {
    data.buildings = data.buildings.map((b) => [b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7] ?? 0]);
    data.channels = [];
    (data.pulse.history as Record<string, number[]>).bloom ??= [];
    data.version = 4;
  }
  if (data.version === 4) {
    data.soil = { hydration: [], nutrients: [] };
    data.version = 5;
  }
  if (data.version === 5) {
    data.terrain = [];
    data.bridges = [];
    data.steward.seaRise ??= 0;
    data.version = 6;
  }
  if (data.version === 6) {
    // Serials in canonical (row-major) order; older saves have no named areas.
    data.buildings = data.buildings.map((b, i) => [b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], i + 1]);
    data.nextUid = data.buildings.length + 1;
    data.districts = [];
    data.version = 7;
  }
  if (data.version === 7) {
    // Zones arrived with v8: older named areas simply have none.
    data.version = 8;
  }
  if (data.version === 8) {
    // Hazards (v9): no fires, ruins or incident log yet.
    Object.assign(data.steward, { fires: [], ruins: [], history: [], nextIncidentId: 1 });
    data.version = 9;
  }
  if (data.version === 9) {
    // Fireworks (v10): no factories built yet, so nothing in stock.
    data.fireworks = createFireworksState();
    data.version = 10;
  }
  if (data.version === 10) {
    // Progression (v11): older cities keep everything open (no unlock projects, every wonder, free Flora).
    data.growth = createGrowthState();
    data.version = 11;
  }
  if (data.version === 11) {
    // Levels and ageing (v12): every building starts at level 1, new, with no progress (missing fields default).
    data.version = 12;
  }
  if (data.version === 12) {
    // Consequences (v13): a clean slate (no rule in force, AAA credit).
    const { mods, ...rest } = createConsequenceState();
    void mods;
    data.consequences = rest;
    data.version = 13;
  }
  if (data.version === 13) {
    // Damage looks and switches (v14): nothing charred, everything on (missing fields default).
    data.version = 14;
  }
  if (data.version === 14) {
    // Highways before levels were all Living Highways.
    data.roadLevels = data.roads.map((t) => [t, 1, 0]);
    data.version = 15;
  }
  if (data.version === 15) {
    // The food trend (top-bar Food indicator, D-113) starts empty; fireworks' credit flow (D-115) starts at 0.
    (data.pulse.history as Record<string, number[]>).food ??= [];
    data.fireworks.flow ??= 0;
    data.version = 16;
  }
  if (data.version === 16) {
    // Milestones and residents' tips (v17, D-118): nothing claimed or popped yet.
    Object.assign(data.growth, { milestones: data.growth.milestones ?? [], tips: data.growth.tips ?? 0, tipIncome: data.growth.tipIncome ?? 0 });
    data.version = 17;
  }
  if (data.version === 17) {
    // Happenings (v18, D-123): none yet; the first comes a few minutes after loading.
    data.happenings = createHappeningState();
    data.version = 18;
  }
  if (data.version === 18) {
    // Builders and named bridges (v19, D-128): older buildings and bridges are credited to the city; bridges get
    // their names on load, and their decks (which carried the highway level) start at Standard.
    data.roadBridges = [];
    data.resetBridgeLevels = true;
    data.version = 19;
  }
  if (data.version === 19) {
    // Policies (v20, D-158): no ordinances, budgets as designed, businesses taxed at the residents' rate as before.
    data.policies = createPolicyState(data.pulse.taxRate);
    data.version = 20;
  }
  if (data.version === 20) {
    // District approval (v21, D-159): every district starts at the city's harmony on the first pulse.
    data.approval = {};
    data.version = 21;
  }
  if (data.version === 21) {
    // The director (v22, plan v5 Phase 27): on, neutral dials, nothing owed yet.
    data.steward.autoDirector ??= true;
    data.steward.director ??= createDirectorState();
    data.version = 22;
  }
  if (data.version === 22) {
    // Charters and eras (v23, plan v5 Phase 28): none taken up, Seedling (the era steps up on the first pulse).
    data.charters = createCharterState();
    data.version = 23;
  }
  if (data.version === 23) {
    // Living stories (v24, plan v5 Phase 29): none told yet; the first comes a few minutes after loading.
    data.stories = createStoryState();
    data.version = 24;
  }
  if (data.version === 24) {
    // Aeroline line levels (v25, D-170): every line starts at level 1.
    data.growth.aerolineLevel ??= 1;
    data.version = 25;
  }
  if (data.version === 25) {
    // The Chronicle (v26, D-192): no pages yet; the ones the city has already earned are found on the next checks.
    data.chronicle = createChronicleState();
    data.version = 26;
  }
  if (data.version === 26) {
    // Bought fireworks shells (v27, D-211): none bought yet.
    data.fireworks.bought ??= 0;
    data.version = 27;
  }
  if (data.version === 27) {
    // The history ledger (v28, D-219): nothing recorded yet, so the city as it stands is its founding.
    data.history = emptyHistorySave();
    data.version = 28;
  }
  if (data.version === 28) {
    // Birth times grouped by tick and delta-coded (v29): v28 held [id, tick] pairs.
    const pairs = (list: number[][]) => packTimes(new Map(list.map(([id, t]) => [id!, t!])));
    data.history.born = pairs(data.history.born);
    data.history.roads = pairs(data.history.roads);
    data.version = 29;
  }
  if (data.version === 29) {
    // The Archipelago (v30, plan v8): no neighbour met yet; the ones the city's era knows are met on the next pulse.
    data.archipelago = createArchipelagoState();
    data.version = 30;
  }
  if (data.version === 30) {
    // The Three Promises (v31, plan v9): a clean reef; land reclaimed before now is not held against the city.
    data.promises = createPromiseState();
    data.version = 31;
  }
  if (data.version !== SAVE_VERSION) throw new Error(`Unsupported save version ${data.version}`);
  return data;
}

export function serializeCity(city: City): SaveData {
  const og = city.grid.layer<Uint8Array>('overgrowth');
  const overgrowth: [number, number][] = [];
  if (og) for (let i = 0; i < og.length; i++) if (og[i]) overgrowth.push([i, og[i]!]);
  const lv = roadLevels(city);
  const wear = roadWear(city);
  const levels: [number, number, number][] = [];
  for (const t of city.roadTiles()) if (lv[t] || wear[t]) levels.push([t, lv[t]!, wear[t]!]);
  return {
    version: SAVE_VERSION,
    seed: city.seed,
    tick: city.tick,
    timeOfDay: city.timeOfDay,
    day: city.day,
    credits: city.credits,
    rngState: city.rng.state,
    buildings: city
      .snapshotBuildings()
      .map((b) => [b.def, b.x, b.z, b.rot, b.greenery, b.occupancy ?? 0, b.condition ?? 1, b.level ?? 0, b.uid ?? 0, b.tier ?? 0, round3(b.age ?? 0), round3(b.thrive ?? 0), round3(b.scorch ?? 0), b.off ? 1 : 0, builderCode(b.by ?? 'system'), Math.round(b.spent ?? 0)]),
    nextUid: city.nextUid,
    districts: city.districts.map((d) => [d.name, d.x0, d.z0, d.x1, d.z1, d.zone ?? '']),
    channels: city.channelTiles(),
    roads: city.roadTiles(),
    overgrowth,
    roadLevels: levels,
    pulse: { taxRate: city.pulse.taxRate, history: structuredClone(city.pulse.history), happiness: city.stats.happiness },
    steward: structuredClone(persistable(city.steward)),
    fireworks: structuredClone(city.fireworks),
    growth: structuredClone(city.growth),
    consequences: (({ mods, ...rest }) => (void mods, structuredClone(rest)))(city.consequences),
    happenings: structuredClone(city.happenings),
    archipelago: structuredClone(city.archipelago),
    charters: structuredClone(city.charters),
    stories: structuredClone(city.stories),
    chronicle: structuredClone(city.chronicle),
    promises: structuredClone(city.promises),
    history: {
      born: packTimes(city.history.born),
      roads: packTimes(city.history.roads),
      gone: structuredClone(city.history.gone),
      tiers: structuredClone(city.history.tiers),
      marks: structuredClone(city.history.marks),
      samples: structuredClone(city.history.samples),
      every: city.history.every,
    },
    policies: structuredClone(city.policies),
    approval: structuredClone(city.approval.districts),
    roadBridges: saveBridges(city),
    bridges: city.weaver.bridges.map((b) => [b.ax, b.az, b.bx, b.bz]),
    terrain: [...city.terrainEdits].map(([c, h]) => [c, round3(h)]),
    soil: { hydration: [...city.soil.hydration].map(round3), nutrients: [...city.soil.nutrients].map(round3) },
    modules: {},
  };
}

export function deserializeCity(city: City, input: SaveData): void {
  const data = migrateSave(input);
  city.reset(data.seed, data.steward.difficulty);
  city.tick = data.tick;
  city.timeOfDay = data.timeOfDay;
  city.day = data.day;
  city.credits = data.credits;
  city.rng.state = data.rngState;
  city.pulse.taxRate = data.pulse.taxRate;
  city.pulse.history = structuredClone(data.pulse.history);
  city.stats.happiness = data.pulse.happiness;
  Object.assign(city.steward, structuredClone(data.steward));
  Object.assign(city.fireworks, structuredClone(data.fireworks));
  Object.assign(city.growth, structuredClone(data.growth));
  Object.assign(city.consequences, structuredClone(data.consequences), { mods: neutralMods() });
  Object.assign(city.happenings, structuredClone(data.happenings));
  Object.assign(city.archipelago, structuredClone(data.archipelago));
  Object.assign(city.charters, structuredClone(data.charters));
  Object.assign(city.stories, structuredClone(data.stories));
  Object.assign(city.chronicle, structuredClone(data.chronicle));
  Object.assign(city.promises, structuredClone(data.promises));
  city.policies = structuredClone(data.policies);
  city.approval.districts = structuredClone(data.approval);
  // Terrain first: highways, channels and buildings sit on the edited ground.
  if (data.terrain.length) {
    for (const [c, h] of data.terrain) {
      city.grid.heights[c] = h;
      city.terrainEdits.set(c, h);
    }
    city.refreshTerrainDerived();
    city.bus.emit('terrain:changed', { x0: 0, z0: 0, x1: city.grid.w, z1: city.grid.h });
  }
  city.weaver.bridges = data.bridges.map(([ax, az, bx, bz]) => ({ ax, az, bx, bz }));
  if (data.roads.length) city.setRoads(data.roads, true, 'system', true);
  if (data.roadLevels.length) {
    const lv = roadLevels(city);
    const wear = roadWear(city);
    for (const [t, l, w] of data.roadLevels) {
      lv[t] = l;
      wear[t] = w;
    }
  }
  if (data.resetBridgeLevels) for (const t of data.roads) if (city.grid.road[t] === 2) roadLevels(city)[t] = 0;
  loadBridges(city, data.roadBridges);
  if (data.overgrowth.length) {
    const og = city.grid.addLayer('overgrowth', (n) => new Uint8Array(n));
    for (const [t, v] of data.overgrowth) og[t] = v;
    city.steward.overgrown = data.overgrowth.length;
    city.networks.dirty = true;
  }
  if (data.channels.length) city.setChannels(data.channels);
  if (data.soil.hydration.length === city.soil.hydration.length) {
    city.soil.hydration.set(data.soil.hydration);
    city.soil.nutrients.set(data.soil.nutrients);
  }
  city.districts = data.districts.map(([name, x0, z0, x1, z1, zone]) => ({ name, ...(zone ? { zone } : {}), x0, z0, x1, z1 }));
  for (const [def, x, z, rot, greenery, occupancy, condition, level, uid, tier, age, thrive, scorch, off, by, spent] of data.buildings) {
    // Older saves (no ledger) count a building's price.
    const rec: BuildingRecord = { def, x, z, rot, greenery, occupancy, condition, level, uid, tier, age, thrive, scorch, off: off === 1, by: builderFromCode(by), spent };
    const eid = city.addBuilding(rec);
    Service.occupancy[eid] = occupancy;
  }
  city.nextUid = Math.max(city.nextUid, data.nextUid);
  // Last: adding the buildings above noted them as born at the save's tick; the saved ledger knows better.
  const hs = data.history;
  city.history = {
    born: unpackTimes(hs.born),
    roads: unpackTimes(hs.roads),
    gone: structuredClone(hs.gone),
    tiers: structuredClone(hs.tiers),
    marks: structuredClone(hs.marks),
    samples: structuredClone(hs.samples),
    every: hs.every,
  };
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;
