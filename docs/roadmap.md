# BloomGrid Roadmap

Source of truth for delivery phases. Requirements: [`requirements-v3.md`](requirements-v3.md)
(scope, player role) and `v2` (aesthetic and content pillars).

**Agents: update the status and checklist of a phase in the same change that delivers it.**
Status legend: ✅ done · 🚧 in progress · ⏳ next · ⬜ planned.

Every phase ships a playable build and must pass the verification checklist in [`AGENTS.md`](../AGENTS.md).

---

## ✅ Phase 0 — Foundation

Vite + TS strict; fixed-step `Engine`; `EventBus`, `CommandStack`, `SystemRegistry`, module loader, `Services`;
WebGPU renderer with WebGL2 fallback; quality tiers and dynamic resolution; IndexedDB platform storage; perf
overlay and inspector; Vitest suite (determinism, undo/redo, save/load).

## ✅ Phase 1 — World & City Camera

Chunked terrain, depth-baked water, sky and day/night, wild flora, heightfield picking, orbit city camera.

## ✅ Phase 2 — Build Mode & Biophilic Architecture

Data-driven building registry (7 buildings), procedural kit plus GLB slot, chunked instancing, growth staging,
Living Highways, ghost placement, bulldoze, undo/redo, save/load, HUD.

## ✅ Phase 2.5 — Island World & Presentation

- [x] Singapore-inspired island: main island, central hills and reservoirs, southern bay and river, three islets, ocean
- [x] Futuristic loading sequence with real progress stages and a reveal transition
- [x] `AGENTS.md`, `docs/` (roadmap, architecture, decisions) and the headless snapshot script

## ✅ Phase 2.6 — Scale Foundation

Lots of known content at startup (buildings, highways, bridges) without hurting boot time or frame rate.

- [x] Data-driven **scenarios** (`src/content/scenarios/`) applied in bulk before renderers attach; renderers sync existing state on init
- [x] Founding city: ~680 buildings, ~3300 highway tiles, bridges to all islets, balanced but with water strained
- [x] **Recipe templates**: each building recipe runs once per (definition, variant) and is cached; placement is a matrix multiply per piece
- [x] Matrix-based instancing path and growth tweens; shadow casting culled by distance from the view focus; 64-tile terrain and road chunks
- [x] Bridges: highways over water become decks at `BRIDGE_DECK` with shore ramps, deck slabs and pillars
- [x] Boot timing log (`[boot] ms {…}`)
- **Measured (WebGPU, M-series, headless):** founding city boots in about 1.6 s (scenario 40 ms, world + render sync 230 ms, shader warm-up 1.1 s); 1715 buildings at 60 fps, 216 draws near / 242 at full-island overview

## ✅ Phase 3 — City Pulse (core management sim)

The city is a system that can run well or badly.

- [x] Demand model: homes / work / food demand meters
- [x] Utility networks follow Living Highways (connected components); per-network energy and water supply and demand → brownouts and dry taps
- [x] Water: NEWater Reclamation Works (must touch water, needs power); greenery dies back without water
- [x] Occupancy (homes) and staffing (workplaces) move toward targets driven by services, jobs, food and harmony; producers scale with staffing
- [x] Economy: tax rate (undoable `setTax`), per-building upkeep, income statement
- [x] Health tiers (Thriving … Collapse) for energy, water, food, jobs, ecology, harmony, budget; `pulse:tier` events and toasts
- [x] Stats history ring buffer (40 sim minutes), saved; save format v2 with v1 migration
- [x] City Pulse panel (P): health, demand, budget + tax slider, harmony factors, sparklines; inspector shows power, water, occupancy and problems
- [x] World readability: windows go dark with power; floating markers for no highway / no power / no water / understaffed
- [ ] Loans → moved to Phase 5 (debt mechanics)
- **Accept:** ✅ `tests/pulse.test.ts`: a blackout drives energy to Collapse and residents leave over tens of seconds (not instantly); reconnecting a producer restores power. Visual drill: `bun run snap -- --eval @scripts/scenes/blackout.js`.

## ✅ Phase 4 — Monitoring & Management UX

- [x] Larger island: map 256 → 384 tiles; render chunk size derived from map size (4×4 chunks) so draw calls stay flat
- [x] Spatial fields (`sim/fields.ts`): pollution, ecology, desirability, shore distance; recomputed every 5 pulses; desirability feeds home occupancy
- [x] Overlay framework: sim lens registry (`sim/overlays.ts`) → per-tile texture → every lit material blends via `withOverlay`; lenses for power, water, pollution, ecology, desirability, access (L cycles); legend; auto-contrast for relative fields
- [x] City dashboard (K): headline tiles, six single-series trend charts with hover crosshair, budget and land-use breakdowns, system health with icon + label
- [x] Flora-Net advisor (F): rule registry in the sim (`sim/advisor.ts`), severity-sorted advisories with "Show me" camera jumps and one-click remedies; event log tab
- [x] Network ("district") inspector: click a highway to see its buildings and energy/water balance
- [x] Overview camera (O, ⌖ button) and four bookmarks (Alt+1–4 store, Shift+1–4 recall), saved with the city
- [x] World readability: plants and membranes wilt (straw-brown, glow fades) with low vitality; windows follow power × occupancy
- **Measured (WebGPU, headless):** founding city ~1670 buildings / 22k residents; boot 1.9 s; 60 fps; 223 draws near / 202 at overview, CPU 3.7–7 ms per frame, with or without a lens
- **Accept:** ✅ `tests/monitoring.test.ts` (fields, every lens in range, advisor flags the founding water shortage and a blackout as critical, network stats). Visual drills: `scripts/scenes/drought.js`, `blackout.js`.

## ✅ Interlude — Power & heat (2026-10-24)

- [x] Diagnosed laptop heat with measurements (`scripts/perf.mjs`): uncapped 120 Hz rendering, 318 MB/s of redundant GPU uploads, shadows every frame, backdrop blur
- [x] Frame pacing with power modes (Settings ⚙); static instance buffers + update ranges; batch capacity above the UBO limit; on-demand shadow refresh; HUD without backdrop blur; High pixel ratio 1.5 → 1.25
- **Measured:** main thread 38% → 16% active / 14% idle; uploads 318 → 0.8 MB/s (D-014)

## ✅ Phase 5 — Decline, Crises & Control

