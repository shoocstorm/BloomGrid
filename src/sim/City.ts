import { createPolicyState, type PolicyState } from './policyState';
import { policyHash } from './policies';
import { createApprovalState, type ApprovalState } from './approvalState';
import { approvalHash } from './approval';
import { addComponent, addEntity, createWorld, query, removeEntity, type World } from 'bitecs';
import type { EventBus } from '@/core/EventBus';
import { Building, Flow, Greenery, Service } from '@/ecs/components';
import { buildings } from '@/content';
import type { BuildingDef, ZoneKind } from '@/content/types';
import { Grid, NO_ENTITY, SEA_LEVEL } from './Grid';
import { MAP_SIZE } from './mapSize';
import { roadLevelHash, roadLevels, roadWear } from './roads';
import { generateTerrain } from './terrain';
import { Rng, fnv1a } from './random';
import { ROAD_REACH, RoadNetworks } from './networks';
import { createPulseState, type PulseState } from './pulseState';
import { computeShore, createFields, type Fields } from './fields';
import { createStewardState, type StewardState } from './stewardState';
import { FIREWORK_KINDS, createFireworksState, type FireworksState } from './fireworksState';
import { limitReason, limitStatus } from './limits';
import { UNLOCK_NAMES, createGrowthState, isOpen, type GrowthState } from './growthState';
import { createHappeningState, type HappeningState } from './happeningState';
import { archipelagoHash, createArchipelagoState, type ArchipelagoState } from './archipelagoState';
import { createCharterState, type CharterState } from './charterState';
import { createStoryState, type StoryState } from './storyState';
import { chronicleHash, createChronicleState, type ChronicleState } from './chronicleState';
import { createPromiseState, promiseHash, type PromiseState } from './promiseState';
import { createHistoryState, historyHash, type HistoryState } from './historyState';
import { forgetBuild, noteBuilt, noteGone, noteMark, noteRoad, noteTier } from './history';
import { charterHash } from './charters';
import { createConsequenceState, type ConsequenceState } from './consequenceState';
import { createSoil, initSoilLand, soilChecksum, type SoilState } from './floranet';
import type { SkyBridge } from './weaver';
import type { Builder } from './builders';
import { bridgeHash, syncBridges, type BridgeRecord } from './bridges';
import type { DifficultyId } from './difficulty';
import './events';

export interface BuildingRecord {
  def: string;
  x: number;
  z: number;
  rot: number;
  greenery: number;
  /** Residents / staffing fill 0..1. */
  occupancy?: number;
  /** Physical condition 0..1 (default 1). */
  condition?: number;
  /** Retrofit level (0 original, 1 Bloom Retrofit). */
  level?: number;
  /** Stable serial behind the readable id (see `sim/inventory.ts`); assigned on add when missing. */
  uid?: number;
  /** Growth level 0..2, age and progress to the next level in sim seconds (D-073). */
  tier?: number;
  age?: number;
  thrive?: number;
  /** Char from fire (0..1) and switched off by the steward (D-075). */
  scorch?: number;
  off?: boolean;
  /** Who built it (D-128); missing = the city (`system`). */
  by?: Builder;
  /** Credits spent on it in all: its price plus upgrades, renovations, retrofits, repairs and moves (D-128). */
  spent?: number;
}

