# Plan v9: The Three Promises and Halcyon's road (Phases 41–42)

Status: ✅ Phases 41–42 done (2026-12-22, D-266). Mirrored in `docs/roadmap.md`.

## Idea

The canon says wonders rise because the city keeps the reef-singers' Three Promises, and the steward's charge is to
restore Halcyon's glory without repeating its fall. Neither was playable: wonders rose on population and scores, the
promises were invisible, and reclaiming the sea (the third promise) cost nothing in the story. Plan v9 makes the
promises a visible, breakable rule, and offers the steward Halcyon's own shortcuts.

## Phase 41: The promises in play

| Promise | Broken | Kept again |
| --- | --- | --- |
| Keep the reef healthy | reef health < 0.5 | ≥ 0.65 |
| Take only what it can spare | fish stock < 0.3 | ≥ 0.36 |
| Never build where the water wants to be | a building (not nature, not a defence) on reclaimed land | none stands there |

- [x] `sim/promises.ts`, state `sim/promiseState.ts` (`city.promises`, save v31, hashed)
- [x] While any is broken: no new Choir wonder, risen ones dim (model and harmony), Tide Gates stay open. The Sunken
      Colonnade is Halcyon's ruin and is exempt
- [x] City Pulse card, toasts, Goals notes, wonder inspector, placement and reclaim warnings, advisor rule, Flora
      (`goals_status`); Flora's site search never offers a lot that would break one
- [x] Consequence rules `reef-loss` and `filled-land`

## Phase 42: Halcyon's road

| Shortcut | Pays at once | Costs later |
| --- | --- | --- |
| Reef-lime kilns (policy) | credits every second | the reef falls within a day or two |
| Concord wall (policy) | floods halved | upkeep grows daily for ten days, harmony falls, the reef suffers |
| Reclaim (existing tool) | flat land by the sea | building on it breaks the third promise and floods |

- [x] Shortcut policies take no ordinance slot and sit in their own list under Policies
- [x] One warning the first time each is taken; Chronicle pages *The Great Paving* and *One More Wall* record it

## Left for later

A second Long Tide as an ending; draining marsh as its own tool; a 3D model of the Concord wall; counting highways
on reclaimed land.