- [x] Loans and debt: borrow (5k / 15k / 40k, limit ≈ 10 min of income), simple interest by difficulty, amortised repayments, early repay; all undoable commands
- [x] Austerity: a negative treasury pays only 40% of upkeep → building condition decays (reduced capacity, dark windows, moss overruns them) and highways overgrow until they stop carrying power and water; redrawing a highway clears it
- [x] Cascades: brownout → job loss → exodus → revenue; flood → evacuation → damage; pollution → algal blooms; debt → austerity → decay
- [x] Crises with forecasts (`sim/crises.ts`): monsoon flood, king tide, heatwave, algal bloom, grid failure, plant blight; deterministic scheduler (one at a time, calm gap), severity by difficulty; effects only through pulse `Modifiers`
- [x] Crisis visuals: rising water (height-based water shader), rain, storm/heat/algae tints, region rings; banner with countdown, prep advice and "Show"; toasts and log entries; advisor rules
- [x] Fail state: harmony or budget in Collapse for 120 s → "Steward replaced" (load save / continue in sandbox / new city); warning banner with countdown; recovery unwinds the clock twice as fast
- [x] Difficulty presets (Sandbox, Relaxed, Steward, Hard) and a New City dialog (⚙ → Found a new city); save format v3 (+ v2 migration)
- **Accept:** ✅ `tests/crises.test.ts`: neglect reaches Collapse and replacement deterministically; Sandbox never fails; a timely rebuild unwinds the clock; crisis lifecycle and effects; scheduler determinism; save v3 round-trip. Drills: `?drill=<crisis>`, inspector → Crisis drills.
- **Measured:** power budget unchanged (≈17% main thread active, 15% idle); a monsoon with rain adds ~2 ms GPU while active.

## ✅ Phase 6 — Seasonal Bloom Engine

- [x] Seasons (`sim/seasons.ts`): Bloom, Monsoon, Harvest, Haze, each two sim days; they scale bloom, food and water, shift crisis likelihood, and tint flowers and canopies; season chip with progress; toasts
- [x] Pollen and bloom fields (`sim/bloom.ts`): pollen from habitat (Pollinator Sanctuary, parks, lush or retrofitted buildings, wild meadows); bloom = pollen × water × clean air × season × clean-energy share, plus irrigation. Bloom speeds greenery, pollinates farms (food ×0.7–1.2) and lifts harmony; urban Bloom index and clean-energy share in City Pulse; Bloom lens
- [x] Filtration Channels (C): bioswales that irrigate gardens within 4 tiles (they grow even when the network is dry), scrub nearby pollution and lift desirability; reeds; lush channels get lily pads and koi
- [x] Symbiotic pairing: a Bioreactor with a Phyto Garden within 7 tiles emits 25% of its pollution and produces 15% more; inspector shows paired / unpaired; advisor flags unpaired polluters
- [x] District transformation wave: Bloom Retrofit (B) radius brush (40% of building cost) upgrades buildings (eco ×1.5, −20% power, −15% water, −30% pollution, faster growth) and makes channels lush; an expanding ring and pollen burst while flowering façades, ivy fringes and golden sunflower crowns pop in by distance from the click
- [x] Visuals: bloom texture drives flower open/closed state and glow; pollen motes in one draw call (density follows bloom); two new buildings (Phyto Garden, Pollinator Sanctuary); save v4
- **Accept:** ✅ `tests/bloom.test.ts` (seasons, pollinators vs pollution, channels irrigate and scrub, symbiosis cuts pollution, retrofit with undo, save v4). Drill: `bun run snap -- --eval @scripts/scenes/retrofit.js`.
- **Measured:** field passes optimised (point deposits + sliding box blur, staggered across pulses): fields 11 → 4.1 ms, bloom 1.8 ms, average pulse 2.4 ms; power budget unchanged (≈17% active / 15% idle main thread).

## ✅ Phase 7 — Bioluminescence & Atmosphere

- [x] Pedestrian-activity field (`sim/nightlife.ts`): residents, staffed jobs and amenity visitors deposit at their building, box-blurred (D-020), weighted toward highways and parks; blackouts and decay empty streets; pulse phase 4; Night life index in City Pulse; Night life lens (✨)
- [x] Night glow follows activity: flowers, fungi, moss veins, highway guidelines and canopies (luminous teal rim on busy streets) sample it from the field texture's G channel (D-021)
- [x] Fungi paths: glowing fungus clusters on ~20% of highway kerbs facing open ground
- [x] Spores: at night the pollen motes also gather over busy streets
- [x] Seasonal weather: passing drizzle in Monsoon season (fewer drops than a storm), thicker warm haze in Haze season and during heatwaves; eases in and out at season edges; visual only
- [x] Courtyards and waterfalls: retrofitted buildings taller than 1.2 get a façade waterfall (animated `waterfall` material) into a ground-floor basin framed by bushes and fungus lamps
- **Accept:** ✅ `tests/nightlife.test.ts` (built city ≥3× brighter than wild land, new parks light their street, a blackout dims it, pulse recompute, determinism). Drills: `scripts/scenes/nightlife.js` (night downtown + retrofit), `scripts/scenes/season.js` (`window.SEASON = 1` for Monsoon drizzle, default Haze).
- **Measured:** activity pass 1.7 ms on its own pulse phase; 16% / 15.5% main thread active / idle; GPU 1.5 ms; draws 178 near / 208 overview (191 / 234 with `?stress=1500`).

## ✅ Phase 8 — Mobility Layer (core)

- [x] Commuting on flow fields (`sim/mobility.ts`, pulse phase 1): capacity-aware rounds of multi-source BFS from workplaces with free jobs; homes fill the nearest, overflow commutes further; walked tiles accumulate load (D-022)
- [x] Congestion: load / `TILE_CAPACITY` per highway tile; jammed tiles slow trips → flow quality; new **Mobility** health tier, "Traffic" harmony factor (up to −12), Traffic lens (⇶), advisor rule with a one-click Pod Dock
- [x] Green Pod Dock (`content/buildings/pod-dock.ts`): flies up to 420 commuters from homes within 12 tiles off the highways; inspector shows riders; two in the founding city
- [x] Sky-lanes: pods shuttle on arcs from each dock to the busiest job hub it serves, marked by flowing light ribbons
- [x] Sky-lane network (D-051): hubs (Pod Interchange, Dragonfly Skyport, central **Skylane Nexus**) link docks by spokes and each other by trunks; pods route dock → hub ring → another lane; linked docks carry +20–35% riders; hub rings and light shafts; new procedural pod with canopy and windows
- [x] Pod ↔ Aeroline transfers (D-052): each station links to its nearest hub; pods land beside the platform so riders change to the trains; linked stations +25% riders, their networks +10%
- [x] Hover-commuter agents: up to 8192 instances on straight runs of the flow field, GPU-animated from static data rebuilt every ~5 s; denser and slower and warm white → amber → coral as lanes jam; morning flows to work, evening home, fewer at night
- [ ] Deferred to a later phase: canopy greenways, hyperloop under the hills and to the islets, ferries, player-drawn sky-lanes, vehicle follow-cam
- **Accept:** ✅ `tests/mobility.test.ts` (flow field direction and load, more commuters → lower flow, a Pod Dock relieves the highway and opens a sky-lane, founding city flows ≥ 75%, advisory, determinism). Drill: `scripts/scenes/mobility.js` (`window.NIGHT`, `window.LENS`, `window.NEAR`).
- **Measured:** mobility pass ≈1.2 ms on its own pulse phase; founding city 85% flow (Stable); main thread ≈18% active / 16.5% idle; GPU unchanged within headless noise (1.7–5 ms on and off); draws 186 near / 213 overview (200 / 239 with `?stress=1500`).