/** A named area of the map (town, quarter, park), laid down by the scenario and saved. Inclusive tile rectangle. */
export interface District {
  name: string;
  /** What the area is for (living, work, industry…); absent in older saves and hand-named areas. */
  zone?: ZoneKind;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface CityStats {
  /** Actual residents (capacity × occupancy). */
  population: number;
  /** Housing capacity. */
  capacity: number;
  jobs: number;
  employed: number;
  energyProduced: number;
  energyUsed: number;
  waterProduced: number;
  waterUsed: number;
  foodProduced: number;
  eco: number;
  pollution: number;
  /** "Harmony" 0..100. */
  happiness: number;
  income: number;
  /** Upkeep actually paid (reduced under austerity). */
  upkeep: number;
  /** Loan repayments per second. */
  debtService: number;
  buildings: number;
  /** Demand meters in [-1, 1]: positive = the city wants more of this. */
  demandHomes: number;
  demandWork: number;
  demandFood: number;
  /** Fishing income this pulse (credits/s, D-072). */
  fishing: number;
  /** Visitors' spending and the insurance premium (credits/s, D-074). */
  tourism: number;
  /** Fireworks' smoothed net credits per second (`FireworksState.flow`): visitors minus shells and crews. */
  fireworks: number;
  insurance: number;
  /** Running cost of the ordinances in force (credits/s, plan v5). */
  policyCost: number;
  /** Trade with the neighbouring islands this pulse (credits/s, + exports earned, − imports paid; plan v8). */
  trade: number;
}

export type PlacementResult = { ok: true; warning?: string } | { ok: false; reason: string };

export { MAP_SIZE };
/** Render chunk edge in tiles: 4×4 chunks per map keeps draw calls flat as the map grows. */
export const chunkSizeFor = (size: number) => Math.ceil(size / 4);
export const START_CREDITS = 2500;
export { DAY_LENGTH } from './pulseConst';

export const ROAD = 1;
export const BRIDGE = 2;
/** Bridge deck height above sea level (world units). */
export const BRIDGE_DECK = 0.9;

/**
 * Authoritative simulation state. Renderer-agnostic and deterministic for a given seed and
 * command sequence.
 */
export class City {
  grid!: Grid;
  world!: World;
  rng!: Rng;
  networks!: RoadNetworks;
  pulse!: PulseState;
  fields!: Fields;
  steward!: StewardState;
  /** Fireworks stock, the show in the sky and the afterglow (saved, D-068). */
  fireworks!: FireworksState;
  /** Name, unlocks, discovered wonders, fish stock and Flora's bill (saved, D-072). */
  growth!: GrowthState;
  /** Cause-and-effect rules, credit rating, reputation and the feed (saved, D-074). */
  consequences!: ConsequenceState;
  /** Happenings: residents' requests and good surprises (D-123). */
  happenings!: HappeningState;
  /** The neighbouring islands, trade agreements and the envoy on the table (plan v8; saved v30, hashed). */
  archipelago!: ArchipelagoState;
  /** Charters, the era and a challenge's objectives (plan v5, Phase 28; saved v23, hashed). */
  charters!: CharterState;
  /** The resident story running now and what stories left behind (plan v5, Phase 29; saved v24, hashed). */
  stories!: StoryState;
  /** The Chronicle: pages of the island's history found, and the choice at the flame (D-192; saved v26, hashed). */
  chronicle!: ChronicleState;
  /** The Three Promises: the reef, what is broken, land taken from the sea (plan v9; saved v31, hashed). */
  promises!: PromiseState;
  /** The history ledger the time-lapse replays (plan v6, D-219; saved v28, hashed). */
  history!: HistoryState;
  /** Ordinances, sector budgets and the business tax (plan v5, Phase 25). */
  policies!: PolicyState;
  /** District approval, streaks and moods (plan v5, Phase 26). */
  approval!: ApprovalState;
  /** Flora-Net soil zones (saved). */
  soil!: SoilState;
  /** Corner heights changed from the generated terrain (land reclamation), saved sparsely. */
  terrainEdits = new Map<number, number>();
  /** Green Weaver sky-bridges (saved). */
  weaver: { bridges: SkyBridge[] } = { bridges: [] };
  /** Channels changed: irrigation must be recomputed on the next pulse. */
  channelsDirty = true;
  /** Number of highway tiles (kept in sync by setRoads). */
  roadCount = 0;
  /** Next building serial (saved). Undoing the newest build hands its serial back, so redo gets the same id. */
  nextUid = 1;
  /** Building serial → entity id. */
  readonly uids = new Map<number, number>();
  /** Building serial → who built it (D-128). */
  readonly builders = new Map<number, Builder>();
  /** Building serial → credits spent on it in all (D-128). */
  readonly spent = new Map<number, number>();
  /** Named highway bridges (D-128): see `sim/bridges.ts`. */
  bridges: BridgeRecord[] = [];
  /** Named areas, most specific first (the first containing a tile names it). */
  districts: District[] = [];
  seed = 0;
  tick = 0;
  /** 0..1, 0 = midnight, 0.5 = noon. */
  timeOfDay = 0.3;
  day = 1;
  credits = START_CREDITS;
  stats: CityStats = emptyStats();

