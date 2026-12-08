import { defineBuilding } from '../types';
import { lamp } from '../kit';

/**
 * The Solstice Fountain (D-264): a tiered stone fountain in the Civic Ring, beside the Aurora Gemini's plaza. Its
 * stone is designed in Forma (`src/assets/kit/forma/solstice-fountain.sculta`, rebuilt by `bun run forma:fountain`)
 * and registered as kit pieces, so it weathers and lights like the rest of the city. The water is the `fountain`
 * module's: five shows that take turns on the clock, drawn from `FOUNTAIN` in the water material.
 */
export default defineBuilding({
  id: 'solstice-fountain',
  name: 'Solstice Fountain',
  description:
    'A tiered stone fountain that puts on five water shows in turn: a ring of arches, dancing jets, a tiered cascade, a crown geyser and, after dark, a coloured mist.',
  category: 'nature',
  footprint: [3, 3],
  stats: { cost: 900, energy: 0, eco: 2, happiness: 9, population: 0, jobs: 0, pollution: 0, water: -4 },
  growthTime: 60,
  recipe(b) {
    // The basin's water surface sits just under the rim (the Forma model's basin top is at 0.14).
    b.add({ piece: 'pool', p: [0, 0.12, 0], s: [2.5, 0.02, 2.5] });
    // Stone: basin and rim, pedestal, three tiers, column, crown, scalloped lip and the nozzle posts.
    b.add({ piece: 'solsticeStone', p: [0, 0, 0], s: [1, 1, 1], tint: 0xe9dfcb });
    // The gold finial, and the lamp caps that glow on the posts after dark.
    b.add({ piece: 'solsticeFinial', p: [0, 0, 0], s: [1, 1, 1], tint: 0xe2b860 });
    b.add({ piece: 'solsticeLamps', p: [0, 0, 0], s: [1, 1, 1], tint: 0xfff1c2, glow: 1 });
    // Street lamps at the corners of the plot, on the ground beyond the round basin.
    for (const [x, z] of [
      [-1.3, -1.3],
      [1.3, -1.3],
      [-1.3, 1.3],
      [1.3, 1.3],
    ] as const)
      lamp(b, x, 0, z);
  },
});
