import { updateRoadLevels } from './roads';
import { query } from 'bitecs';
import type { System } from '@/core/Systems';
import { Building, Flow, Greenery, Problem, Service } from '@/ecs/components';
import { buildings } from '@/content';
import type { SimCtx } from './systems';
import { HISTORY_LENGTH, HISTORY_METRICS, SYSTEMS, tierFromRatio, type SystemKey, type Tier } from './pulseState';
import { stepTierGate } from './tierGate';
import { FIELD_PULSES, computeEcology, computePollution } from './fields';
import { blightLoss, updateCrises } from './crises';
import { updateHazards } from './hazards';
import { updateDisasters } from './disasters';
import { updateFireworks } from './fireworks';
import { updateFishing } from './fishing';
import { updateProjects } from './projects';
import { updatePromises } from './promises';
import { updateWonders, wonderHarmony } from './wonders';
import { ageWear, size, updateLevels, upkeepMul, use } from './levels';
import { updateConsequences } from './consequences';
import { updateDirector } from './director';
import { updateDistrictNaming } from './districtNaming';
import { updateCharters } from './charters';
import { updateStories } from './stories';
import { updateChronicle } from './chronicle';
import { updateEras } from './eras';
import { updateObjectives } from './objectives';
import { updateHappenings } from './happenings';
import { tradeFlows, updateArchipelago } from './archipelago';
import { netIncome, taxSplit, updateFinance } from './finance';
import { sectorOf } from './policies';
import type { BudgetSector } from './policyState';
import { updateCondition, updateOvergrowth } from './upkeep';
import { updateStewardship } from './steward';
import { INCOME_SCALE, LABOUR_SHARE, PULSE_TICKS } from './pulseConst';
import { sampleHistory } from './history';
import { bloomLayers, computeBloom, computeIrrigation, computePairing } from './bloom';
import { computeActivity } from './nightlife';
import { computeMobility } from './mobility';
import { computeFloraNet, farmSoilMul } from './floranet';
import { defenceList, isProtected, updateSeaRise } from './coast';
import { BANYAN_LEVEL, bridgeEnds } from './weaver';
import { seasonAt } from './seasons';
import { MAX_ENTITIES } from '@/ecs/components';
import { APPROVAL, wantsGrowth, amenityOf, approvalOf, beginMigration, districtIndexOf, migrationRates, noteMove, protestDistrict, updateApproval } from './approval';

/** Smoothing for the fireworks share of the credit flow (≈30 pulses). */
const FIREWORKS_FLOW_EMA = 1 / 30;

export { PULSE_TICKS };

const HISTORY_EVERY = 10; // pulses
export { INCOME_SCALE };

// Scratch buffers reused across pulses (no per-pulse allocation for typical network counts).
let prodE = new Float64Array(64);
let demE = new Float64Array(64);
let prodW = new Float64Array(64);
let demW = new Float64Array(64);
/** Per-entity flood flag for the current pulse (pass 1 → pass 2). */
const flooded = new Uint8Array(MAX_ENTITIES);
/** Per-entity home service level this pulse (pass 2 → district approval). */
const served = new Float32Array(MAX_ENTITIES);

/**
 * Tick (within each pulse window) that runs the field pass. Field work is staggered across
 * pulses so each carries at most one O(tiles) pass (D-020), and it runs half a window after the
 * pulse so neither tick carries both: pulse ≈0.4 ms, field tick ≤ ≈3 ms (sim budget 4 ms, D-029).
 */
const FIELD_TICK = PULSE_TICKS >> 1;