  constructor(
    readonly bus: EventBus,
    seed = 1337,
    readonly size = MAP_SIZE,
  ) {
    this.reset(seed);
    // The history ledger (D-219) notes levels and the city's big moments as the sim announces them.
    bus.on('building:tier', ({ eid, tier }) => noteTier(this, Building.uid[eid]!, tier));
    bus.on('era:advanced', ({ id }) => noteMark(this, 'era', id));
    bus.on('wonder:discovered', ({ id }) => noteMark(this, 'wonder', id));
    bus.on('project:done', ({ id }) => noteMark(this, 'project', id));
  }

  reset(seed: number, difficulty: DifficultyId = this.steward?.difficulty ?? 'steward'): void {
    this.seed = seed;
    this.grid = new Grid(this.size, this.size);
    generateTerrain(this.grid, seed);
    this.world = createWorld();
    this.rng = new Rng(seed);
    this.networks = new RoadNetworks(this.grid);
    this.fields = createFields(this.grid);
    this.soil = createSoil(this.size);
    initSoilLand(this);
    this.terrainEdits = new Map();
    this.weaver = { bridges: [] };
    this.steward = createStewardState(difficulty);
    this.fireworks = createFireworksState();
    this.growth = createGrowthState();
    this.consequences = createConsequenceState();
    this.happenings = createHappeningState();
    this.archipelago = createArchipelagoState();
    this.charters = createCharterState();
    this.stories = createStoryState();
    this.chronicle = createChronicleState();
    this.promises = createPromiseState();
    this.history = createHistoryState();
    this.policies = createPolicyState();
    this.approval = createApprovalState();
    this.roadCount = 0;
    this.nextUid = 1;
    this.uids.clear();
    this.builders.clear();
    this.spent.clear();
    this.bridges = [];
    this.districts = [];
    this.channelsDirty = true;
    this.pulse = createPulseState();
    this.tick = 0;
    this.timeOfDay = 0.3;
    this.day = 1;
    this.credits = START_CREDITS;
    this.stats = emptyStats();
    this.bus.emit('city:reset', { seed });
  }

  /** After terrain edits: shore distance, soil land zones, networks and irrigation are stale. */
  refreshTerrainDerived(): void {
    computeShore(this.grid, this.fields.shore);
    initSoilLand(this);
    this.networks.dirty = true;
    this.channelsDirty = true;
  }

  footprint(def: BuildingDef, rot: number): [number, number] {
    const [w, d] = def.footprint;
    return rot % 2 ? [d, w] : [w, d];
  }

  isWaterTile(x: number, z: number): boolean {
    return this.grid.rangeOver(x, z, 1, 1).min < SEA_LEVEL + 0.05;
  }

  /**
   * Whether `def` can stand at (x, z). `moving` is a building being relocated (its own lot doesn't block it, it's
   * already unlocked and counted) and `cost` what the placement charges (a relocation fee rather than the build cost).
   */
  checkPlacement(def: BuildingDef, x: number, z: number, rot: number, moving = NO_ENTITY, cost = def.stats.cost): PlacementResult {
    const [w, d] = this.footprint(def, rot);
    const g = this.grid;
    if (x < 0 || z < 0 || x + w > g.w || z + d > g.h) return { ok: false, reason: 'Out of bounds' };
    const { min, max } = g.rangeOver(x, z, w, d);
    if (min < 0.05) return { ok: false, reason: 'Needs dry land' };
    if (max - min > 1.6) return { ok: false, reason: 'Too steep: try flatter ground nearby' };
    for (let j = z; j < z + d; j++) {
      for (let i = x; i < x + w; i++) {
        const idx = g.index(i, j);
        if (g.occupant[idx] !== NO_ENTITY && g.occupant[idx] !== moving) return { ok: false, reason: 'Occupied: pick an empty lot' };
        if (g.road[idx]) return { ok: false, reason: 'Living Highway in the way' };
        if (this.channelAt(idx)) return { ok: false, reason: 'Filtration channel in the way' };
      }
    }
    if (def.placement?.nearWater && !this.touchesWater(x, z, w, d)) return { ok: false, reason: 'Must touch the sea or a reservoir' };
    if (moving === NO_ENTITY && def.requires && !isOpen(this.growth, def.requires)) return { ok: false, reason: `Locked: needs ${UNLOCK_NAMES[def.requires]}` };
    if (def.limit && moving === NO_ENTITY) {
      const idx = buildings.indexOf(def.id);
      const have = this.buildingEntities().filter((e) => Building.def[e] === idx).length;
      const lim = limitStatus(def.limit, this.stats.population, have);
      if (have >= lim.max) return { ok: false, reason: limitReason(lim, this.stats.population) };
    }
    if (this.credits < cost)
      return { ok: false, reason: `Not enough credits: ◈${Math.ceil(cost - this.credits).toLocaleString('en-US')} short` };
    if (!RoadNetworks.nearRoad(g, x, z, w, d)) return { ok: true, warning: `No highway within ${ROAD_REACH} tiles: no power or water until you draw one to it` };
    return { ok: true };
  }

