/**
 * The charms' look (D-175): the island cat's coats and names (the cat itself is 3D, `cat3d.ts`, D-248) and the paper
 * plane, as static inline SVG (markup we wrote, never data, so `innerHTML` is safe here).
 */

/** A coat: fur, belly / muzzle, markings. */
export interface Coat {
  id: string;
  fur: string;
  belly: string;
  mark: string;
  /** Eyes: dark on light coats, bright on dark ones (or they vanish). */
  eye?: string;
}

export const COATS: readonly Coat[] = [
  { id: 'ginger', fur: '#f0a14a', belly: '#fde6c4', mark: '#c9702a' },
  { id: 'grey', fur: '#8f9aa3', belly: '#e4e8ea', mark: '#6b757d' },
  { id: 'tux', fur: '#2e2f35', belly: '#f6f4ee', mark: '#2e2f35', eye: '#d4ec6a' },
  { id: 'cream', fur: '#efd9b4', belly: '#fbf3e3', mark: '#d6b98a' },
  { id: 'calico', fur: '#f6efe4', belly: '#fffaf2', mark: '#e08a3c' },
];

export const CAT_NAMES = [
  'Miso',
  'Pip',
  'Tofu',
  'Biscuit',
  'Mochi',
  'Pepper',
  'Nori',
  'Clementine',
  'Dumpling',
  'Juniper',
];

/** A folded paper plane, nose to the right (40 × 24). */
export const PLANE_SVG = `<svg viewBox="0 0 40 24" aria-hidden="true">
<path d="M1 11 39 2 14 15z" fill="#ffffff"/>
<path d="M14 15 39 2 18 22z" fill="#dfeaf0"/>
<path d="M14 15 16 21 18 22z" fill="#b9cdd8"/>
<path d="M1 11 39 2" stroke="#9fb7c4" stroke-width=".6" fill="none"/>
</svg>`;