## ✅ Phase 9 — Flora-Net AI & Symbiotic Automation

- [x] Soil zones (`sim/floranet.ts`, 8×8 tiles, pulse phase 3): hydration relaxes toward what the water network, channels and wild groundwater sustain, minus season evaporation and heatwaves; Monsoon showers (shared `showerAt`) and storms add rain; nutrients fall with farm draw and return from parks, paired-bioreactor digestate and drone compost (D-023)
- [x] Effects: parched soil slows or reverses greenery and wilts plants visibly; farm yields ×(0.75 + 0.4·nutrients)·(hydration) and +10% under drone care; City Pulse "Soil health"; Soil water ❖ and Nutrients ✿ lenses; advisor rules for parched and depleted zones (one-click Drone Hive)
- [x] Flora-Net responses: pods mist dry zones under their sky-lanes; the steward's Mist tool (M, 120 ◈, 3×3 zones, undoable); mist clouds bloom where it lands
- [x] Hummingbird drones: Flora-Net Drone Hive (radius 16, 12 drones) pollinates, harvests, trims overgrown highways even under austerity and mists dry gardens; drones fly GPU-animated sorties coloured by task (one draw)
- [x] Living workspaces and eco-playgrounds: Living Timber Studio (55 jobs, solar-leaf shutters) and Willow Eco-Playground (willow tunnels, moss pads); founding city gains a hive and a playground
- [x] Save format v5 (soil per zone; v4 migration keeps defaults); soil is part of `City.hash()`
- **Accept:** ✅ `tests/floranet.test.ts` (drying without water / in Haze heatwaves, recovery; parched soil wilts and advises; mist cost and undo; farm depletion and hive recovery; hive trims overgrowth; founding city soil health; save v5 round-trip, v4 migration, hash). Drill: `scripts/scenes/floranet.js`.
- **Measured:** Flora-Net pass 1.3 ms on its own pulse phase; main thread 17.2% active / 16.1% idle; GPU 2.3–3.1 ms; draws 188 near / 213 overview (207 / 246 with `?stress=1500`); boot unchanged.

## ✅ Phase 10 — Green Weaver & Land Reclamation

- [x] Land reclamation (T, `sim/coast.ts`): drag over the shallow shelf (seabed above −4.5) next to the coast; the connected sea tiles become flat land at 1.0; costs by depth; undoable; reservoirs, the river, highways and channels are never filled. Terrain chunks, the water depth texture, wild flora, shore distance, soil zones and networks refresh (`terrain:changed`)
- [x] Sea-level rise: after day 3 the sea rises over ~12 sim days to a difficulty cap (Sandbox 0.15 → Hard 0.5 m); king tides and monsoon floods stack on top; low unprotected buildings are evacuated and decay; toasts every 0.1 m; City Pulse "Sea level"; Flood risk lens 🌊; advisor rule
- [x] Coastal defences: Mangrove Seawall (oyster reef, mangroves, berm) keeps water up to 1.4 m out within 9 tiles
- [x] Green Weaver (V): click a tower then another to weave a flowering sky-bridge (3–18 tiles, ≤3 per tower; harmony and ecology bonus at both ends), or the same tower twice to merge it with a banyan (level 2: ecology ×2, more harmony and pollen; aerial roots, buttresses and a canopy crown). Bridges grow from both towers; demolished ends deactivate a bridge, undo revives it
- [x] Save format v6 (sparse terrain edits, bridges, sea rise; v5 migration)
- **Accept:** ✅ `tests/coast.test.ts` (reclaim, refresh and undo; reservoirs and deep water refused; rise reaches the cap; seawall protects; bridges rules, harmony, demolish/undo; banyan merge and undo; save v6 and migration). Drill: `scripts/scenes/weaver.js` (`window.FOCUS = 'coast'`, `window.NORECLAIM`).
- **Measured:** main thread 18.4% active / 15.9% idle; GPU 1.7–2.5 ms; draws 188 near / 213 overview (214 / 247 with `?stress=1500`); modules boot 375 ms (424 ms with `?stress=1500`).

## ✅ Phase 11 — Explore Modes

