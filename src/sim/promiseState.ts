/**
 * The Three Promises' state (plan v9): the reef's health, which promises stand broken, the land taken from the sea
 * and Halcyon's shortcuts tried. Plain data in its own module (no imports) so `City` can hold it; saved (v31) and
 * part of `city.hash()`. Logic lives in `sim/promises.ts`.
 */

export const PROMISE_IDS = ['reef', 'catch', 'shore'] as const;
export type PromiseId = (typeof PROMISE_IDS)[number];

export const SHORTCUT_IDS = ['reef-lime', 'concord-wall', 'reclaim'] as const;
export type ShortcutId = (typeof SHORTCUT_IDS)[number];

export interface PromiseState {
  /** The reef 0..1: fouls toward what the city does to it, and mends more slowly. */
  reef: number;
  /** Promises broken now, in `PROMISE_IDS` order. */
  broken: PromiseId[];
  /** Tiles taken from the sea by reclamation: tile index → the tick it was filled. */
  filled: [number, number][];
  /** Shortcuts this city has tried, ever (the Chronicle's parallels; each is warned about once). */
  taken: ShortcutId[];
}

export const createPromiseState = (): PromiseState => ({ reef: 1, broken: [], filled: [], taken: [] });

export const promiseHash = (st: PromiseState): string =>
  `${st.reef.toFixed(4)}|${st.broken.join(',')}|${st.filled.map(([t, k]) => `${t}@${k}`).join(',')}|${st.taken.join(',')}`;

type Choir = { growth: { progression: boolean }; promises: PromiseState };

/**
 * How much of its voice the Choir gives the island, 1..0: a third less for each broken promise. Only a growing
 * island is judged (the showcase keeps every wonder lit).
 */
export const choirVoice = (city: Choir): number =>
  city.growth.progression ? 1 - city.promises.broken.length / PROMISE_IDS.length : 1;

/** Are all three promises kept (so the Choir raises wonders and the Tide Gates close)? */
export const choirAnswers = (city: Choir): boolean => choirVoice(city) === 1;