  private touchesWater(x: number, z: number, w: number, d: number): boolean {
    for (let j = z - 1; j <= z + d; j++)
      for (let i = x - 1; i <= x + w; i++) {
        if (!this.grid.inBounds(i, j) || (i >= x && i < x + w && j >= z && j < z + d)) continue;
        if (this.isWaterTile(i, j) && !this.grid.road[this.grid.index(i, j)]) return true;
      }
    return false;
  }

  addBuilding(rec: BuildingRecord): number {
    const def = buildings.get(rec.def);
    const [w, d] = this.footprint(def, rec.rot);
    const eid = addEntity(this.world);
    addComponent(this.world, eid, Building);
    addComponent(this.world, eid, Greenery);
    addComponent(this.world, eid, Service);
    Building.def[eid] = buildings.indexOf(rec.def);
    Building.x[eid] = rec.x;
    Building.z[eid] = rec.z;
    Building.rot[eid] = rec.rot;
    Building.w[eid] = w;
    Building.d[eid] = d;
    Greenery.value[eid] = rec.greenery;
    Greenery.rate[eid] = 1 / def.growthTime;
    // New homes start partly occupied, workplaces partly staffed; the pulse moves them from here.
    Service.occupancy[eid] = rec.occupancy ?? 0.25;
    Service.power[eid] = 1;
    Service.water[eid] = 1;
    Service.problems[eid] = 0;
    Service.condition[eid] = rec.condition ?? 1;
    Building.level[eid] = rec.level ?? 0;
    Service.paired[eid] = 0;
    Service.bloom[eid] = 0.4;
    // Entity ids are reused (also across cities in one page), so reset every per-building store.
    Service.riders[eid] = 0;
    Flow.energy[eid] = Flow.water[eid] = Flow.food[eid] = Flow.eco[eid] = Flow.pollution[eid] = 0;
    Service.soil[eid] = 0.7;
    Building.tier[eid] = rec.tier ?? 0;
    Service.age[eid] = rec.age ?? 0;
    Service.thrive[eid] = rec.thrive ?? 0;
    Service.scorch[eid] = rec.scorch ?? 0;
    Service.off[eid] = rec.off ? 1 : 0;
    Service.network[eid] = this.networks.dirty ? -1 : this.networks.networkFor(rec.x, rec.z, w, d);
    const uid = rec.uid && !this.uids.has(rec.uid) ? rec.uid : this.nextUid;
    this.nextUid = Math.max(this.nextUid, uid + 1);
    Building.uid[eid] = uid;
    this.uids.set(uid, eid);
    this.builders.set(uid, rec.by ?? 'system');
    this.spent.set(uid, rec.spent ?? def.stats.cost);
    for (let j = rec.z; j < rec.z + d; j++)
      for (let i = rec.x; i < rec.x + w; i++) this.grid.occupant[this.grid.index(i, j)] = eid;
    noteBuilt(this, uid, rec.def);
    this.bus.emit('building:added', { eid });
    return eid;
  }

