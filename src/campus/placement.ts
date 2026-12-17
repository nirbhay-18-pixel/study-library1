import { bounds, catalog, type Layout, type Item, type Kind } from './catalog';
import { box } from './world';
import type { Box2D } from '../utils/libraryLayout';
const overlaps = (a: Box2D, b: Box2D) =>
  a.minX < b.maxX - 1e-8 && a.maxX > b.minX + 1e-8 && a.minZ < b.maxZ - 1e-8 && a.maxZ > b.minZ + 1e-8;
export function validate({ width, length, items }: Layout) {
  if (![width, length].every((v) => Number.isInteger(v) && v >= 10 && v <= 32))
    return 'Use whole metres from 10 to 32.';
  if (items.length > 100) return 'Maximum 100 objects.';
  const ids = new Set<string>(),
    seen: Box2D[] = [];
  const entry = box(0, length / 2 - 1.5, 2.5, 3);
  for (const item of items) {
    if (
      !Object.prototype.hasOwnProperty.call(catalog, item.kind) ||
      ids.has(item.id) ||
      !item.id.match(/^[a-zA-Z0-9-]{1,48}$/) ||
      ![0, 1, 2, 3].includes(item.turn) ||
      ![item.x, item.z].every((v) => Number.isInteger(10 * v))
    )
      return 'Invalid object.';
    ids.add(item.id);
    if (items.filter((i) => i.kind === item.kind).length > catalog[item.kind][2])
      return 'Limit reached for ' + item.kind + '.';
    const footprint = bounds(item);
    if (
      footprint.minX < -width / 2 ||
      footprint.maxX > width / 2 ||
      footprint.minZ < -length / 2 ||
      footprint.maxZ > length / 2
    )
      return 'Move the ' + item.kind + ' inside the walls.';
    if (overlaps(entry, footprint)) return 'Keep the entrance clear.';
    if (seen.some((b) => overlaps(b, footprint))) return 'Objects cannot overlap.';
    seen.push(footprint);
  }
  return '';
}
export function findSpace(layout: Layout, kind: Kind): Item | undefined {
  if (
    layout.items.filter((i) => i.kind === kind).length >= catalog[kind][2] ||
    layout.items.length >= 100
  )
    return;
  const item = { id: crypto.randomUUID(), x: 0, z: 0, turn: 0, kind };
  const taken = layout.items.map(bounds);
  taken.push(box(0, layout.length / 2 - 1.5, 2.5, 3));
  const [w, d] = catalog[kind];
  for (let z = -layout.length / 2 + d / 2; z <= layout.length / 2 - d / 2; z += 0.5)
    for (let x = -layout.width / 2 + w / 2; x <= layout.width / 2 - w / 2; x += 0.5) {
      item.x = Math.round(x * 10) / 10;
      item.z = Math.round(z * 10) / 10;
      if (!taken.some((b) => overlaps(b, bounds(item)))) return item;
    }
}
