import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { SOLSTICE_PARTS } from './solsticeFountain';

/**
 * Forma geometry as kit piece geometry (D-264): the named parts of a generated Forma model (see
 * `scripts/forma/solstice-fountain.mjs`) merged into one indexed mesh in absolute world units, pivot at the
 * building's centre on the ground, so a recipe places it with scale 1. Normals come from the welded mesh; a
 * `uv` of zeros keeps the shared materials' attribute layout.
 */
export function formaGeometry(names: readonly string[]): BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  for (const name of names) {
    const part = SOLSTICE_PARTS[name];
    if (!part) throw new Error(`No Forma part "${name}"`);
    const offset = pos.length / 3;
    pos.push(...part.p);
    for (const k of part.i) index.push(k + offset);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The fountain's parts by kit piece: stone (tinted), the gold finial, and the lamp caps that glow at night. */
export const SOLSTICE_STONE = [
  'basin',
  'column',
  'pedestal',
  'plinth',
  'posts',
  'rim',
  'scallops',
  'spire',
  'tier1',
  'tier2',
  'tier3',
] as const;
export const SOLSTICE_FINIAL = ['finial'] as const;
export const SOLSTICE_LAMPS = ['lampcaps'] as const;
