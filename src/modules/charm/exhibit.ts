import { Group } from 'three/webgpu';
import type { GameContext } from '@/game/context';
import { CAT_NAMES, COATS } from './art';
import { Cat3D, type CatPose } from './cat3d';
import { STRAY } from './cat';

const COAT_NAMES: Record<string, string> = { ginger: 'Ginger', grey: 'Grey', tux: 'Tuxedo', cream: 'Cream', calico: 'Calico' };

/** Acts the exhibit cycles through, with a length in seconds (`fly` lifts it off the floor, wings beating). */
const ACTS: [CatPose, number][] = [
  ['sit', 2.4],
  ['look', 3.2],
  ['groom', 3.4],
  ['yawn', 2.2],
  ['wings', 2.6],
  ['stretch', 2.1],
  ['walk', 3],
  ['loaf', 3],
  ['fly', 3.2],
  ['watch', 2.4],
  ['sleep', 3.6],
];

/**
 * The island's cat in the model gallery (D-183, 3D since D-248): the city's own winged cat on the stage, cycling its
 * acts; the levels are its coats, and the stray's shadow.
 */
export function addCatExhibit(ctx: GameContext): void {
  ctx.services.tryGet('gallery')?.add({
    id: 'cat',
    name: 'The island cat',
    group: 'Charms',
    blurb:
      'Every growing island has a shy stray on its rooftops. Befriend it (Build → Goals) and it becomes yours: it follows you across the roofs, opening its little wings to glide from one to the next, talks, warns you of trouble, loves a pet and brings the odd gift.',
    facts: [
      ['Names', `${CAT_NAMES.length}, one per island`],
      ['Coats', `${COATS.length}, one per island`],
      ['Acts', `${ACTS.length} here, more on the roofs`],
      ['Wings', 'Open on their own for every leap'],
      ['Earned by', 'Befriend the stray'],
    ],
    levels: [...COATS.map((c) => COAT_NAMES[c.id] ?? c.id), 'Stray'],
    build: (level) => {
      const coat = COATS[level];
      const cat = new Cat3D();
      if (coat) cat.paintCoat(coat);
      else cat.paint(STRAY, 1.6);
      cat.collared = !!coat;
      cat.root.rotation.y = -0.6;
      const holder = new Group();
      holder.add(cat.root);
      let i = 0;
      let left = ACTS[0]![1];
      cat.pose(ACTS[0]![0]);
      return {
        object: holder,
        update: (_t, dt) => {
          if ((left -= dt) <= 0) {
            i = (i + 1) % ACTS.length;
            left = ACTS[i]![1];
            cat.pose(ACTS[i]![0]);
            if (ACTS[i]![0] === 'sit') cat.meow();
          }
          // Flying: up off the floor and back down as the act ends.
          const fly = ACTS[i]![0] === 'fly';
          const goal = fly ? 0.25 + Math.sin(left * 3) * 0.03 : 0;
          cat.root.position.y += (goal - cat.root.position.y) * Math.min(1, dt * 4);
          cat.update(dt);
        },
      };
    },
  });
}