  removeBuilding(eid: number): BuildingRecord {
    const rec = this.buildingRecord(eid);
    const w = Building.w[eid]!;
    const d = Building.d[eid]!;
    for (let j = rec.z; j < rec.z + d; j++)
      for (let i = rec.x; i < rec.x + w; i++) this.grid.occupant[this.grid.index(i, j)] = NO_ENTITY;
    this.uids.delete(rec.uid!);
    this.builders.delete(rec.uid!);
    this.spent.delete(rec.uid!);
    noteGone(this, rec.uid!, rec.def, rec.x, rec.z, rec.rot, rec.tier ?? 0);
    removeEntity(this.world, eid);
    this.bus.emit('building:removed', { eid, record: rec });
    return rec;
  }

  buildingAt(x: number, z: number): number {
    if (!this.grid.inBounds(x, z)) return NO_ENTITY;
    return this.grid.occupant[this.grid.index(x, z)]!;
  }

  buildingDef(eid: number): BuildingDef {
    return buildings.at(Building.def[eid]!);
  }

  buildingRecord(eid: number): BuildingRecord {
    return {
      def: buildings.at(Building.def[eid]!).id,
      x: Building.x[eid]!,
      z: Building.z[eid]!,
      rot: Building.rot[eid]!,
      greenery: Greenery.value[eid]!,
      occupancy: Service.occupancy[eid]!,
      condition: Service.condition[eid]!,
      level: Building.level[eid]!,
      uid: Building.uid[eid]!,
      tier: Building.tier[eid]!,
      age: Service.age[eid]!,
      thrive: Service.thrive[eid]!,
      scorch: Service.scorch[eid]!,
      off: Service.off[eid] === 1,
      by: this.builders.get(Building.uid[eid]!) ?? 'system',
      spent: this.spent.get(Building.uid[eid]!) ?? 0,
    };
  }

  /** Books credits spent on a building (negative to take them back on undo; D-128). */
  addSpend(eid: number, credits: number): void {
    const uid = Building.uid[eid]!;
    this.spent.set(uid, Math.max(0, (this.spent.get(uid) ?? 0) + credits));
  }

  /** Live building with serial `uid`, or NO_ENTITY. */
  buildingByUid(uid: number): number {
    return this.uids.get(uid) ?? NO_ENTITY;
  }

  /** Hands back the newest serial when that building is undone (keeps ids stable across undo/redo). */
  releaseUid(uid: number): void {
    forgetBuild(this, uid);
    if (uid === this.nextUid - 1 && !this.uids.has(uid)) this.nextUid = uid;
  }

  /** Name of the district containing tile (x, z), or null in open country. */
  /** The named area containing a tile (most specific first), or null for the outskirts. */
  areaAt(x: number, z: number): District | null {
    for (const d of this.districts) if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) return d;
    return null;
  }

