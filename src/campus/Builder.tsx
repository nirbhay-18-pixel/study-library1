import { useState } from 'react';
import {
  Armchair,
  BedDouble,
  BookOpen,
  Flower2,
  Gamepad2,
  Lamp,
  Monitor,
  Sofa,
  Table2,
  Utensils,
} from 'lucide-react';
import { Panel } from './Directory';
import { catalog, bounds, type Kind, type Layout, type Item } from './catalog';
import { findSpace, validate } from './placement';
import { rpc, type Room } from './rooms';

const icons: Record<Kind, typeof Sofa> = {
  chair: Armchair,
  bed: BedDouble,
  plant: Flower2,
  console: Gamepad2,
  lamp: Lamp,
  tv: Monitor,
  sofa: Sofa,
  table: Table2,
  dining: Utensils,
  shelf: BookOpen,
};
export function Builder({
  room,
  close,
  saved,
}: {
  room: Room;
  close: () => void;
  saved: (r: Room) => void;
}) {
  const [base] = useState(room.version);
  const [draft, set] = useState<Layout>({ width: room.width, length: room.length, items: room.items });
  const [selected, pick] = useState('');
  const [kind, choose] = useState<Kind>('table');
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const { width, length, items } = draft;
  const active = items.find((i) => i.id === selected);
  function apply(change: Partial<Layout>) {
    const next = { ...draft, ...change };
    const problem = validate(next);
    fail(problem);
    if (!problem) set(next);
    return !problem;
  }
  function move(change: Partial<Item>) {
    apply({ items: items.map((i) => (i.id === selected ? { ...i, ...change } : i)) });
  }
  async function save() {
    fail('');
    wait(true);
    try {
      saved(
        await rpc<Room>('save', {
          p_room: room.id,
          p_version: base,
          p_width: width,
          p_length: length,
          p_items: items,
        }),
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Panel
      title="Room builder"
      close={() => {
        if (!busy) close();
      }}
    >
      <nav>
        {(
          [
            ['Small', 14, 12],
            ['Medium', 20, 16],
            ['Large', 28, 24],
          ] as const
        ).map(([name, w, d]) => (
          <button
            key={name}
            aria-pressed={width === w && length === d}
            onClick={() => apply({ width: w, length: d })}
          >
            {name}
          </button>
        ))}
      </nav>
      <nav>
        {(['width', 'length'] as const).map((key) => (
          <label key={key}>
            {key} · {draft[key]} m
            <input
              type="range"
              min={10}
              max={32}
              value={draft[key]}
              onChange={(e) => apply({ [key]: Number(e.target.value) })}
            />
          </label>
        ))}
      </nav>
      <nav>
        <label>
          Furniture
          <select aria-label="Furniture" value={kind} onChange={(e) => choose(e.target.value as Kind)}>
            {Object.entries(catalog).map(([k, v]) => (
              <option key={k} value={k}>
                {k} ({items.filter((i) => i.kind === k).length}/{v[2]})
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={() => {
            const item = findSpace(draft, kind);
            if (!item) return fail('Quantity limit reached or no free space.');
            if (apply({ items: [...items, item] })) pick(item.id);
          }}
        >
          + Add
        </button>
      </nav>
      <p>Select an object, then tap a free spot or use the arrows. Each grid square is 1 m.</p>
      <div
        className="floorplan"
        style={{
          aspectRatio: width + '/' + length,
          backgroundSize: 100 / width + '% ' + 100 / length + '%',
        }}
        onClick={(e) => {
          if (!active) return;
          const r = e.currentTarget.getBoundingClientRect();
          move({
            x: Math.round(((e.clientX - r.left) / r.width - 0.5) * width * 2) / 2,
            z: Math.round(((e.clientY - r.top) / r.height - 0.5) * length * 2) / 2,
          });
        }}
      >
        <span
          className="entry-area"
          style={{ width: 250 / width + '%', height: 300 / length + '%' }}
          aria-label="Keep the entrance clear"
        />
        {items.map((i) => {
          const b = bounds(i),
            Icon = icons[i.kind];
          return (
            <button
              title={i.kind}
              aria-label={i.kind + ' at ' + i.x + ', ' + i.z}
              key={i.id}
              aria-pressed={i.id === selected}
              onClick={(e) => {
                e.stopPropagation();
                pick(i.id);
                fail('');
              }}
              style={{
                left: 50 + (b.minX / width) * 100 + '%',
                top: 50 + (b.minZ / length) * 100 + '%',
                width: ((b.maxX - b.minX) / width) * 100 + '%',
                height: ((b.maxZ - b.minZ) / length) * 100 + '%',
              }}
            >
              <Icon
                size="84%"
                aria-hidden="true"
                style={{
                  maxHeight: '90%',
                  transform: `rotate(${-90 * i.turn}deg)`,
                  borderBottom: '2px solid #fbbf24',
                }}
              />
            </button>
          );
        })}
      </div>
      <label>
        Selected object
        <select value={selected} onChange={(e) => pick(e.target.value)}>
          <option value="">Choose an object</option>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.kind} · {i.x}, {i.z} · {90 * i.turn}°
            </option>
          ))}
        </select>
      </label>
      {active && (
        <nav>
          {(['Left', 'Up', 'Right', 'Down'] as const).map((a, j) => (
            <button
              key={a}
              aria-label={'Move ' + a}
              onClick={() =>
                move({
                  x: Math.round(active.x * 10 + [-5, 0, 5, 0][j]) / 10,
                  z: Math.round(active.z * 10 + [0, -5, 0, 5][j]) / 10,
                })
              }
            >
              {'←↑→↓'[j]}
            </button>
          ))}
          <button onClick={() => move({ turn: (active.turn + 1) % 4 })}>Rotate</button>
          <button
            onClick={() => {
              apply({ items: items.filter((i) => i.id !== selected) });
              pick('');
            }}
          >
            Remove
          </button>
        </nav>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy} onClick={save}>
        Save layout
      </button>
    </Panel>
  );
}
