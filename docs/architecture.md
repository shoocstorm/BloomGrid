# Architecture

## Runtime layers

```
main.ts (light entry) ── ui/welcome (New Chapter dialog + Hologram; prefetches the game chunk + prepareCore)
   └── game/boot.ts (dynamic chunk) ── createGame(start)  core runtime: renderer, sim, input, tools, save, systems
        └── MODULES (dependency-ordered GameModules)
        world ─ construction ─ hud ─ debug ─ (future: pulse, overlays, crises, bloom, mobility, …)
```

| Layer     | Path                                   | Rules                                                                                                                                                              |
| --------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Core      | `src/core`                             | `Engine` (10 Hz fixed sim, interpolated render), `EventBus`, `CommandStack`, `SystemRegistry`, `Modules`, `Services`. No three.js.                                 |
| Sim       | `src/sim`, `src/ecs`                   | Deterministic and serializable. `City` owns `Grid` (corner heights + typed-array tile layers), the bitecs world, clock, credits and stats.                         |
| Content   | `src/content`                          | Pure data plus recipe functions; `KitBuilder` is renderer-agnostic.                                                                                                |
| Render    | `src/render`, `src/assets`             | Renderer factory, TSL material library, `ChunkedInstancer`, PostFX (selective bloom over the emissive MRT channel, then tone mapping and the display-space grade `render/grade.ts`; FXAA without MSAA, D-120; no AO, D-124), quality tiers, kit pieces, GLB `AssetManager`. |
| World     | `src/world`                            | Terrain chunks, scenic ring and skirt, water, atmosphere, flora, picking.                                                                                          |
| Game glue | `src/game`                             | `GameContext`, `ToolManager`, `SaveManager`, `createGame`, `boot.ts` (game chunk, `MODULES`), `start.ts` (`GameStart`: scenario or save, D-148).                   |
| Modules   | `src/modules/*`, `src/ui`, `src/debug` | Features. Each registers systems, commands, tools, services and events.                                                                                            |
| Platform  | `src/platform`                         | Storage and file export; web (IndexedDB) now, Tauri later.                                                                                                         |

**Boot (D-148).** A plain boot shows the welcome screen first: `main.ts` imports only the CSS, the boot screen and
`ui/welcome` (≈ 50 kB), and the dialog's choice becomes a `GameStart`. Meanwhile the game chunk loads and
`prepareCore` creates the GPU device and kit. `createGame` then founds the chosen scenario, or deserializes the save
before modules load (renderers sync it at init) and runs the modules' save hooks after, emitting `load:done`. URL
scenarios (scripts) skip the welcome.

**Inventory and agent tools (D-042).** `sim/inventory.ts` turns the city into JSON-ready `CityObject` records (readable
`id`, kind, type, district, status, issues, metrics) from registered kinds; `queryInventory` / `summarize` /
`inspectObject` answer every question about them. `modules/inventory` wraps it as service `inventory` (adds `focus` /
`select`), the dashboard's Inventory tab is its UI, and `core/AgentTools.ts` exposes the same queries as named,
schema-checked tools (service `agent`: `specs()` for an LLM request, `call(name, args)` to run one).

**City assistant (D-043).** `src/ai/` is a pure layer (no three, render or ui imports): `llm/engine.ts` (one
`generate` API over wllama in the page or MLX in Rust via `llm/native.ts`), `agent.ts` (the turn loop over any
`ToolHost`, engine-agnostic, so tests script the model), `grammar.ts`, `brief.ts`. `modules/assistant` hosts
it: registers the action tools (`sim/actionTools.ts`), owns the engine, the panel, approvals and the monitor.
Desktop: `src-tauri/src/{llm,models}/`, `mlx.rs` (`llm_*` commands; Apple Silicon only, `cfg(mlx)`).

## Simulation model (City Pulse)