/** One staggered field pass, chosen by the pulse that just ran. */
function runFieldPass(city: SimCtx['city']): void {
  const phase = Math.max(0, city.pulse.count - 1) % FIELD_PULSES;
  if (phase === 0) {
    computePairing(city);
    computePollution(city, city.fields);
  } else if (phase === 1) {
    computeEcology(city, city.fields);
  } else if (phase === 2) {
    computeBloom(city, city.fields);
    city.bus.emit('bloom:updated', undefined);
  } else if (phase === 3) {
    computeFloraNet(city);
    city.bus.emit('floranet:updated', undefined);
  } else if (phase === 4) {
    computeActivity(city, city.fields);
    city.bus.emit('activity:updated', undefined);
  } else if (phase === 5) {
    computeMobility(city);
    city.bus.emit('mobility:updated', undefined);
  }
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Designed upkeep per budget sector this pulse (reused). */
const upkeepBy: Record<BudgetSector, number> = { maintenance: 0, response: 0, ecology: 0 };

/**
 * Harmony points from the resident tax (plan v5): as before up to 16% (−1.5 per point above 10%), then steeper,
 * so squeezing an upset city costs more; a long happy streak (60 s at 70+) softens that steep part by a fifth.
 */
export function taxHarmony(rate: number, harmonyStreak: number): number {
  const over = rate - 0.1;
  const steep = over > 0.06 ? 1 + (over - 0.06) * 8 : 1;
  return -over * 150 * steep * (over > 0.06 && harmonyStreak > 60 ? 0.8 : 1);
}
const approach = (v: number, target: number, up: number, down: number) =>
  v < target ? Math.min(target, v + up) : Math.max(target, v - down);

/**
 * City Pulse: once per sim second, solve utilities per highway network, update occupancy and
 * staffing, demand, harmony, the budget and system health tiers. Deterministic: iteration is in
 * entity order and uses no randomness.
 */
export const pulseSystem: System<SimCtx> = {
  id: 'sim.pulse',
  phase: 'sim',
  order: 10,
  update({ city }) {
    const offset = city.tick % PULSE_TICKS;
    if (offset === FIELD_TICK) return runFieldPass(city);
    if (offset !== 0) return;
    const { networks, pulse, stats: s } = city;
    const ents = query(city.world, [Building]);
    const { season, index: seasonIdx } = seasonAt(city.tick);
    if (pulse.season !== seasonIdx) {
      if (pulse.season >= 0) city.bus.emit('season:changed', { index: seasonIdx });
      pulse.season = seasonIdx;
    }
    if (city.channelsDirty) {
      computeIrrigation(city);
      city.channelsDirty = false;
    }
    pulse.count++;
    const desirability = city.fields.desirability;
    const bloomField = bloomLayers(city).bloom;

    if (networks.dirty) {
      networks.recompute();
      for (const eid of ents)
        Service.network[eid] = networks.networkFor(Building.x[eid]!, Building.z[eid]!, Building.w[eid]!, Building.d[eid]!);
    }
    updateSeaRise(city);
    const mod = updateCrises(city);
    updateHazards(city, mod);
    updateDisasters(city, mod);
    const defences = mod.floodLevel > 0 ? defenceList(city) : [];
    const bridges = city.weaver.bridges.length ? bridgeEnds(city) : null;
    const n = networks.count;
    if (prodE.length < n) {
      const size = Math.max(n, prodE.length * 2);
      prodE = new Float64Array(size);
      demE = new Float64Array(size);
      prodW = new Float64Array(size);
      demW = new Float64Array(size);
    }
    prodE.fill(0, 0, n);
    demE.fill(0, 0, n);
    prodW.fill(0, 0, n);
    demW.fill(0, 0, n);

    // Pass 1: totals and per-network supply/demand.
    let capacity = 0;
    let jobsTotal = 0;
    let population = 0;
    let staffedJobs = 0;
    let food = 0;
    // Upkeep by budget sector (plan v5): maintenance, emergency response, ecology.
    upkeepBy.maintenance = upkeepBy.response = upkeepBy.ecology = 0;
    let amenity = 0;
    const cm = city.consequences.mods;
    const energyDemand = mod.energyDemand * cm.energyDemand;
    const waterSupply = mod.waterSupply * cm.waterSupply;
    s.energyProduced = s.energyUsed = s.waterProduced = s.waterUsed = 0;
    for (const eid of ents) {
      const def0 = buildings.at(Building.def[eid]!);
      const st = def0.stats;
      const occ = Service.occupancy[eid]!;
      const net = Service.network[eid]!;
      // Levels (D-073): a grown building holds more and makes more, and uses and costs more.
      const big = size(eid);
      const draw = use(eid);
      capacity += st.population * big;
      population += st.population * big * occ;
      jobsTotal += st.jobs * big;
      staffedJobs += st.jobs * big * occ;
      upkeepBy[sectorOf(def0)] += st.upkeep * upkeepMul(eid);
      // Retrofits, banyan merges and woven sky-bridges delight residents; so does a grown building.
      amenity += amenityOf(eid, st, bridges);
      // Flooded buildings are evacuated: they neither produce nor consume. Offline plants trip.
      // Seawalls keep water out of what they protect (up to their height).
      const fl =
        mod.floodLevel > 0 &&
        !def0.floodproof &&
        city.grid.rangeOver(Building.x[eid]!, Building.z[eid]!, Building.w[eid]!, Building.d[eid]!).min < mod.floodLevel &&
        !isProtected(defences, Building.x[eid]! + Building.w[eid]! / 2, Building.z[eid]! + Building.d[eid]! / 2, mod.floodLevel);
      flooded[eid] = fl ? 1 : 0;
      const centre = city.grid.index(Building.x[eid]! + (Building.w[eid]! >> 1), Building.z[eid]! + (Building.d[eid]! >> 1));
      Service.bloom[eid] = bloomField[centre]!;
      Flow.energy[eid] = Flow.water[eid] = Flow.food[eid] = 0;
      // Switched off by the steward (D-075): no output, no draw.
      if (fl || eid === mod.offline || mod.down.has(eid) || Service.off[eid]) continue;
      // Worn-down buildings work at reduced capacity.
      const activity = (st.population > 0 ? 0.3 + 0.7 * occ : st.jobs > 0 ? 0.4 + 0.6 * occ : 1) * (0.4 + 0.6 * Service.condition[eid]!);
      // Pollinated farms yield more; seasons shift harvests.
      // Soil nutrients and hydration (Flora-Net) and drone harvesting shift yields too.
      if (st.food > 0) {
        const fed =
          st.food * big * (st.jobs > 0 ? occ : 1) * Service.power[eid]! * (0.7 + 0.5 * Service.bloom[eid]!) * season.foodMul * farmSoilMul(city, Building.x[eid]! + Building.w[eid]! / 2, Building.z[eid]! + Building.d[eid]! / 2);
        food += fed;
        Flow.food[eid] = fed;
      }
      if (net < 0) continue;
      const retro = Building.level[eid]! > 0;
      const sym = def0.symbiosis && Service.paired[eid] ? def0.symbiosis.outputMul : 1;
      const e = st.energy > 0 ? st.energy * big * activity * mod.energySupply * sym : st.energy * draw * activity * energyDemand * (retro ? 0.8 : 1);
      // Water works need power to pump.
      const w = st.water > 0 ? st.water * big * activity * Service.power[eid]! * waterSupply * season.waterMul : st.water * draw * activity * mod.waterDemand * (retro ? 0.85 : 1);
      if (e > 0) prodE[net] += e;
      else demE[net] -= e;
      if (w > 0) prodW[net] += w;
      else demW[net] -= w;
      Flow.energy[eid] = e;
      Flow.water[eid] = w;
    }
    const netStats = pulse.networks;
    netStats.length = n;
    for (let i = 0; i < n; i++) {
      netStats[i] = { buildings: 0, energyProduced: prodE[i]!, energyUsed: demE[i]!, waterProduced: prodW[i]!, waterUsed: demW[i]! };
      s.energyProduced += prodE[i]!;
      s.energyUsed += demE[i]!;
      s.waterProduced += prodW[i]!;
      s.waterUsed += demW[i]!;
    }

    // Trade with the neighbouring islands (plan v8): through a harbour interconnect on the main grid (the network
    // producing most of each), and into the food total. Exports ship only surplus; imports only what partners spare.
    let mainE = -1;
    let mainW = -1;
    for (let i = 0; i < n; i++) {
      if (mainE < 0 || prodE[i]! + demE[i]! > prodE[mainE]! + demE[mainE]!) mainE = i;
      if (mainW < 0 || prodW[i]! + demW[i]! > prodW[mainW]! + demW[mainW]!) mainW = i;
    }
    const traded = tradeFlows(city, {
      energy: mainE >= 0 ? { produced: prodE[mainE]!, used: demE[mainE]! } : { produced: 0, used: Infinity },
      water: mainW >= 0 ? { produced: prodW[mainW]!, used: demW[mainW]! } : { produced: 0, used: Infinity },
      food: { produced: food, used: population },
    });
    if (mainE >= 0) {
      if (traded.delta.energy > 0) prodE[mainE] += traded.delta.energy;
      else demE[mainE] -= traded.delta.energy;
      s.energyProduced += Math.max(0, traded.delta.energy);
      s.energyUsed += Math.max(0, -traded.delta.energy);
      netStats[mainE]!.energyProduced = prodE[mainE]!;
      netStats[mainE]!.energyUsed = demE[mainE]!;
    }
    if (mainW >= 0) {
      if (traded.delta.water > 0) prodW[mainW] += traded.delta.water;
      else demW[mainW] -= traded.delta.water;
      s.waterProduced += Math.max(0, traded.delta.water);
      s.waterUsed += Math.max(0, -traded.delta.water);
      netStats[mainW]!.waterProduced = prodW[mainW]!;
      netStats[mainW]!.waterUsed = demW[mainW]!;
    }
    food = Math.max(0, food + traded.delta.food);
    s.trade = traded.credits;
    city.credits += traded.credits;

    const workers = population * LABOUR_SHARE;
    const staffing = jobsTotal > 0 ? Math.min(1, workers / jobsTotal) : 1;
    const unemployment = workers > 1 ? clamp(1 - staffedJobs / workers, 0, 1) : 0;
    const foodRatio = population > 1 ? Math.min(1.5, food / population) : 1;

    // Pass 2: per-building service levels, problems, occupancy/staffing.
    let resServices = 0;
    let resWeight = 0;
    s.eco = 0;
    s.pollution = 0;
    let built = 0;
    let greenSum = 0;
    let condSum = 0;
    const businessSqueeze = 1 - Math.max(0, city.policies.businessRate - 0.15) * 2;
    const funding = city.steward.funding;
    // Districts (plan v5, Phase 26): homes fill toward their district's approval; a protesting district walks out.
    beginMigration(city);
    const protest = protestDistrict(city);
    // Too many homes for the jobs on offer: fewer move in (demand-driven growth).
    const homeDemandMul = 1 + 0.4 * Math.min(0, s.demandHomes);
    // A bare coast makes floods bite harder (consequences, D-074).
    const floodSev = city.steward.crises.reduce((a, c) => (c.phase === 'active' ? Math.max(a, c.severity) : a), 0) * city.consequences.mods.flood;
    for (const eid of ents) {
      const def = buildings.at(Building.def[eid]!);
      const st = def.stats;
      const net = Service.network[eid]!;
      if (net >= 0) netStats[net]!.buildings++;
      const needsGrid = st.energy < 0 || st.water < 0 || st.population > 0 || st.jobs > 0;
      const power = st.energy < 0 ? (net < 0 ? 0 : demE[net]! > 0 ? Math.min(1, prodE[net]! / demE[net]!) : 1) : 1;
      const water = st.water < 0 ? (net < 0 ? 0 : demW[net]! > 0 ? Math.min(1, prodW[net]! / demW[net]!) : 1) : 1;
      Service.power[eid] = power;
      Service.water[eid] = water;
      let p = 0;
      if (needsGrid && net < 0) p |= Problem.NO_ROAD;
      // Flag only shortages severe enough to matter locally; mild deficits show as system tiers.
      if (power < 0.8) p |= Problem.NO_POWER;
      if (water < 0.8) p |= Problem.NO_WATER;
      // Burning and ruined buildings (hazards) are evacuated like flooded ones, and don't mend themselves.
      const isDown = mod.down.has(eid);
      const isFlooded = flooded[eid] === 1 || isDown;
      const isOffline = eid === mod.offline;
      if (flooded[eid] === 1) p |= Problem.FLOODED;
      if (isOffline) p |= Problem.OFFLINE;
      if (isDown) p |= Service.condition[eid]! <= 0 ? Problem.RUINED : Problem.ON_FIRE;
      const occ = Service.occupancy[eid]!;
      const cond = isDown ? Service.condition[eid]! : updateCondition(eid, funding, isFlooded, (st.population > 0 || st.jobs > 0) && occ < 0.1, floodSev, ageWear(eid));
      if (cond < 0.35) p |= Problem.NEGLECTED;
      const service = isFlooded ? 0 : Math.min(power, water);
      if (st.population > 0) {
        const jobFactor = workers > jobsTotal ? 0.6 + 0.4 * (jobsTotal / Math.max(1, workers)) : 1;
        // Desirable land (green, clean, coastal, connected) fills up more readily.
        const desire = 0.85 + 0.3 * desirability[city.grid.index(Building.x[eid]!, Building.z[eid]!)]!;
        const approval01 = approvalOf(city, eid) / 100;
        const target = isFlooded
          ? 0
          : clamp(0.1 + 0.9 * service * jobFactor * clamp(approval01 * 1.4, 0.2, 1) * clamp(foodRatio, 0.5, 1) * desire * (0.5 + 0.5 * cond) * homeDemandMul, 0, 1);
        // Residents arrive faster than they leave (a crisis gives the steward ~1–2 minutes to act), and both
        // move faster where the district is content or fed up.
        const rate = migrationRates(approval01);
        Service.occupancy[eid] = approach(occ, target, 0.015 * rate.inMul, 0.008 * rate.outMul);
        noteMove(districtIndexOf(city, eid), (Service.occupancy[eid]! - occ) * st.population * size(eid));
        served[eid] = service;
        resServices += service * st.population;
        resWeight += st.population;
      } else if (st.jobs > 0) {
        // A steep business tax squeezes shops and works (plan v5): above 15% they hire less.
        const squeeze =
          (def.category === 'commercial' || def.category === 'industry' ? businessSqueeze : 1) *
          (protest > -2 && districtIndexOf(city, eid) === protest ? APPROVAL.protestStaffing : 1) *
          mod.staffing;
        const target = isFlooded || isOffline || Service.off[eid] ? 0 : staffing * clamp(service + 0.2, 0, 1) * squeeze;
        Service.occupancy[eid] = approach(occ, target, 0.03, 0.02);
        if (Service.occupancy[eid]! < 0.5 && !Service.off[eid]) p |= Problem.UNSTAFFED;
      }
      Service.problems[eid] = p;
      const blight = blightLoss(mod, eid);
      if (blight > 0) Greenery.value[eid] = Math.max(0, Greenery.value[eid]! - blight);
      const g = Greenery.value[eid]!;
      greenSum += g;
      condSum += cond;
      const retro = Building.level[eid]! > 0;
      const eco = st.eco * (def.category === 'nature' ? city.consequences.mods.natureEco : 1) * (0.3 + 0.7 * g) * (Building.level[eid] === BANYAN_LEVEL ? 2 : retro ? 1.5 : 1) + (bridges?.get(eid) ?? 0) * 2;
      const pairMul = def.symbiosis && Service.paired[eid] ? def.symbiosis.pollutionMul : 1;
      const smog = Math.max(0, st.pollution * (1 - 0.4 * g) * pairMul * (retro ? 0.7 : 1));
      s.eco += eco;
      s.pollution += smog;
      Flow.eco[eid] = eco;
      Flow.pollution[eid] = smog;
      built++;
    }

    const fw = city.fireworks;
    const fwBefore = fw.revenue - fw.spent;
    const fireworks = updateFireworks(city, ents, mod, built);
    // A pulse is one sim second, so this pulse's fireworks money is already per second; smooth it for the flow.
    fw.flow += (fw.revenue - fw.spent - fwBefore - fw.flow) * FIREWORKS_FLOW_EMA;
    s.fireworks = fw.flow;
    s.pollution += fireworks.pollution;
    s.fishing = updateFishing(city, ents, mod).income;
    updateLevels(city, ents, mod, (e) => wantsGrowth(city, e));

    // Aggregate stats.
    s.buildings = built;
    s.capacity = capacity;
    s.population = population;
    s.jobs = jobsTotal;
    s.employed = Math.min(workers, staffedJobs);
    s.foodProduced = food;
    s.eco -= s.pollution;
    s.demandHomes = clamp((jobsTotal - capacity * LABOUR_SHARE) / Math.max(150, jobsTotal) + 0.25, -1, 1);
    s.demandWork = clamp((workers - jobsTotal) / Math.max(150, workers), -1, 1);
    s.demandFood = clamp((population - food) / Math.max(150, population), -1, 1);
    pulse.energyRatio = s.energyUsed > 0 ? s.energyProduced / s.energyUsed : 2;
    pulse.waterRatio = s.waterUsed > 0 ? s.waterProduced / s.waterUsed : 2;
    pulse.foodRatio = foodRatio;
    pulse.unemployment = unemployment;

    // Harmony.
    const per = Math.max(1, built);
    const h = pulse.harmony;
    h.base = 55;
    h.ecology = clamp((s.eco / per) * 3, -20, 15);
    h.services = resWeight > 0 ? -30 * (1 - resServices / resWeight) : 0;
    h.jobs = -25 * unemployment;
    h.food = population > 1 ? -20 * (1 - Math.min(1, foodRatio)) : 0;
    h.taxes = taxHarmony(pulse.taxRate, city.consequences.harmonyStreak);
    // Amenities only delight when maintained.
    h.amenities = clamp((amenity / per) * 2, -10, 15) * (condSum / per);
    h.crises = mod.harmony;
    h.bloom = clamp((pulse.bloomIndex - city.consequences.mods.bloomLoss - 0.4) * 16, -4, 6);
    // Jammed commutes wear residents down (flow 0.9+ is free; 0.5 means trips take twice as long).
    h.traffic = -clamp((0.9 - pulse.flow) * 25, 0, 12);
    h.fireworks = fireworks.harmony;
    h.wonders = wonderHarmony(city);
    h.consequences = city.consequences.mods.harmony;
    const cityTarget = h.base + h.ecology + h.services + h.jobs + h.food + h.taxes + h.amenities + h.crises + h.bloom + h.traffic + h.fireworks + h.wonders + h.consequences;
    // City harmony is the resident-weighted mean of district approval (plan v5, Phase 26): local smog, commutes and
    // job match show up as the Neighbourhoods term.
    h.districts = updateApproval(city, ents, cityTarget, bridges, (e) => served[e]!, size) - cityTarget;
    const target = clamp(cityTarget + h.districts, 0, 100);
    pulse.avgGreenery = greenSum / per;
    s.happiness += (target - s.happiness) * 0.06;

    // Budget.
    // Residents pay the resident rate; workplaces the business rate (plan v5), less what ordinances cost trade.
    const tax = taxSplit(city);
    s.income = tax.residents + tax.business;
    city.credits += s.income;
    s.debtService = updateFinance(city, upkeepBy);

    // Health tiers.
    const net = netIncome(city);
    const tiers: Record<SystemKey, Tier> = {
      energy: s.energyUsed > 0 ? tierFromRatio(pulse.energyRatio, [0.6, 0.85, 1, 1.15]) : 1,
      water: s.waterUsed > 0 ? tierFromRatio(pulse.waterRatio, [0.6, 0.85, 1, 1.15]) : 1,
      food: population > 1 ? tierFromRatio(foodRatio, [0.5, 0.75, 0.95, 1.15]) : 1,
      jobs: tierFromRatio(1 - unemployment, [0.65, 0.8, 0.9, 0.95]),
      ecology: tierFromRatio(s.eco / per, [-4, -1, 1, 4]),
      harmony: tierFromRatio(s.happiness, [25, 40, 55, 75]),
      mobility: pulse.commuters > 50 ? tierFromRatio(pulse.flow, [0.45, 0.6, 0.75, 0.9]) : 1,
      budget: city.credits < -5000 ? 4 : city.credits < 0 ? 3 : net < 0 ? 2 : net > s.upkeep * 0.25 ? 0 : 1,
    };
    for (const k of SYSTEMS) pulse.tiers[k] = tiers[k];
    // Alerts hear only settled changes: a tier hovering on a threshold would announce itself every few pulses.
    for (const change of stepTierGate(pulse.gate, tiers, pulse.primed)) city.bus.emit('pulse:tier', change);
    pulse.primed = true;
    updateOvergrowth(city);
    updateRoadLevels(city);
    updateStewardship(city);
    updateProjects(city);
    // Judged before the wonders: the Choir answers only a city that keeps its promises (plan v9).
    updatePromises(city);
    updateWonders(city);
    updateHappenings(city);
    // The neighbouring islands (plan v8): contact, relations, their own news and envoys.
    updateArchipelago(city);
    updateStories(city);
    updateConsequences(city);
    // Charters, eras and a challenge's objectives (plan v5, Phase 28).
    updateCharters(city);
    updateEras(city);
    updateObjectives(city);
    // The Chronicle reads the settled pulse: wonders, era and stories as they now stand (D-192).
    updateChronicle(city);
    // The director reads this pulse's settled state; the crisis step reads its dials on the next (Phase 27).
    updateDirector(city);
    // Growing islands name the neighbourhoods the player builds (D-242).
    updateDistrictNaming(city);

    // The time-lapse's ledger (D-219): residents, credits and harmony now and then over the city's whole life.
    sampleHistory(city, city.tick / PULSE_TICKS, population, s.happiness);
    // History.
    if ((city.tick / PULSE_TICKS) % HISTORY_EVERY === 0) {
      const sample: Record<(typeof HISTORY_METRICS)[number], number> = {
        population,
        credits: city.credits,
        happiness: s.happiness,
        energyBalance: s.energyProduced - s.energyUsed,
        waterBalance: s.waterProduced - s.waterUsed,
        eco: s.eco,
        net,
        bloom: pulse.bloomIndex,
        food: pulse.foodRatio,
      };
      for (const m of HISTORY_METRICS) {
        const arr = pulse.history[m];
        arr.push(sample[m]);
        if (arr.length > HISTORY_LENGTH) arr.shift();
      }
    }
    city.bus.emit('stats:updated', undefined);
  },
};