- [x] Explore modes (N cycles, Esc back, buttons bottom-right): first-person **Walk** (run, jump, mouse look via pointer lock or drag), third-person **Hoverboard** (momentum, boost, hop, glides over water), free **Drone** flight, and **Ride a pod** (follow-cam on a commuter pod along its sky-lane; Tab next pod)
- [x] Explore avatars and new views (D-054): chibi steward (third person, V first person), jet hoverboard, quadcopter drone, **Balloon** (drift, burn, vent) and **Rooftop** (stroll a landmark's roof, held to its walkable area; Tab next landmark)
- [x] Collision without a physics engine (D-025): terrain, bridge decks, water and building solid boxes from the cached recipe bounds, so towers are walls and parks/plazas are walkable (`modules/explore/collider.ts`)
- [x] High detail near the player: the city camera's target and distance follow the player, so shadows (tight frustum), fog, pollen, agents and instancer LOD all focus on them; a street-level near plane with a shorter far plane and a smaller sky dome
- [x] Pods animate from a shared `U.clock` so the CPU follow-cam rides exactly the pod the shader draws
- [x] Photo mode (J): HUD hidden, letterbox, sim paused, P saves a PNG
- [x] Ambient motion calmed (user feedback): pollen motes 2400 → 1100 with slower drift; plant sway amplitudes 5–10× smaller and slower with gusts
- [ ] Deferred: Rapier physics (rejected for now, D-025), individual citizens to follow, depth-of-field in photo mode
- **Accept:** ✅ `tests/explore.test.ts` (towers block, parks walkable, highways open, off-map blocked, water blocks walkers but not boards, bridge decks carry you). Drill: `scripts/scenes/explore.js` (`window.MODE`, `window.PHOTO`, `window.NIGHT`).
- **Measured:** city view main thread 16.4% active / 13.4% idle; GPU ≈1.0 ms; draws 193 (212 with `?stress=1500`); walk mode 112 draws at street level.

## ✅ Phase 12 — Hero Assets & Platform

- [x] Asset pipeline `bun run optimize-glb -- raw.glb public/assets/x.glb --footprint N --height N [--ratio] [--yaw] [--tex]` (`scripts/optimize-glb.mjs`): dedup/prune/weld, meshopt simplify, fit to footprint/height with the pivot at the base centre, textures downscaled and JPEG-encoded with macOS `sips` (normal maps PNG at half size), meshopt compression; prints a stats report
- [x] Three Hyper3D Rodin hero assets (raw files in git-ignored `assets-raw/`): **Supertree Grove** (13.4 MB → 1.5 MB, 17.6k tris; the landmark: a reserved 10×10 plot on the ring road west of downtown, ≈15.6 units tall, about 2.5× the tallest towers, via `--stretch 2`), **Lotus Arts Pavilion** (10 MB → 645 KB, 9k tris), **commuter pod** (9.8 MB → 298 KB, 3.9k tris)
  - Superseded by D-082: the GLBs are deleted; both heroes are procedural with designed level 2/3 overlays (`levels` on a def), and the pod has been procedural since D-051
- [x] Runtime: GLB recipes take a procedural `fallback` (bounds, collision, retrofit overlays; drawn if the file is missing); GLB materials become lens- and night-aware node materials; pods swap in the GLB shape/texture when present; both landmarks in the founding city
- [x] Tauri v2 desktop shell (`src-tauri/`): saves as JSON files in the app data dir via Rust commands (atomic write-then-rename, safe key names), exports folder, 1600×1000 window with minimum size, fullscreen toggle (⚙ and F11); `bun run tauri:dev` / `tauri:build`; generated app icon (`scripts/make-icon.mjs`); `src/platform` picks Tauri automatically
- [x] Save migrations: chain test from v1 to v6; unknown future versions are refused
- [x] **Wellspring Spire** (`content/buildings/wellspring-spire.ts`): the island's central landmark, procedural (no GLB), 14×14 tiles and ≈40 units tall (≈2.5× the Supertree Grove): twisting glass shaft on root buttresses, a cantilevered sky-park pouring four waterfalls into a moat, a solar halo and a beacon spire; new `lumen` material and `haloRing` / `spireCone` / `lumenRib` pieces. The founding city levels a terrace at the exact map centre where the river rises (`ScenarioBuilder.level`, saved as terrain edits, D-033), with a plaza loop road and a boulevard into downtown. Drill: `scripts/scenes/landmark.js`
- [x] **Hero quarter** around the spire on one shared terrace, all procedural: **Helix Wind Spire** (double helix of solar vanes, 160 energy), **Hanging Gardens Ziggurat** (six food-forest terraces with cascades and a Tree of Life, 600 food), **Sky Ark Residences** (three towers carrying a forested sky-ark; 700 residents, its own pod port so they don't jam the plaza loop) and **Cloud Forest Domes** (misty mountain and flower biomes). Each slides from its anchor until it fits (the river head moves with the seed). A second link road runs west to the western town. The opening fly-in now ends on the quarter (`game/opening.ts`, `landmark: true` on a building def)
- [x] **Hero avenue** along the boulevard to downtown, on a terrace continuing the quarter's level: **Rain Vortex Market** (glass donut around an indoor rain-fall; supplies 60 water), **Mycelium Research Towers** (three mushroom towers with glowing caps; 200 tech jobs), **Dragonfly Skyport** (four tiers of wing decks; pod hub, 1400 riders within 26 tiles), **Algae Lantern Tower** (spiralling bioreactor tubes; 120 clean energy) and **Vertical Forest Towers** (twin tree-balcony towers; 360 residents). Founding city flow stays ≈80%
- [x] **Hero promenade** along the west road to the western town, on two terraces at the quarter's level, plus one more on the avenue: **Elder Banyan Treehouse Hotel**, **Levitating Gardens** (floating orchard islands, 300 food), **Quartz Data Spire**, **Bamboo Cathedral** (lancet arches of bamboo), **Solar Sail Bazaar**, **Habitat Cascade** (stacked garden homes, 420 residents, 400 food, its own pod berths), **Nautilus Library**, **Starlight Observatory** (armillary rings), **Aeolian Reed Field** (90 clean energy) and **Fog Harp Tower** (hyperboloid lattice, 50 water). New kit helper `beam()` stretches a piece between two points. Founding city flow ≈82–86%; the water sweep now targets 100% (was 102%) so the city still opens water-Strained
- [x] **South Avenue and Garden Lane** (ten more): **Harmony Gate** (leaning twin office towers meeting in a sky-garden keystone, 260 jobs), **Seedpod Labs**, **Bloom Clock Tower** (flower dial), **Zephyr Airship Port** (moored airships; pod hub, 900 riders within 22 tiles), **Heliostat Sunflower Array** (180 clean energy), **Corkscrew Orchard** (spiral orchard ramp, 500 food) down the avenue road to downtown; **Canopy Skywalk**, **Coral Arcology** (branching coral homes, 380 residents, own pods), **Travertine Thermal Baths** and **Moonflower Concert Hall** along a new lane from the plaza to the ring road (a third road out of the district). `haloRing` no longer casts shadows (thin rings; saves a shadow draw per chunk)
- [x] **North Terrace** (ten more, 40 heroes in all), cut into the hill north of the boulevard along a new street climbing from it and a cross street: **Bloom Eye** (observation wheel), **Glass Pine Tower** (stacked glass cones, 220 jobs), **Lotus Pagoda Museum**, **Rice Terrace Hill** (450 food), **Honeycomb Apiary Tower** (pollinators, 150 food), **Breathing Monolith** (moss-clad homes, 300 residents, own pods), **Sunset Amphitheatre**, **Solar Kite Meadow** (110 clean energy), **Wavecrest Gallery** and **Great Noria** (water wheel, 40 water). All in one render chunk that already held hero pieces; `spireCone` no longer casts shadows
- [x] **Hero district grid** (D-035): the 40 heroes rearranged into one planned street grid of 14-tile blocks centred on the spire (9 × 8 blocks), graded into gently stepped terraces so every lot is flat and every street drivable. Five quarters (civic ring, skyline hill, exchange, garden quarter, working hills) follow the render chunks; ≈18–21 empty graded lots are left for future heroes (append an id to `QUARTERS`). Straight avenues link the grid to all four towns; the ring's western leg runs on the grid's south street. Vertical Forest sits across the street from Glass Pine Tower (`[workplace, home]` pairs) so its commuters don't jam.
- [x] **Bloomtopia Wonder Park** (`bloomtopia.ts`, 36 × 16, D-036): a fenced amusement park filling the south islet in place of its small resort town, its gate (two pylons, a neon BLOOMTOPIA sign) facing the bridge from downtown, which now lands at the gate. Comet Loop coaster with a vertical loop, Sky Orbit wheel, Petal Drop tower, dandelion swing ride, Firefly Carousel, Bloom Cups, splash lagoon with a log flume. 40 jobs only: every worker crosses the one bridge, and a longer stream would jam it.
- [x] **Natural night lighting** (D-036): ≈40% of windows lit in the evening, thinning to ≈10% after midnight (`U.lateNight`), each with its own warm or cool tone and brightness; the cyan wash over glass façades, lumen trims, pods, algae and plant glow toned down; bloom strength 0.9 → 0.6.
- [x] **Signature bridges** (D-037): every straight bridge span ≥ 8 tiles is dressed by length: suspension (≥ 45, portal or lotus A-frame towers with petal crowns, lit catenary cables and hangers), cable-stayed (28–44, A-pylon and fan of stays), Helix (twin steel-and-light spirals) or Bloom Arch (twin arches leaning in, hangers, crown) below that. Render-only, so player-built bridges get them too.
- [x] **One planned island** (D-038): the founding city's towns now continue the hero district's grid: **Bayfront** (downtown) on both river banks to the bay, **Eastgate**, **Westbrook** and **Hillcrest**, each block lined with buildings round a green courtyard (denser near the centre, more parks toward the coast, ≈12% park blocks), outer streets running on to the shore, the **Sunfield** solar farm north-west, a Pod Dock per town block. The arterial ring is gone; islet bridges leave from town corners. Workplaces and homes now have an entrance per street side (mobility).
- [x] **Sky and sea scenery** (D-039): drifting cumulus clouds that part around the view, lantern balloons, a leaf-sailed airship and gull flocks in the sky; at sea the Tidewatch Lighthouse (night beam), Tide Gates, Lotus Atoll, Abyssal Dome, Verdant Pillars and two pods of surfacing whales. Render-only, one merged mesh each.
- [x] **The Aeroline** (D-041): an elevated solar maglev loop round the hero district through all four towns and over the bay; six trains stopping at four glass-vaulted stations (real transit hubs in the mobility sim) reached from the street by Bloom Helix towers (spiral walkways round glass lifts, with moving cabins and commuters), bloom pylons, lines of light at night, a low-rise corridor along the line, and a chase-cam ride in explore mode.
- [x] **Building styles** (D-040): twelve finishes (terracotta with arched windows, Cycladic whitewash with blue frames, rammed earth, verdigris copper with a diagrid, glazed mosaic, charred timber with louvres, limestone, bamboo weave, rose, sage, indigo, classic). Everyday buildings take a style per lot from their district's family; 23 heroes have their own. No extra draw calls.
- [ ] Deferred: KTX2 textures (needs `toktx` and the basis transcoder wired into `GLTFLoader`), Windows/Linux packaging checks, code signing
- **Accept:** ✅ `tests/platform.test.ts` (v1 → v6 migration loads the same city; future versions refused; GLB landmarks have fallbacks). Visual: Rodin landmarks and pod on WebGPU and WebGL2 (day and night); desktop window renders the full game (`cargo build`, launched against the dev server).
- **Measured:** main thread 16.3% active / 14.6% idle; GPU 1.9–3.5 ms; draws 195 (229 with `?stress=1500`); boot unchanged (GLBs load asynchronously after boot).

## ✅ Phase 13 — City Inventory & Agent Tools (2026-10-27)

- [x] Readable, unique ids for every object (D-042): buildings `LIV-0042` (category code + saved serial, stable through undo/redo and save/load), highway networks `HWY-x.z`, bridges `BRG-x.zE`, sky-bridges `SKY-0042-0107`, channels `CHN-x.z`, districts `DST-WESTBROOK`, sea wonders `LMK-…`
- [x] Named districts from the scenario (`nameArea`): the five hero quarters, the four towns, Sunfield, Bloomtopia, Foundry Islet; saved (v7)
- [x] Sim inventory (`sim/inventory.ts`): pluggable kinds (`registerInventoryKind`), shared issue vocabulary with severity and fix hints, search (`key:value` filters), sort, page, summarize, inspect
- [x] Dashboard Inventory tab (**I**): counts per kind / issue / district / type (click to filter), searchable sortable list, inspector with Locate; the HUD inspector shows the id and district (click opens the inventory)
- [x] Agent tools (`core/AgentTools.ts`, service `agent`): JSON-schema tools in Claude tool-use shape (`specs()`, `call()`), validated, never throwing; `city_overview`, `inventory_catalog`, `inventory_summary`, `inventory_search`, `inventory_inspect`, `camera_focus`, `object_select`
- [ ] Deferred: an in-game LLM steward (host that sends `specs()` to the Claude API and loops `call()`), `mutate` tools over commands (build, demolish, tax) with player confirmation, hover highlight of search results in the 3D view
- **Accept:** ✅ `tests/inventory.test.ts` (unique ids in the founding city, id stability through undo/redo and save/load, v6 → v7 migration, queries, summary, tools). Visual: `bun run snap -- --eval @scripts/scenes/inventory.js` on WebGPU and `?renderer=webgl`.
- **Measured:** snapshot of ≈2 250 objects ≈9.5 ms (every 2 s, only while the Inventory tab is open), filter ≈0.5 ms per keystroke; nothing per frame when closed; main thread unchanged (20–21% active on this machine, same as HEAD).

## ✅ Phase 14 — Flora, the local-LLM city assistant (2026-10-27)

- [x] Local LLM engine ported from Andai (D-043): wllama (GGUF in OPFS, pinned commit + sha256 verified, WebGPU, multi-threaded under COOP/COEP) in the browser; native MLX in Rust on Apple Silicon desktop (`src-tauri/src/llm/`, `mlx.rs`, verified checkpoint store `models/`), same `generate` API
- [x] Agent loop (`src/ai/agent.ts`): letter-choice decision → grammar-held JSON arguments (ids, types and districts narrowed to real values; request-named values pinned) → `checkArgs` → approval for `mutate` → run → observe; plain commands routed without a decision; questions never act; one action per turn
- [x] Action tools (`src/sim/actionTools.ts`): `build` (finds a valid lot), `demolish`, `connect_highway` (to the main grid), `fix_issue` (standard remedy per issue), `bloom_retrofit`, `set_tax`, `take_loan`, `undo`, `find_sites`; all through undoable commands
- [x] Assistant panel (**U**, ✿ in the top bar): model download / load / delete with progress, chat with tool chips, approval cards, clickable object ids, quick prompts, "act without asking" toggle, slash commands (`/help`) that work without a model; city monitor notices (tier drops, crises, fail clock); ✿ Ask on the inspector
- [x] **More tools** (D-044): insight tools (`sim/insightTools.ts`: `advisor_tips`, `city_trends`, `budget_breakdown`, `crisis_status`, `building_types` by need), more actions (`build_many`, `mist_soil`, `repay_loan`), game tools (`set_speed`, `show_lens`, `camera_overview`, `open_dashboard`, `explore_mode`, `save_game`); 29 tools, menus picked per request (`selectMenu`)
- [x] **Command console** (D-044): Flora restyled as a holographic instrument (sigil, grid and scanline glass, chamfered mono controls, mission-log process lines, authorization cards); maximize (⤢, **Shift+U**) into a wide console with a live telemetry rail (system LEDs, vitals, alerts, session, actions log with undo, quick ops); tool results render as telemetry rows
- [ ] Deferred: Laya decision model (Andai's 10 ms typed decisions), multi-action plans with one approval, proactive advice (the model reviewing the city on its own), Windows/Linux GPU builds
- **Accept:** ✅ `tests/assistant.test.ts` (action tools on the founding city, grammars, scripted agent loop: lookup → approved action → answer, decline, retry, routing, question guard); Rust `cargo test --lib` (31: store, grammar incl. every BloomGrid tool grammar, template) and `--ignored llm_qwen3_` (token parity with mlx-lm). Real models: `bun run ai-probe` (Qwen3 0.6B / 1.7B in headless Chrome) and the desktop app (Qwen3 1.7B MLX).
- **Measured:** browser (WebGPU, M-series): Qwen3 1.7B 35–60 tok/s, a turn 2.5–9 s; desktop MLX: 1.7B loads in 0.4 s, 310–345 tok/s, a turn 0.6–1.5 s. Boot unchanged (assistant init 0 ms; wllama is a lazy 314 KB chunk loaded on first open).

## ✅ Phase 15 — Playable on phones (2026-10-28)

- [x] Compact HUD (`ui/mobile.css`, `body.compact`): two-row top bar, chip → sheet panels (City Pulse, Flora-Net, lenses), bottom-sheet inspector (side sheet in landscape), scrolling toolbar, full-screen dashboard, assistant, settings and modals; desktop-only instruments hidden (D-045)
- [x] Touch input (`input/Input.ts`): pinch zoom, twist rotate, two-finger pan / tilt; one-finger pan where the tool doesn't draw; tap-to-preview, tap-again-to-confirm for build, retrofit, mist and demolish; ⟳ Rotate card in the build tray
- [x] Touch devices default to Medium quality; viewport fit, safe-area insets, no double-tap zoom
- [x] Flora on phones: orb beside the toolbar, full-screen console (D-046)
- [x] Flora's dossier (D-046): Console · Profile (directive stack = the exact system prompts, live context feed, protocols) · Tools (every agent tool as a card with effect, policy, parameters, keywords, usage; run or compose from it)
- [x] Desktop HUD merges (D-047): telemetry strip inside City Pulse, explore bar → view-mode dropdown in the top bar, Flora's orb beside the toolbar on every screen
- [x] Wind power (D-047): Breeze Turbine building with spinning rotors (`modules/wind`), Windward Isle wind farm and waterfront rows in the founding city; clean energy 74% → 99%
- [x] City map (D-048): ⌗ MAP in the top bar / **Y**: districts tinted, outlined and named, legend with buildings and residents, camera marker, click to fly
- [x] Zoned founding city (D-049): living, work, industry, entertainment, sports, utility, civic and park zones (saved, on the city map and in the inspector); 5 industry + 5 sports buildings; Pod Interchanges, Skyline Hill transit and service lanes (flow 0.84 → 0.94, unemployment 8% → 0%)
- [x] Hazards (D-050): earthquakes, thunderstorms with lightning, industrial and heat fires that spread; Ember Watch stations, crews, ruins and repairs; incident log (dashboard Incidents tab); Flora incident tools and notices
- [x] Fireworks (D-068): Fireworks Factory, five shell kinds, nightly 21:00 show and steward launches (top-bar button, dashboard Fireworks tab, Flora); harmony afterglow vs novelty fatigue, visitor income, smoke and stray-spark fires; GPU-flown particles (one draw call during a show)
- [x] Build tab explains itself (D-069): action tiles and click-only category chips, an explanation card for every action (what, how, cost) and building (numbers, abilities), floating 3D preview of the building; two waterfront Fireworks Factories in the founding city
- [x] Flicker probe (`bun run flicker`) and anti-aliasing of moss edges, façade patterns, glass mullions, sky-lane dashes and small lights; instant animated Return to nature; Ctrl/⌘-drag group selection with batch removal and Delete key (D-070)
- [x] Shaped fireworks (hearts, Olympic rings, butterflies) and sky messages via Flora (`text`, `shape`); the top status bar fits its width, shedding labels and minor items in order (D-071)
- [ ] Deferred: explore modes on touch (virtual stick), a phone-sized Flora model, PWA install, wind strength varying with weather, zone rules for player building (warnings when a factory goes in a living zone)
- **Accept:** ✅ `tests/touch.test.ts` (tap, gesture cancels the press, pinch/twist deltas, tilt lock); `bun run snap -- --mobile --eval @scripts/scenes/mobile.js` (portrait and `--size 844x390`, WebGPU and WebGL); desktop HUD unchanged.


## 🚧 Phases 16–22: Feature plan v4 (designed 2026-10-31)

Design and checklists in [`plan-v4.md`](plan-v4.md); tick here as phases land.

- [x] Phase 16: Fresh island start: city name, Fishing Boat Docks, earned sea wonders, locked Aeroline / sky-lanes / Flora (credits per request), unlock projects, how-to-play wizard (D-072; Goals on phones and the Aeroline build animation followed in D-080)
- [x] Phase 17: Music and sound: synthesised Web Audio (generative mood music, surf/hum/wind/rain/birds ambience, event effects), volume sliders, **,** mute (D-077; train, pod and fire-crackle sounds followed in D-080)
- [x] Phase 18: Building levels 1–3 and ageing (upkeep growth, weathering, renovate) (D-073)
- [x] Phase 19: Visible damage (scorch, broken facilities, rubble) and interactive objects (turbine on/off, factory pause) (D-075; floodgates come with the tsunami in Phase 21)
- [x] Phase 20: Logic and consequences: consequence rules, stocks and delays, Cause & effect feed, insurance and credit rating (D-074)
- [x] Phase 21: Tornado and tsunami, risk model, prevention, damage reports and trends (D-076; the Risk lens followed in D-080)
- [x] Phase 22: Polish and balance: fresh-island pacing test (scripted steward) and retuned unlocks, Flora's `goals_status` / `start_project` and a progression line in her brief, no tier alarms while a new city settles (D-078; the trailer update shipped as D-079)

## ✅ Seedvault: city knowledge base (2026-11-01)

- [x] Shipped guides in `docs/knowledge/` (basics, systems, cause & effect, 14 incident runbooks, playbooks)
- [x] Live reference generated from the game's registries (crises, consequences, lenses, issues, rules, buildings)
- [x] Journal on the device (IndexedDB / desktop `knowledge` folder): notes, field logs per incident kind, consequences, recoveries (fix log)
- [x] Seedvault dialog (**?** / F1, top-bar book): search, source filters, categories, reader with outline and links, note editor, phone layout
- [x] Flora: `knowledge_catalog` → `knowledge_read` (two-level retrieval with `narrow` / `follow`), `knowledge_note`, `knowledge_open`; verified with `bun run ai-probe` (qwen3-1.7b)
- **Accept:** ✅ `tests/knowledge.test.ts`; snaps on WebGPU, WebGL and `--mobile` (D-088)

## ✅ Flora plans: one-click build proposals (2026-11-01)

- [x] `proposeBuilds` / `diagnose` (sized, unlocked, sited, affordable plans) and the `propose_builds` tool
- [x] Proposal cards in the console (Build, Lot, Locate chips, Undo); Locate chips on every build result; cards on tier-drop alerts
- [x] Advice and "why" follow into proposals; planning questions routed; planner-style reply prompt
- **Accept:** ✅ `tests/proposals.test.ts`, `bun run test:rust`, ai-probe, in-game one-click build snap (D-089)

## ✅ Flora: bulk building actions, fresh conversation per city (2026-11-01)

- [x] `batch` command (one undo for many changes) and `act_on_buildings` (turn on/off, renovate, upgrade, repair, return to nature by type / district / query)
- [x] Request-driven narrowing (action, district, type, query) and reply loop guard
- [x] Conversation, alerts and recent actions reset on a new or loaded city
- **Accept:** ✅ `tests/bulk.test.ts`, `bun run test:rust`, ai-probe (D-091)

## ✅ Waking Flora (2026-11-01)

- [x] Dormant orb (asleep / ready / waking ring) and a dormant console card with one-click Build per condition
- [x] Ready toast and callout; Wake button starts the project; progress while waking
- [x] Awakening ceremony (Data Spire light column and shockwaves, sigil assembly, greeting, orb burst, chord)
- **Accept:** ✅ `tests/flora.test.ts`; snaps of each stage and the phone card (D-092)

## ✅ City moments (2026-11-01)

- [x] Generic ceremony (tones, emblems, grand / minor, 3D column and shockwaves, sounds), Flora's awakening on it
- [x] Triggers: unlocks, sea wonders, population milestones, golden age, reputation rules, weathered disasters, first top level
- [x] Queue and baselines; Settings → Display → Moments (all / major / off)
- **Accept:** ✅ snaps of four moments; no moment on load (D-094)

## ✅ First-impression models (2026-11-01)

- [x] Kit detail helpers; Garden Residence, Fishing Dock, Work Dome, Water Works rebuilt; Ember Watch, Solar Spire, Bloom Park detailed
- [x] Fishing boats: lofted hulls, two designs, wakes, believable scale
- [x] Waterside buildings face the water (scenario, site finder, Build tool)
- [x] Highway levels: raw track → Living Highway → Bloom Boulevard (D-096)
- [x] Canopy Tower, Living Studio, Orchard Stack, Drone Fabricator, Pod Dock, Phyto Garden, Data Spire, Storm Shelter detailed (D-096)
- [x] Industry (5), sports (5) and twelve landmarks detailed; `bench` / `entrance` / `forecourt` / `lilies` helpers (D-097)
- [x] The rest of the catalogue at street level (39 more; `railRing`, `footbridge`); Flora Hive and Mangrove Seawall left as they are (D-097)
- [x] Things meet the drawn ground: triangle heights, re-seated buildings, walkers on roads, parting grass (D-098)
- [x] Lot grading: lots levelled and lifted to their street, rising banks cut to ramps; showcase hollows 23 → 3 (D-099)
- [x] Founding city grown from its centre: level 3 core, level 2 middle rings, denser ring mixes, mid-side docks, boulevards; ≈53k residents, flow 1.0 (D-155)
- [x] No buried ground floors: buildings stand at `Grid.padOver` (lot top or the ground one step out), lots lift to meet a higher neighbour, banks cut flush one tile out (D-154)
- **Accept:** ✅ snaps (day, night, WebGL), `tests/orient.test.ts`, draw calls and boot measured, flicker probe (D-095)


## ✅ Juice: first-play rewards (2026-11-06)

- [x] Steward milestones: 18 data-defined goals with claimable rewards, saved and hashed (`sim/milestones.ts`, save v17)
- [x] Milestone tracker card (Build shortcut, glowing Claim, confetti, fold to a pill; phone strip) and Goals tab section
- [x] Residents' tip bubbles: sim-valued tips (`collectTip`), quotes that hint at shortages, combos up to ×5, Settings toggle
- [x] Build ready burst with what the building adds and build streaks; coins fly into the credits counter; sounds
- **Accept:** ✅ snaps (desktop, phone, WebGL) with `scripts/scenes/juice.js`, `tests/milestones.test.ts`, perf unchanged (D-118)

---

## ✅ Phase 23 — Quality pass: look, life, feel, happenings (2026-11-07)

- [x] Look: display-space grade (time of day, weather), bloom by time of day, height + sunward fog, live environment tint, cloud shadows, FXAA on Medium (D-120; GTAO tried on Ultra and removed, D-124)
- [x] Water: fresnel toward the live sky, sun glitter, a shore wash line and wet sand (D-120)
- [x] Feel: amber ghost for warnings, service-area ring and pairing / land value in the Build tooltip, landing ripple and dust, zoom to the cursor, pan inertia (D-121)
- [x] Life: street walkers from the activity field, butterflies by day and fireflies at night (D-122); detailed walkers (limbs that swing, hair, eyes, smile) and butterflies with patterned fore and hind wings, explore-only (D-124)
- [x] Happenings: residents' requests, festivals, bumper catches, cruise visits; card, toasts, moment, Flora tool, guide; save v18 (D-123)
- [x] Highways land on both banks: abutments on steep banks, landing a drag released over water, the better L route, skip reasons in the tooltip (D-125)
- [x] Walkers faster and clear of the car lanes (D-125); fish, rabbits and birds in explore modes (D-126)
- **Accept:** ✅ snaps WebGPU + WebGL, `tests/happenings.test.ts`, `placementPreview`, `zoomPivot`; perf within noise (D-120), `tests/roadPlan.test.ts`

## ✅ Phases 24–29: Plan v5, a city that thinks back (designed 2026-11-13)

Design and checklists in [`plan-v5.md`](plan-v5.md); tick here as phases land.

- [x] Phase 24: Foresight: trends and forecasts from the pulse history, forecast advice sized to the projected gap, proactive Flora notices, Coming up strip, forecast lines on the stat cards, `whats_coming` (D-157)
- [x] Phase 25: Policies: eight ordinances with trade-offs, maintenance / response / ecology budgets, business tax with a staffing squeeze, steeper resident tax above 16%, Policies tab, Flora tools (D-158; deferred: Open data and Emergency reserve ordinances, green roofs as a build-cost multiplier) with a tolerance band
- [x] Phase 26: Living demand and districts: district approval (city harmony is its resident-weighted mean), homes fill toward it and migrate faster in or out, level-ups need local demand, commute length and job types (service / industry / creative / ecology) with matched commuting, petitions / protests / praise, district voices on tip bubbles, City map Approval mode, inspector district card, `district_report` (D-159)
- [x] Phase 27: The Director: neglect escalates into crises (polluted coast → algal bloom, heat island → heatwave, long debt → workers' strike, strained grid → grid failure; low approval → protest stays with the Phase 26 happenings), crisis chains (monsoon → landslide on bare slopes, heatwave → industrial fire, quake → grid failure), a tension / mastery director pacing crisis odds, happenings and calm gaps to the difficulty's band, structural drift so the showcase no longer runs itself, Risk lines in Coming up, save v22 (D-167; deferred: request size, a Settings toggle, a City Pulse tension readout)
- [x] Phase 28: Charters and eras: seven civic charters (Bronze / Silver / Gold: credits, perks, titles; three at a time), eras Seedling → Grove → Canopy → Bloom (ordinance slots on a growing island, a higher director band, the Bloom Expo), the Emergency reserve ordinance, a live legacy score in Goals, Water Crisis Rescue and Debt Island challenges in the New Chapter dialog, save v23 (D-168; deferred: cosmetic rewards)
- [x] Phase 29: Living stories and Flora plans: three resident story arcs (fisher, founder, flooded family) with choices, goals and lasting outcomes, a story card with Visit / Walk there, `propose_plan` with one-approval plan cards (one undo), plans on Flora's critical heads-ups, Not now and Flora's memory of declined advice (advice field log), save v24 (D-169)

---

## ✅ The Tide Remembers: background story and the Chronicle (2026-11-21)

- [x] Canon bible `docs/lore/bible.md` (timeline, seven parts, peoples, characters, gazetteer, mysteries, style guide) (D-192)
- [x] Chronicle sim (`sim/chronicle.ts`): 28 pages with triggers, last-page choice, save v26, hashed, tests
- [x] Build → Chronicle tab, toasts, *Old stories* First; Seedvault *Chronicle* shelf gated by pages; Flora `chronicle_status`
- [x] Film "What the Sea Remembers" for the Sunken Colonnade
- [x] Resident arcs: Marble in the bay, The Concord's offer, The Lantern archivist
- [x] Wonder tales, hero descriptions, era lines and the steward guide aligned with the canon
- [ ] Later: Chronicle pages in the model gallery's Cutscenes hall as readable exhibits; a second film for the last page

## ✅ Phases 30–33: Plan v6, The Island Remembers (designed 2026-11-22)

A time-lapse film of the player's own island, from the founding to now, recorded by a history ledger and played
over the real city. Full plan: [`plan-v6.md`](plan-v6.md).

- [x] Phase 30: History ledger: births, demolitions, roads, level changes, marks and samples recorded in the sim, save v28, hashed (D-219)
- [x] Phase 31: Replay timeline (pure, tested) and veiled renderers (buildings, roads, bridges, wind rotors)
- [x] Phase 32: The film "The Island Remembers" on location: camera, day arc, counters, timeline bar, captions, score, Replays entry
- [x] Phase 33: ghosts of demolished buildings, levels through time, crisis flares, project-gated Aeroline / drones / ferry / jet, offered at each era and on game over, Flora `play_timelapse`, City map History slider, packed ledger (save v29) (D-221)

---

## ✅ Phases 34–36: Plan v7, Postcards from the future (designed 2026-11-22)

Flora runs a copy of the city forward ("if nothing changes") in a worker and plays where it is heading as a film
over the real island, ending on a postcard with her best levers. Full plan: [`plan-v7.md`](plan-v7.md).

- [x] Phase 34: The forward run: `sim/foresee.ts` projection (snapshots, samples, levels, ruins, incidents, sea rise, council verdict), worker + `future` service
- [x] Phase 35: The postcard film "If Nothing Changes" played forwards on location, postcard card with deltas and three levers
- [x] Phase 36: Entry points (Flora `look_ahead`, Coming up, indicator panels) and the what-if loop (*vs last*, *See the difference*) (D-224; deferred: three futures, a proactive offer)

## ✅ Phases 37–40: Plan v8, The Archipelago (2026-11-23)

Four neighbouring islands with stewards of their own: trade agreements, envoys, relations and perks, their storms
reaching the island; a sea chart, an envoy card, the islands on the horizon with cargo boats. Full plan: [`plan-v8.md`](plan-v8.md).

- [x] Phase 37: The neighbours in the sim: `sim/archipelago.ts`, trade through the main grid, dispatches, tiers and perks, save v30 (D-225)
- [x] Phase 38: The Archipelago chart (**T**) and the envoy card
- [x] Phase 39: The islands on the horizon, squalls, cargo boats, gallery hall
- [x] Phase 40: Flora `neighbour_islands` / `set_trade`, lore, Chronicle page, Seedvault guide and live reference (D-227)

## ✅ Phases 41–42: Plan v9, The Three Promises and Halcyon's road (2026-12-22)

The canon's three promises become a visible rule the sea wonders depend on, and the steward is offered the drowned
city's own shortcuts. Full plan: [`plan-v9.md`](plan-v9.md).

- [x] Phase 41: The promises in play: `sim/promises.ts`, save v31, Choir wonders wait and dim, Tide Gates stay open (D-266)
- [x] Phase 42: Halcyon's road: reef-lime kilns, Concord wall, building on reclaimed land

---

## Tech debt / open issues

Keep this list current; remove items when fixed.

- [ ] Remaining CPU is three's per-draw overhead (≈100 visible instanced batches). `BatchedMesh` and shadow cuts were measured and rejected (D-031); next lever if content grows is GPU-driven culling with indirect draws.
- [ ] Draw calls are ~200–225 with ~1700 buildings; ~2× more content would approach the budget. Next steps if content grows: merge far chunks into static impostor meshes, or GPU-driven culling with indirect draws.
- [ ] JS bundle is about 1.25 MB (three.js dominates); the Tweakpane inspector is already a lazy 150 KB chunk. Lazy-load future modules too.
- [ ] Main thread blocks during world generation (terrain + flora, about 0.2 s now); move to a worker when the sim moves.
- [ ] Utility networks are global per highway component (no per-district capacity limits).
- [ ] Field passes run on the main thread on their own tick (D-029: ≤ ≈3 ms p95, pulse tick ≈0.4 ms). If maps or fields grow, move them (and world generation) to a worker.