| Piece             | Where                                                        | Notes                                                                                                                          |
| ----------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Tile grid         | `sim/Grid.ts`                                                | Corner heights, `occupant`, `road` (0 none, 1 highway, 2 bridge), pluggable layers                                             |
| Entities          | `ecs/components.ts`                                          | `Building`, `Greenery`, `Service` (network, power, water, occupancy, problem bits)                                             |
| Networks          | `sim/networks.ts`                                            | Highway connected components; buildings join via footprint perimeter                                                           |
| Pulse             | `sim/pulse.ts`                                               | Once per sim second: utilities per network → service levels → occupancy/staffing (homes toward their district's approval) → demand → district approval (`updateApproval`) → harmony (their resident-weighted mean) → budget → tiers → happenings → archipelago (D-225) → stories (D-169) → consequences → charters, eras, objectives (D-168) → chronicle (D-192) → director (D-167) → history |
| District approval | `sim/approval.ts`, `sim/approvalState.ts`                    | Per-district approval, streaks and moods (saved v21, hashed) from city-wide harmony terms plus local services, amenities, smog, commute and job match; tile → district lookup grid; migration figures; level-up demand gate (`wantsGrowth`); per-home commute and job match written by the mobility pass (`homeLayers`) (D-159) |
| Pulse state       | `sim/pulseState.ts`                                          | Tax rate, tiers, harmony breakdown, history ring buffers (plain data, saved)                                                   |
| Scenarios         | `sim/scenario.ts` + `content/scenarios/*`                    | Bulk, deterministic starting content applied before renderers attach; `level()` flattens land via saved terrain edits (committed in one refresh at the end) |
| Signature bridges | `sim/bridges.ts` + `modules/construction/BridgeRenderer.ts` | Straight bridge spans ≥ 8 tiles get a render-only superstructure by length; rebuilt on `road:changed` touching a bridge |
| Aeroline          | `modules/aeroline/` (`LoopPath`, `Guideway`, `Trains`, `Movers`): maglev loop drawn above the founding city's streets once a station exists; stations are `transit: { rail }` buildings; `aeroline` service gives the ride camera (D-041) |
| Building styles   | `render/materials/styles.ts`: finishes per building (wall pattern, windows, palette) carried in the seed's integer part; picked in `BuildingRenderer` (D-040) |
| Scenery           | `modules/scenery/` (`Clouds`, `SkyLife`, `SeaWonders`, `sites.ts`) | Render-only sky and sea decoration, no sim state: each piece is one merged mesh (`GeoBuilder` bakes primitives with per-vertex colour and glow); clouds, balloons, birds and whales move in the shader from `U.clock`. Clouds part along the camera→focus line and are raymarched volumes, one box each, sorted back to front on the CPU (D-262); sea wonders use the `scenery` material |
| Sky               | `render/sky.ts` (D-261) | One sky for the dome (`sky` material, drawn after the opaques and before the transparents), the sea's reflection and the cumulus' lighting: keyed gradient with sunset belt and Belt of Venus, a plane-projected high cloud deck on `U.clock`, sun and moon discs (`U.moonDir`), point stars |
| Named bridges | `sim/bridges.ts` | `setRoads` → `syncBridges`: records follow the grid's bridge spans; the level lives in the deck tiles' `roadLevel` (D-128) |
| Roadworks timeline | `modules/roadworks` `schedule` | On `road:changed`, the first renderer to ask gets a build delay per new tile; `RoadRenderer` (`aBorn`), deck slabs, piers and `BridgeRenderer` all build on it (D-128) |
| Commute entrances | `sim/mobility.ts` `accessTiles` | A building is reached from each footprint side touching a highway (that side's middle-most tile); jobs and commuters split evenly between them. A lot set back from the street (highway within `ROAD_REACH` = 3 tiles, D-127) gets one lane to the nearest highway tile |
| Fields            | `sim/fields.ts`                                              | Pollution / ecology / desirability / shore layers on the grid, recomputed every `FIELD_PULSES`                                 |
| Lenses            | `sim/overlays.ts`                                            | Registry of per-tile overlays (value + mask) → `modules/overlays` uploads to `overlayTexture`                                  |
| Advisor           | `sim/advisor.ts`                                             | Registry of pure advisory rules → `modules/advisor` renders and logs                                                           |
| Crises            | `sim/crises.ts`                                              | Crisis registry + scheduler → per-pulse `Modifiers` (D-015) → `modules/crises` visuals and HUD; the scheduler forecasts the director's queue (escalations, chain links) before rolling the odds (D-167) |
| Chronicle         | `sim/chronicle.ts`, `sim/chronicleState.ts`                  | `updateChronicle` after `updateObjectives`, every 5 pulses: writes found pages of the island's history (`PAGES`, canon in `docs/lore/bible.md`); `chronicleEnding` (undoable = false); state `city.chronicle` saved v26, hashed → `modules/chronicle` tab, Seedvault gate (D-192) |
| Stories           | `sim/stories.ts`, `sim/storyState.ts`                        | `updateStories` after `updateHappenings`: schedules a resident's arc, steps beats, checks goals and deadlines; mood and lasting outcomes join the consequence mods (`applyStories`); `storyChoice` (undoable = false); state `city.stories` saved v24, hashed → `modules/stories` card (D-169) |
| Plans, memory     | `sim/plans.ts`, `modules/assistant/memory.ts`                | `proposePlan` (pure) → `propose_plan` tool / proactive heads-up → plan card → one `batch`; declined step keys per viewer in local storage, decisions in the advice field log (D-169) |
| Charters, eras    | `sim/charters.ts`, `sim/eras.ts`, `sim/objectives.ts`, `sim/charterState.ts` | After `updateConsequences`: active charters step their measures and mark tiers (`updateCharters`), the era steps up (`updateEras`), a challenge's objectives settle (`updateObjectives`); perks join the consequence mods (`applyCharters`); state `city.charters` saved v23, hashed; a scenario's `challenge` is set up by `applyScenario` → `modules/goals` (D-168) |
| Director          | `sim/director.ts`, `sim/directorCore.ts`, `sim/slopes.ts`     | Runs last in the pulse (`updateDirector`, after `updateConsequences`): tension, mastery, pace / calm / drift dials and the crisis queue in `steward.director` (saved v22, hashed); the crisis step and the consequence rules read them on the next pulse. `directorCore` holds what `crises.ts` / `consequences.ts` import (no forecast import: cycle) (D-167) |
| Bloom & seasons   | `sim/bloom.ts`, `sim/seasons.ts`, `sim/blur.ts`              | Pollen / bloom / irrigation fields, symbiotic pairing, season from tick (D-018, D-020)                                         |
| Night life        | `sim/nightlife.ts`                                           | Derived pedestrian-activity field (pulse phase 4) → `bloomTexture` G → `activityGlow()` in materials (D-021)                   |
| Flora-Net         | `sim/floranet.ts`                                            | Saved soil zones (hydration, nutrients; pulse phase 3), pod mist, drone sorties, hive trimming → `modules/floranet` (D-023)    |
| Coast & weaver    | `sim/coast.ts`, `sim/weaver.ts`                              | Terrain edits + derived refresh, sea rise, seawalls; sky-bridges and banyan level → `modules/weaver`, world rebuilds (D-024)   |
| Assets & platform | `assets/AssetManager.ts`, `platform/`, `src-tauri/`          | GLB pieces/geometry with node materials and fallbacks; web (IndexedDB) or Tauri (JSON files) storage (D-026)                   |
| Explore (render)  | `modules/explore/`                                           | Walk / board / drone / pod follow-cam and photo mode over `CityCamera` (disabled while exploring), collider (D-025); City tour drives `CityCamera` with `cinematic` set (D-145) |
| Mobility          | `sim/mobility.ts`                                            | Commute flow field + congestion + pod routes + sky-lane network (`sim/skylanes.ts`, pulse phase 1) → `modules/mobility` GPU-animated agents, pods (`skypath.ts`, shared with the ride camera), sky-lanes, hub rings (D-022, D-051) |
| Happenings        | `sim/happenings.ts`                                          | Residents' requests, good surprises and district voices (petition, protest, praise) scheduled on the pulse (`updateHappenings` before `updateConsequences`); effects join the consequence modifiers (`applyHappenings`) or the district moods; a protest cuts its district's staffing in pass 2 → `modules/happenings` card (D-123, D-159) |
| Archipelago       | `sim/archipelago.ts`, `sim/archipelagoState.ts`              | Neighbouring islands: trade agreements move goods through the main grid in pass 1 (`tradeFlows`, credits in `stats.trade`); `updateArchipelago` after `updateHappenings` (contact by era, relations, their directors, envoys); perks via `applyArchipelago` in the consequence mods; state saved v30, hashed → `modules/archipelago` (chart, envoy card, horizon) (D-225, D-227) |
| Finance & upkeep  | `sim/finance.ts`, `sim/upkeep.ts`                            | Loans, austerity funding, building condition, highway overgrowth (D-016)                                                       |
| Stewardship       | `sim/steward.ts`, `sim/difficulty.ts`, `sim/stewardState.ts` | Fail clock, difficulty presets, saved steward state (D-017)                                                                    |

## Frame

1. `input` phase: tools hover/pick, camera update (mouse, keys, and touch: one finger = left button, two = pinch/twist/pan/tilt gesture that cancels the tool's press, D-045).
2. `sim` phase: 0..N fixed ticks (`clock → greenery → economy …`). **Only this phase mutates sim state**, besides commands.
3. `sync` phase: renderers mirror sim (building growth staging, atmosphere, instancer flush/LOD).
4. `render` phase: PostFX render (or `render.stage` when a full-screen stage replaces the city frame: the model gallery, D-171, and the 3D film stage, D-196; both hold the shared uniforms through `render/stageUniforms.ts`), HUD, debug overlays.

## Data flow

```
Player input → Tool → commands.execute(type, payload) → City mutation → bus.emit('building:added' …)
                                                                     → renderers / flora / HUD react
Sim systems (tick) → stats / ECS values → read each frame by sync systems
```

## Extension points

| Want to add              | Do this                                                                                                           |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Building                 | `src/content/buildings/<id>.ts` with `defineBuilding`                                                             |
| Kit piece / material     | `registerPiece` (`assets/kit/pieces.ts`), `define` (`render/materials/library.ts`)                                |
| Model gallery exhibit    | `services.get('gallery').add({ id, name, group, blurb, facts, levels, water, build })` in the module that owns the model; parts drawn onto a building type: `gallery.dress(defId, fn)` (D-171) |
| Anti-aliasing            | TRAA + depth-reprojected camera velocity in `render/PostFX.ts` (`taa` quality flag, D-161)                       |
| Distance switches        | `within` (`render/hysteresis.ts`); LOD dissolve `fade` in `define` + instancer `fadeAt` (D-162)                   |
| Surface relief / rooms   | `bumped`, `reliefFade`, `roomInterior` (`render/materials/surface.ts`, D-160)                                       |
| Generic roof detail      | `roofDetail` (`modules/construction/roofDetail.ts`), applied in `buildingTemplate` (D-160)                          |
| Sim system               | `System` with `phase: 'sim'` in the module that owns it; pure TS                                                  |
| Player action            | `commands.register(type, { apply, revert })`                                                                      |
| Tool                     | `ctx.tools.register({ id, hover, down, up, key, grid, dragPan })`                                                 |
| Event / service          | declaration-merge `GameEvents` / `GameServices`, then `bus.emit` / `services.provide`                             |
| Tile data                | `city.grid.addLayer(name, n => new Float32Array(n))`                                                              |
| Saved module state       | `services.get('save').addHook({ id, save, load })`                                                                |
| History for replays      | the sim's ledger `city.history` (`sim/history.ts`: births, demolitions, highway tiles, tiers, marks, samples; saved, hashed). A renderer that must hide unbuilt things in a replay honours the veil: `BuildingRenderer.veil/unveil`, `RoadRenderer.veil/reveal`, the render-only `building:veiled` event, or `timelapse.playing` (D-219) |
| Global shader input      | add a uniform to `render/uniforms.ts` (`U`)                                                                       |
| Boot stage               | `onProgress(label, fraction)` inside `createGame`                                                                 |
| Starting city            | `src/content/scenarios/<id>.ts` with `defineScenario` (`?scenario=<id>`, `?scenario=empty`)                       |
| Management metric        | compute in `sim/pulse.ts`, store in `CityStats` / `PulseState`, show in `modules/pulse/PulsePanel.ts`             |
| Data lens                | `registerOverlay({ id, label, icon, legend, smooth, compute })` in `sim/overlays.ts` (or a module)                |
| Advisor rule             | `registerAdvisorRule((city) => Advisory \| null)`                                                                 |
| Crisis                   | `registerCrisis({ id, name, icon, description, prep, lead, duration, weight, begin?, apply, followUps? })` in `sim/crises.ts`; a consequence rule's `escalate` queues one (D-167) |
| Pollinator / clean plant | `pollinators`, `cleanEnergy` on a building definition                                                             |
| Symbiotic pair           | `symbiosis: { partners, radius, pollutionMul, outputMul, label }` on a building definition                        |
| Spatial field            | deposit + `boxBlur` (`sim/blur.ts`), computed on its own pulse phase                                              |
| Right-hand HUD panel     | append to `ctx.services.get('hud').right`                                                                         |
| Animated building part   | draw the static part in the recipe; a module owns an `InstancedMesh` posed from `U.clock` per frame, synced on `building:added/removed`, `city:reset`, `terrain:changed` (see `modules/wind`, D-047); no shadows |
| Build action help        | `ACTION_HELP[toolId]` in `ui/buildHelp.ts` (short label, what, how, cost) for every tool in the Build panel          |
| Central top-bar control  | prepend to `ctx.services.get('hud').stats` (the city map button)                                                  |
| Top-bar control          | append to `ctx.services.get('hud').actions`; a dropdown menu hangs off its parent (the top bar), not the clipped panel |
| Button in the bottom dock | append to `ctx.services.get('hud').dockRow` (Flora's orb; the Build launcher on phones)                        |
| Foldable HUD panel       | toggle a `collapsed` class and register it with `ctx.services.get('hud').sheet(el)`: on phones it becomes an exclusive sheet (D-045) |
| Hazard / disaster        | `registerCrisis` in `sim/hazards.ts` (begin picks a place; per-pulse effects in `updateHazards`); damage via `damageBuilding`, fires via `ignite` |
| Fireworks                | `fireworks: { rate, storage }` on a def; state `city.fireworks`, per-pulse `updateFireworks` (`sim/fireworks.ts`); visuals listen to `fireworks:volley` (`modules/fireworks`, D-068) |
| Zone of an area           | `nameArea(name, x0, z0, x1, z1, zone)` in a scenario; read `city.areaAt(x, z)?.zone`; colours/labels in `ZONES` |
| Phone layout             | `.compact …` rules in `ui/mobile.css` (loaded last); `isCompact()` / `isTouchDevice()` in `platform/device.ts`    |
| Dashboard chart          | `new LineChart({ format, step })` from `modules/dashboard/LineChart.ts` (one series per chart)                    |
| Inventory object kind    | `registerInventoryKind({ kind, label, icon, prefixes, description, list, get?, details? })` in `sim/inventory.ts` (or a module); issue codes via `registerIssue` |
| Agent tool (LLM / script)| `ctx.services.get('agent').register({ name, description, input, effect, run })` (`core/AgentTools.ts`); pure-sim tools go in `sim/*Tools.ts` |
| Highway level            | `roadLevels(city)[tile]` (0 raw, 1 highway, 2 boulevard); change it with `setRoadLevels` (emits `road:level`) or the `upgradeRoad` command; capacity via `roadCapacity` (D-096) |
| Free-standing object     | a render-only thing the player can click (the cruise ferry, the Sky Guard jet): `registerPickable({ object, node, box, pad })` in `modules/construction/pick.ts`, and `hud.objectInspector(key, read)` returning an `ObjectSheet` (title, vitals, body, rows, actions; re-read twice a second); open it with `selection:changed` `{ eid: null, object }` (D-141) |
| Explore ride             | a service with `ride(eye, ahead): boolean` and a mode in `ExploreMode` / `CYCLE` / `LABELS` / `MENU` / `HINTS` (`modules/explore/index.ts`); the shared `ride` camera faces `ahead` and drag pitches it (Aeroline, ferry, jet) |
| City tour stop           | a `TourMover` in `tourMovers` (`modules/explore/index.ts`) for a moving wonder; fixed stops come from landmarks, districts and `WONDER_SITES` in `planTour` (`tour.ts`, D-145) |
| Show an object           | `cameraCtl.locate(x, z, { size, height })` (bird's-eye glide, cancelled by any input); emitting `selection:changed` draws the highlight (`modules/selection`, D-090) |
| Build proposal           | an advisory with `build` (or a case in `planFor`, `sim/proposals.ts`); the console renders any tool result with `proposals` as one-click cards and any `built` ids as Locate chips (D-089) |
| Knowledge doc (Seedvault)| a Markdown file with front matter in `docs/knowledge/<category>/` (format in `docs/knowledge/README.md`); numbers that live in code go in `sim/knowledgeRefs.ts` (live reference) instead (D-088) |
| Device-local documents   | `ctx.platform.knowledge` (`DocStore`: `list` / `put` / `remove`): IndexedDB on the web, `<app data>/knowledge/*.md` on the desktop |
| Agent tool follow-ups    | `narrow(schema, { request, observed })` holds arguments to what the turn has seen; `follow(result)` names the obvious next read the loop makes without a decision (D-088) |
| Agent tool the assistant offers | register with `effect: 'mutate'` for anything that changes the city (asked first, must run a command); `option` (one menu line) and `llmArgs` (the few arguments a model writes) |
