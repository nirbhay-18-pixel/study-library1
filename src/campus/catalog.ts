import { box, type World } from './world';

export const catalog = {
  table: [1.8, 1, 24],
  chair: [0.8, 0.8, 48],
  bed: [1.6, 2.4, 12],
  sofa: [2.6, 1.2, 12],
  dining: [2.4, 1.2, 8],
  plant: [0.8, 0.8, 24],
  shelf: [1.8, 0.6, 12],
  tv: [2.4, 0.6, 1],
  console: [1, 0.6, 1],
  lamp: [0.6, 0.6, 12],
} as const;
export type Kind = keyof typeof catalog;
export type Item = { id: string; kind: Kind; x: number; z: number; turn: number };
export type Layout = { width: number; length: number; items: Item[] };
export function bounds(item: Item) {
  const [w, d] = catalog[item.kind];
  return item.turn % 2 ? box(item.x, item.z, d, w) : box(item.x, item.z, w, d);
}
export function interior(layout: Layout): World {
  return { ...layout, obstacles: layout.items.map(bounds) };
}
export function initialLayout(study = false): Layout {
  const items: Item[] = [];
  const add = (kind: Kind, x: number, z: number, turn = 0) =>
    items.push({ id: 'base' + items.length, kind, x, z, turn });
  add('plant', -6, -5);
  add('plant', 6, 5);
  add('shelf', -3.8, -5.5);
  add('lamp', 5.6, -4.7);
  if (study) {
    for (const x of [-4, 0, 4])
      for (const z of [-3, 1]) {
        add('table', x, z);
        add('chair', x, z + 1.2, 2);
      }
  } else {
    add('tv', 0, -5.4);
    add('console', 2, -5.4);
    add('sofa', 0, -1.6, 2);
    add('bed', -5, -2);
    add('dining', 4.5, 0);
    add('chair', 4.5, 1.3, 2);
    add('chair', 4.5, -1.3);
    add('table', -4, 3);
    add('chair', -4, 4.2, 2);
    add('lamp', -5.6, 4);
    add('plant', 3, 4);
  }
  return { width: 14, length: 12, items };
}