  districtAt(x: number, z: number): string | null {
    for (const d of this.districts) if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) return d.name;
    return null;
  }

  buildingEntities(): readonly number[] {
    return query(this.world, [Building]) as unknown as readonly number[];
  }

  /** Whether a highway can go here. Water tiles need `bridges` (and become bridge decks). */
  canRoad(idx: number, bridges = false): boolean {
    const g = this.grid;
    const x = idx % g.w;
    const z = (idx / g.w) | 0;
    if (g.road[idx] || g.occupant[idx] !== NO_ENTITY || this.channelAt(idx)) return false;
    const { min, max } = g.rangeOver(x, z, 1, 1);
    if (min < SEA_LEVEL + 0.05) return bridges;
    return max - min <= 0.9;
  }

  /**
   * Lays or removes highway tiles. `by` is who built them: new bridge spans are named and credited to them
   * (D-128); `founding` dates new bridges before day 1 (scenario content, loads).
   */
  setRoads(tiles: number[], on: boolean, by: Builder = 'system', founding = false): void {
    const g = this.grid;
    const og = g.layer<Uint8Array>('overgrowth');
    for (const t of tiles) {
      const had = g.road[t]! > 0;
      if (!on) g.road[t] = 0;
      else g.road[t] = this.isWaterTile(t % g.w, (t / g.w) | 0) ? BRIDGE : ROAD;
      this.roadCount += (g.road[t]! > 0 ? 1 : 0) - (had ? 1 : 0);
      if (!founding && had !== on) noteRoad(this, t, on);
      // A newly laid highway is a raw track (D-096); a removed one forgets its level.
      if (!had || !on) {
        roadLevels(this)[t] = 0;
        roadWear(this)[t] = 0;
      }
      if (og && og[t]) {
        // Rebuilt or removed highways start clean.
        og[t] = 0;
        this.steward.overgrown--;
      }
    }
    this.networks.dirty = true;
    this.bus.emit('road:changed', { tiles });
    const opened = syncBridges(this, by, founding);
    if (!founding) for (const b of opened) this.bus.emit('bridge:opened', { key: b.key, by });
  }

  channelAt(idx: number): number {
    return this.grid.layer<Uint8Array>('channel')?.[idx] ?? 0;
  }

  /** Filtration channels go on dry, gentle, free land. */
  canChannel(idx: number): boolean {
    const g = this.grid;
    const x = idx % g.w;
    const z = (idx / g.w) | 0;
    if (g.road[idx] || g.occupant[idx] !== NO_ENTITY || this.channelAt(idx)) return false;
    const { min, max } = g.rangeOver(x, z, 1, 1);
    return min >= 0.05 && max - min <= 0.9;
  }

  /** Sets channel tiles (0 none, 1 channel, 2 lush) and announces the change. */
  setChannels(values: [number, number][]): void {
    const ch = this.grid.addLayer('channel', (n) => new Uint8Array(n));
    for (const [t, v] of values) ch[t] = v;
    this.channelsDirty = true;
    this.bus.emit('channel:changed', { tiles: values.map(([t]) => t) });
  }

  channelTiles(): [number, number][] {
    const ch = this.grid.layer<Uint8Array>('channel');
    const out: [number, number][] = [];
    if (ch) for (let i = 0; i < ch.length; i++) if (ch[i]) out.push([i, ch[i]!]);
    return out;
  }

  /** Canonical, order-independent snapshot used for saves and determinism checks. */
  snapshotBuildings(): BuildingRecord[] {
    return this.buildingEntities()
      .map((e) => this.buildingRecord(e))
      .sort((a, b) => a.z - b.z || a.x - b.x);
  }

  roadTiles(): number[] {
    const out: number[] = [];
    const r = this.grid.road;
    for (let i = 0; i < r.length; i++) if (r[i]) out.push(i);
    return out;
  }

  /** The story running and what stories left (plan v5, Phase 29); here, not in `stories.ts`, which imports widely. */
  private storyHash(): string {
    const st = this.stories;
    const r = st.current;
    return `${r ? `${r.arc}:${r.home}:${r.beat}:${r.status}:${r.beatTick}:${r.until ?? ''}:${r.baseline ?? ''}` : '-'}|${st.nextTick}|${st.lasting.join(',')}|${st.history.length}|${st.mood}@${st.moodUntil}`;
  }

  /** The director's dials and queue (plan v5, Phase 27). */
  private directorHash(): string {
    const d = this.steward.director;
    return `${this.steward.autoDirector ? 1 : 0}:${d.tension.toFixed(4)}:${d.mastery.toFixed(4)}:${d.pace.toFixed(4)}:${d.calm.toFixed(4)}:${d.drift.toFixed(4)}:${d.queue.map((q) => `${q.crisis}@${q.until}`).join(',')}`;
  }

  private consequenceHash(): string {
    const c = this.consequences;
    const rules = Object.entries(c.rules)
      .map(([id, r]) => `${id}:${r.level.toFixed(3)}${r.fired ? '!' : ''}`)
      .join(',');
    return `${rules}|${c.credit.toFixed(4)}|${c.reputation.toFixed(4)}|${c.harmonyStreak}|${c.feed.length}`;
  }

  private happeningHash(): string {
    const h = this.happenings;
    const c = h.current;
    const cur = c ? `${c.id}:${c.kind}:${c.status}@${c.startTick}-${c.endTick}:${c.category ?? ''}:${c.baseline ?? ''}:${c.district ?? ''}:${c.policy ?? ''}:${c.target ?? ''}:${c.earned.toFixed(2)}` : '-';
    return `${h.auto ? 1 : 0}|${cur}|${h.nextTick}|${h.nextId}|${h.mood}@${h.moodUntil}|${h.history.length}`;
  }

  private growthHash(): string {
    const g = this.growth;
    return `${g.name}|${g.progression ? 1 : 0}|${g.unlocked.join(',')}|${g.projects.map((p) => `${p.id}@${p.endTick}`).join(',')}|${g.wonders.join(',')}|${g.fish.toFixed(4)}|${g.floraRequests}|${g.floraSpent.toFixed(2)}|${g.milestones.join(',')}|${g.tips}|${g.tipIncome.toFixed(2)}|${g.aerolineLevel ?? 1}`;
  }

  private fireworksHash(): string {
    const f = this.fireworks;
    const show = f.show ? `${f.show.id}:${f.show.fired}/${f.show.shells}@${f.show.startTick}:${f.show.shape ?? ''}:${f.show.text ?? ''}` : '-';
    return `${FIREWORK_KINDS.map((k) => f.stock[k]).join(',')}|${f.auto ? 1 : 0}|${f.shows}|${f.lastNight}|${show}|${f.progress.toFixed(4)}|${f.glow.toFixed(4)}|${f.fatigue.toFixed(4)}|${f.smog.toFixed(4)}|${f.flow.toFixed(4)}|${f.bought}`;
  }

  hash(): string {
    const b = this.snapshotBuildings().map(
      (r) => `${r.def}#${r.uid}:${r.x},${r.z},${r.rot},${r.greenery.toFixed(4)},${(r.occupancy ?? 0).toFixed(4)},${(r.condition ?? 1).toFixed(3)},${r.level ?? 0},${r.tier ?? 0},${Math.round(r.age ?? 0)},${Math.round(r.thrive ?? 0)},${(r.scorch ?? 0).toFixed(3)},${r.off ? 1 : 0},${r.by ?? 'system'},${Math.round(r.spent ?? 0)}`,
    );
    return fnv1a(
      `${this.seed}|${this.tick}|${this.nextUid}|${this.districts.map((d) => `${d.name}:${d.zone ?? ''}:${d.x0},${d.z0},${d.x1},${d.z1}`).join(',')}|${this.credits.toFixed(3)}|${this.pulse.taxRate}|${this.steward.loans.map((l) => l.remaining.toFixed(2)).join(',')}|${this.steward.crises.map((c) => `${c.def}@${c.startTick}`).join(',')}|${this.steward.fires.map((f) => `${f.uid}:${f.intensity.toFixed(3)}${f.crew ? '+' : ''}`).join(',')}|${this.steward.ruins.join(',')}|${this.steward.history.length}|${b.join(';')}|${this.roadTiles().join(',')}|${this.channelTiles().join(';')}|${soilChecksum(this.soil)}|${this.steward.seaRise.toFixed(4)}|${this.weaver.bridges.map((b) => `${b.ax},${b.az}-${b.bx},${b.bz}`).join(';')}|${[...this.terrainEdits].map(([c, h]) => `${c}:${h.toFixed(3)}`).join(',')}|${this.fireworksHash()}|${this.growthHash()}|${this.consequenceHash()}|${this.happeningHash()}|${roadLevelHash(this)}|${bridgeHash(this)}|${policyHash(this)}|${approvalHash(this)}|${this.directorHash()}|${charterHash(this)}|${this.storyHash()}|${chronicleHash(this.chronicle)}|${historyHash(this.history)}|${archipelagoHash(this.archipelago)}|${promiseHash(this.promises)}`,
    );
  }
}

export function emptyStats(): CityStats {
  return {
    population: 0,
    capacity: 0,
    jobs: 0,
    employed: 0,
    energyProduced: 0,
    energyUsed: 0,
    waterProduced: 0,
    waterUsed: 0,
    foodProduced: 0,
    eco: 0,
    pollution: 0,
    happiness: 60,
    income: 0,
    upkeep: 0,
    debtService: 0,
    buildings: 0,
    demandHomes: 0.5,
    demandWork: 0,
    demandFood: 0,
    fishing: 0,
    tourism: 0,
    policyCost: 0,
    trade: 0,
    fireworks: 0,
    insurance: 0,
  };
}
