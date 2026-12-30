import type { PromiseId, ShortcutId } from './promiseState';
import type { StoryRun } from './storyState';
import type { FlameEnding } from './chronicleState';
import type { Happening } from './happeningState';
import type { Dispatch, NeighbourCrisis, NeighbourId, TradeAgreement } from './archipelagoState';
import type { BuildingRecord } from './City';
import type { SystemKey, Tier } from './pulseState';
import type { CrisisInstance, FireIncident, IncidentRecord } from './stewardState';
import type { FireworkKind, FireworkShow, ShowRecord } from './fireworksState';
import type { UnlockId } from './growthState';
import type { Builder } from './builders';

declare module '@/core/EventBus' {
  interface GameEvents {
    'city:reset': { seed: number };
    'building:added': { eid: number };
    'building:removed': { eid: number; record: BuildingRecord };
    'road:changed': { tiles: number[] };
    'stats:updated': void;
    /** A growing island named a new district round a cluster of buildings (D-242). */
    'district:named': { name: string; zone: import('@/content/types').ZoneKind; x: number; z: number };
    'pulse:tier': { system: SystemKey; tier: Tier; prev: Tier };
    'crisis:forecast': { crisis: CrisisInstance };
    'crisis:start': { crisis: CrisisInstance };
    'crisis:end': { crisis: CrisisInstance };
    'road:overgrowth': { tiles: number[] };
    /** Highway tiles whose level changed (D-096). */
    'road:level': { tiles: number[] };
    /** A new named bridge span opened (D-128; not for founding content or loads). */
    'bridge:opened': { key: string; by: Builder };
    /** A bridge was raised a level (D-128). */
    'bridge:upgraded': { key: string; level: number };
    /** The Aeroline line changed level (upgrade or its undo, D-170). */
    'aeroline:level': { level: number };
    'loan:repaid': { id: number };
    'season:changed': { index: number };
    /** The bloom field was recomputed (renderers re-upload it). */
    'bloom:updated': void;
    /** The pedestrian-activity field was recomputed. */
    'activity:updated': void;
    /** The mobility pass ran (flow field, congestion, pod routes). */
    'mobility:updated': void;
    /** The Flora-Net pass ran (soil, drones, pod mists). */
    'floranet:updated': void;
    /** Flora-Net misted zones at (x, z) (a steward dispatch). */
    'floranet:mist': { x: number; z: number; radius: number };
    /** Corner heights changed inside this tile rectangle (land reclamation). */
    'terrain:changed': { x0: number; z0: number; x1: number; z1: number };
    /** Sea level crossed another 0.1 world units of rise. */
    'sea:rise': { level: number };
    /** Green Weaver sky-bridges were added or removed. */
    'weaver:changed': void;
    'channel:changed': { tiles: number[] };
    /** Buildings whose retrofit level changed; `origin` drives the transformation wave. */
    'buildings:level': { eids: number[]; origin?: { x: number; z: number; radius: number } };
    /** The fail clock started (seconds left) or stopped (null). */
    'steward:warning': { secondsLeft: number | null };
    'steward:replaced': { day: number; peakPopulation: number };
    /** Hazards (D-050): a fire broke out / went out; a building was ruined; the ground shook; lightning struck. */
    'fire:start': { fire: FireIncident; eid: number };
    'fire:end': { fire: FireIncident; ruined: boolean };
    'building:ruined': { eid: number; cause: string };
    'quake:shock': { x: number; z: number; radius: number; magnitude: number; aftershock: boolean };
    'lightning:strike': { x: number; z: number; y: number; eid: number; fire: boolean };
    /** A crisis or fire was added to the incident log. */
    'incident:logged': { record: IncidentRecord };
    /** The director owes the city a crisis (plan v5, Phase 27): neglect boiled over, or a chain's next link. */
    'director:queued': { crisis: string; cause: string; kind: 'escalation' | 'chain' };
    /** Fireworks (D-068): a show started; shells went up this pulse (renderers launch them); a show ended. */
    'fireworks:start': { show: FireworkShow };
    'fireworks:volley': { show: FireworkShow; kinds: FireworkKind[]; finale: boolean };
    'fireworks:end': { record: ShowRecord };
    /** Progression (D-072): an unlock project started / finished; a sea wonder was discovered; the city was named. */
    'project:start': { id: UnlockId };
    'project:done': { id: UnlockId };
    'wonder:discovered': { id: string; name: string };
    'city:named': { name: string };
    /** Steward milestones and residents' tips (D-118): a reward claimed; a tip bubble popped (`eid` paid it). */
    'milestone:claimed': { id: string; reward: number };
    /** Charters and eras (plan v5, Phase 28): a tier reached / claimed, one taken up or dropped, a new era. */
    'charter:reached': { id: string; tier: number };
    'charter:claimed': { id: string; tier: number; reward: number; title: string | null; perk: string | null };
    'charter:changed': { id: string; on: boolean };
    'era:advanced': { era: number; id: string; name: string };
    /** Living stories (plan v5, Phase 29): a beat waits for a choice, a choice was made, a goal met, a story ended. */
    'story:beat': { run: StoryRun };
    'story:choice': { run: StoryRun; label: string };
    'story:resolved': { run: StoryRun; told: string };
    'story:end': { run: StoryRun; outcome: 'happy' | 'let down' | 'moved away' | 'faded' };
    /** The Chronicle (D-192): a page of the island's history was found; the city answered at the flame. */
    'chronicle:found': { id: string; title: string; chapter: string };
    /** One of the Three Promises broke or was mended (plan v9). */
    'promise:changed': { id: PromiseId; kept: boolean };
    /** The first time a city tries one of Halcyon's shortcuts. */
    'shortcut:taken': { id: ShortcutId };
    'chronicle:ending': { ending: FlameEnding };
    /** A challenge scenario was won or lost (the city plays on). */
    'objective:won': { scenario: string; seconds: number };
    'objective:lost': { scenario: string; reason: string };
    /** Happenings (D-123): one began; a request was met (claimable); it ended (claimed, missed or run its course). */
    'happening:start': { happening: Happening };
    /** An ordinance came into force or was repealed (plan v5, Phase 25). */
    'policy:changed': { id: string; on: boolean };
    'happening:met': { happening: Happening };
    'happening:end': { happening: Happening; outcome: 'claimed' | 'missed' | 'done' };
    /** The Archipelago (plan v8): first contact; an envoy arrived (or a rival bid was taken on); it was answered or
     * settled; a relation crossed a tier; a neighbour's crisis began (and whether it is coming) or ended (null);
     * an agreement was signed or ended. */
    'archipelago:contact': { id: NeighbourId; name: string };
    'archipelago:dispatch': { dispatch: Dispatch };
    'archipelago:answered': { dispatch: Dispatch; outcome: string };
    'archipelago:tier': { id: NeighbourId; tier: string; up: boolean };
    'archipelago:crisis': { id: NeighbourId; crisis: NeighbourCrisis | null; coming: string | null };
    'archipelago:trade': { trade: TradeAgreement; signed: boolean };
    'tip:collected': { eid: number; amount: number; combo: number; golden: boolean };
    /** Levels and ageing (D-073): a building changed level (grew, was upgraded, or an upgrade was undone); renovated. */
    'building:tier': { eid: number; tier: number; paid: boolean };
    'building:renovated': { eid: number };
    /** Visible damage and switches (D-075): repaired (a ruin rebuilt when `ruined`); switched off or on. */
    'building:repaired': { eid: number; ruined: boolean };
    'building:switched': { eid: number; off: boolean };
    /** A consequence rule came into force or eased off (D-074). */
    consequence: { rule: string; kind: 'start' | 'end' | 'escalate'; text: string };
  }
}
export {};
