import type { BuildingDef } from '@/content/types';
import { Building } from '@/ecs/components';
import type { City } from './City';
import { PROMISE_IDS, type PromiseId, type ShortcutId } from './promiseState';
import { DAY_LENGTH, PULSE_TICKS } from './pulseConst';

/**
 * The Three Promises (plan v9; canon in `docs/lore/bible.md`, Part III): keep the reef healthy, take only what it
 * can spare, never build where the water wants to be. Each is a reading of the city, with a gap between the level
 * that breaks it and the level that mends it so it does not flicker. While one is broken the Choir raises nothing,
 * the risen wonders dim and the Tide Gates stay open (`choirAnswers`). Halcyon's shortcuts are what break them:
 * reef-lime kilns and the Concord wall (ordinances) foul the reef; building on reclaimed land takes the shore.
 * Deterministic; state in `promiseState.ts`.
 */

/** The reef breaks the first promise below the first and mends it at the second. */
export const REEF_BROKEN = 0.5;
export const REEF_MENDED = 0.65;
/** The fish stock: two or three docks settle it near 40%, a fourth empties the sea. */
export const CATCH_BROKEN = 0.3;
export const CATCH_MENDED = 0.36;
/** The reef fouls in days and mends in twice as long (share of the whole per second). */
const FOUL = 1 / (3 * DAY_LENGTH);
const MEND = 1 / (6 * DAY_LENGTH);
/** Ticks before fill settles under what stands on it. */
export const SETTLE_TICKS = 2 * DAY_LENGTH * PULSE_TICKS;

export const PROMISES: Record<PromiseId, { name: string; line: string; mend: string }> = {
  reef: {
    name: 'Keep the reef healthy',
    line: 'The reef was your wall before you built one.',
    mend: 'Repeal the reef-lime kilns or the Concord wall, and keep factory smoke and runoff away from the coast.',
  },
  catch: {
    name: 'Take only what it can spare',
    line: 'The sea gives every year to those who do not take it all at once.',
    mend: 'Run fewer fishing docks, or enact the Fishing quota, until the stock recovers.',
  },
  shore: {
    name: 'Never build where the water wants to be',
    line: 'It was here first and it will be here last.',
    mend: 'Return the buildings on reclaimed land to nature; parks and mangroves may stay.',
  },
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** What the reef is heading for: 1 in a clean sea. */
export function reefTarget(city: City): number {
  const dirt = 0.6 * clamp01((city.pulse.coastalPollution - 0.25) / 0.4);
  const bloom = city.steward.crises.some((c) => c.def === 'algal-bloom' && c.phase === 'active') ? 0.2 : 0;
  const lime = city.policies.active['reef-lime'] !== undefined ? 0.75 : 0;
  const wall = city.policies.active['concord-wall'] !== undefined ? 0.3 : 0;
  return clamp01(1 - dirt - bloom - lime - wall);
}

/**
 * Buildings standing on land taken from the sea (parks and seawalls don't count: they belong to the water).
 * `before` limits it to land filled by that tick.
 */
export function builtOnFill(city: City, before = Infinity): number[] {
  const filled = city.promises.filled;
  if (!filled.length) return [];
  const tiles = new Set<number>();
  for (const [t, tick] of filled) if (tick <= before) tiles.add(t);
  return city.buildingEntities().filter((e) => {
    const def = city.buildingDef(e);
    if (def.category === 'nature' || def.defence) return false;
    for (let dz = 0; dz < Building.d[e]!; dz++)
      for (let dx = 0; dx < Building.w[e]!; dx++)
        if (tiles.has(city.grid.index(Building.x[e]! + dx, Building.z[e]! + dz))) return true;
    return false;
  });
}

/** Would this lot put a building (not a park or seawall) on land taken from the sea? */
export function breaksShore(city: City, def: BuildingDef, x: number, z: number, w: number, d: number): boolean {
  if (def.category === 'nature' || def.defence || !city.promises.filled.length) return false;
  return city.promises.filled.some(([t]) => {
    const tx = t % city.grid.w;
    const tz = (t / city.grid.w) | 0;
    return tx >= x && tx < x + w && tz >= z && tz < z + d;
  });
}

/** Once per pulse: the reef moves, and each promise is judged. */
export function updatePromises(city: City): void {
  const st = city.promises;
  const target = reefTarget(city);
  st.reef = target < st.reef ? Math.max(target, st.reef - FOUL) : Math.min(target, st.reef + MEND);

  const built = builtOnFill(city).length;
  const was = new Set(st.broken);
  const now: Record<PromiseId, boolean> = {
    reef: was.has('reef') ? st.reef < REEF_MENDED : st.reef < REEF_BROKEN,
    catch: was.has('catch') ? city.growth.fish < CATCH_MENDED : city.growth.fish < CATCH_BROKEN,
    shore: built > 0,
  };
  st.broken = PROMISE_IDS.filter((id) => now[id]);
  for (const id of PROMISE_IDS)
    if (now[id] !== was.has(id)) city.bus.emit('promise:changed', { id, kept: !now[id] });

  const take = (id: ShortcutId, on: boolean) => {
    if (!on || st.taken.includes(id)) return;
    st.taken.push(id);
    city.bus.emit('shortcut:taken', { id });
  };
  take('reef-lime', city.policies.active['reef-lime'] !== undefined);
  take('concord-wall', city.policies.active['concord-wall'] !== undefined);
  take('reclaim', st.filled.length > 0);
}

export type PromiseStanding = 'kept' | 'strained' | 'broken';

/** How one promise stands, with its reading in words. */
export function promiseReading(city: City, id: PromiseId): { standing: PromiseStanding; reading: string } {
  const st = city.promises;
  const broken = st.broken.includes(id);
  const stand = (strained: boolean): PromiseStanding => (broken ? 'broken' : strained ? 'strained' : 'kept');
  if (id === 'reef')
    return {
      standing: stand(st.reef < 0.8 || reefTarget(city) < REEF_BROKEN),
      reading: `Reef ${Math.round(st.reef * 100)}%${reefTarget(city) < st.reef - 0.005 ? ', fouling' : ''}`,
    };
  if (id === 'catch')
    return {
      standing: stand(city.growth.fish < CATCH_MENDED),
      reading: `Fish stock ${Math.round(city.growth.fish * 100)}%`,
    };
  const n = builtOnFill(city).length;
  return {
    standing: stand(false),
    reading: n
      ? `${n} building${n > 1 ? 's' : ''} on land taken from the sea`
      : st.filled.length
        ? 'Sea filled in, nothing built on it'
        : 'Nothing built on the sea',
  };
}

/** The three promises in plain JSON (Flora, the guide's numbers, tests). */
export function promiseReport(city: City) {
  return PROMISE_IDS.map((id) => {
    const r = promiseReading(city, id);
    return {
      promise: PROMISES[id].name,
      standing: r.standing,
      reading: r.reading,
      ...(r.standing === 'kept' ? {} : { mend: PROMISES[id].mend }),
    };
  });
}
