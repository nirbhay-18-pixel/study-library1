import { expect, it } from 'vitest';
import { initialLayout, catalog, type Kind } from '../campus/catalog';
import { validate, findSpace } from '../campus/placement';
it('keeps both presets valid and can add every type to an empty room', () => {
  for (const study of [true, false]) expect(validate(initialLayout(study))).toBe('');
  const layout = initialLayout();
  layout.items = [];
  for (const kind of Object.keys(catalog) as Kind[]) {
    layout.items.push(findSpace(layout, kind)!);
    expect(validate(layout)).toBe('');
  }
  expect(findSpace(layout, 'tv')).toBeUndefined();
  expect(findSpace(layout, 'console')).toBeUndefined();
});
it('checks rotations, collisions and clear entrances', () => {
  const room = initialLayout();
  const bed = room.items.find((i) => i.kind === 'bed')!;
  room.items = [{ ...bed, x: 6.1 }];
  expect(validate(room)).toBe('');
  room.items[0].turn = 1;
  expect(validate(room)).toContain('walls');
  room.items = [bed, { ...bed, id: 'extra' }];
  expect(validate(room)).toContain('overlap');
  room.items = [{ ...bed, x: 0, z: 4 }];
  expect(validate(room)).toContain('entrance');
  expect(validate({ ...room, width: 9, items: [] })).toContain('10 to 32');
  expect(validate({ ...room, width: 33, items: [] })).toContain('10 to 32');
});
