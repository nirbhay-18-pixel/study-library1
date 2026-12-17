import { memo, useLayoutEffect, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import { FacadeSignboard } from '../components/FacadeSignboard';
import type { Peer } from './useNetwork';
import { CAMPUS_BENCHES, doors } from './world';

type Shape = 'block' | 'round' | 'leaf';
type Piece = [number, number, number, number, number, number, string, number?];

export function kit() {
  const parts: Record<Shape, Piece[]> = { block: [], round: [], leaf: [] };
  const add =
    (shape: Shape) =>
    (...args: Piece) => {
      parts[shape].push(args);
    };
  return { parts, b: add('block'), r: add('round'), l: add('leaf') };
}

function Batch({ shape, items }: { shape: Shape; items: Piece[] }) {
  const ref = useRef<T.InstancedMesh>(null!);
  useLayoutEffect(() => {
    const obj = new T.Object3D();
    items.forEach(([x, y, z, w, h, d, color, yaw], i) => {
      obj.position.set(x, y, z);
      obj.scale.set(w, h, d);
      obj.rotation.y = yaw || 0;
      obj.updateMatrix();
      ref.current.setMatrixAt(i, obj.matrix);
      ref.current.setColorAt(i, new T.Color(color));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [items]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} castShadow receiveShadow>
      {shape === 'block' ? (
        <boxGeometry />
      ) : shape === 'round' ? (
        <cylinderGeometry args={[0.5, 0.5, 1, 36]} />
      ) : (
        <icosahedronGeometry args={[0.5, 1]} />
      )}
      <meshStandardMaterial roughness={0.84} flatShading={shape === 'leaf'} />
    </instancedMesh>
  );
}

export function Batches({ parts }: { parts: ReturnType<typeof kit>['parts'] }) {
  return (
    <>
      {(Object.keys(parts) as Shape[]).map(
        (shape) => parts[shape].length > 0 && <Batch key={shape} items={parts[shape]} shape={shape} />,
      )}
    </>
  );
}

function Water() {
  const ref = useRef<T.Group>(null!);
  useFrame(({ clock }) => {
    ref.current.scale.y = 1 + Math.sin(clock.elapsedTime * 3) * 0.08;
  });
  return (
    <group ref={ref} position={[0, 0.55, 2]}>
      {Array.from({ length: 8 }, (_, i) => (
        <group key={i} rotation-y={(i * Math.PI) / 4}>
          <mesh>
            <tubeGeometry
              args={[
                new T.QuadraticBezierCurve3(
                  new T.Vector3(0, 1.22, 0),
                  new T.Vector3(0.9, 2.3, 0),
                  new T.Vector3(1.78, 0, 0),
                ),
                16,
                0.038,
                5,
                false,
              ]}
            />
            <meshBasicMaterial color="#c6faff" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function CampusBuildingDoors({
  doorMaskRef,
  peersRef,
}: {
  doorMaskRef?: MutableRefObject<number>;
  peersRef?: MutableRefObject<Map<string, Peer>>;
}) {
  const leftRefs = useRef<Array<T.Group | null>>([null, null]);
  const rightRefs = useRef<Array<T.Group | null>>([null, null]);
  const openAmounts = useRef<[number, number]>([0, 0]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const localMask = doorMaskRef?.current ?? 0;
    let combinedMask = localMask;

    if (peersRef) {
      const now = Date.now();
      for (const peer of peersRef.current.values()) {
        if (now - peer.seen < 65_000 && peer.doorOpen) {
          combinedMask |= peer.doorOpen;
        }
      }
    }

    for (let i = 0; i < 2; i++) {
      const wantOpen = (combinedMask & (1 << i)) !== 0 ? 1 : 0;
      const rate = wantOpen > openAmounts.current[i] ? 10 : 7;
      const alpha = 1 - Math.exp(-rate * dt);
      openAmounts.current[i] += (wantOpen - openAmounts.current[i]) * alpha;
      const angle = openAmounts.current[i] * (Math.PI * 0.43);
      const left = leftRefs.current[i];
      const right = rightRefs.current[i];
      if (left) left.rotation.y = angle;
      if (right) right.rotation.y = -angle;
    }
  });

  return (
    <>
      {doors.map(({ x }, idx) => (
        <group key={x} position={[x, 0.66, -7.52]}>
          {/* Warm foyer pendant lighting visible whenever the double doors swing open */}
          <pointLight
            position={[0, 2.25, -1.35]}
            intensity={idx === 0 ? 4.8 : 4.2}
            distance={7.5}
            decay={1.4}
            color={idx === 0 ? '#ffe5b4' : '#ffd2a6'}
          />

          {/* Left door wing hinged at outer left jamb (rests flush on y=0.66 top landing) */}
          <group
            ref={(el) => {
              leftRefs.current[idx] = el;
            }}
            position={[-1.46, 0, 0]}
          >
            <mesh position={[0.72, 1.24, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.42, 2.46, 0.08]} />
              <meshStandardMaterial color="#4a777c" roughness={0.62} />
            </mesh>
            <mesh position={[0.72, 1.48, 0.01]}>
              <boxGeometry args={[0.74, 1.04, 0.088]} />
              <meshStandardMaterial color="#bde6ea" roughness={0.22} metalness={0.1} />
            </mesh>
            <mesh position={[1.26, 1.12, 0.06]} castShadow>
              <boxGeometry args={[0.07, 0.56, 0.08]} />
              <meshStandardMaterial color="#f2b75c" metalness={0.55} roughness={0.3} />
            </mesh>
          </group>

          {/* Right door wing hinged at outer right jamb */}
          <group
            ref={(el) => {
              rightRefs.current[idx] = el;
            }}
            position={[1.46, 0, 0]}
          >
            <mesh position={[-0.72, 1.24, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.42, 2.46, 0.08]} />
              <meshStandardMaterial color="#4a777c" roughness={0.62} />
            </mesh>
            <mesh position={[-0.72, 1.48, 0.01]}>
              <boxGeometry args={[0.74, 1.04, 0.088]} />
              <meshStandardMaterial color="#bde6ea" roughness={0.22} metalness={0.1} />
            </mesh>
            <mesh position={[-1.26, 1.12, 0.06]} castShadow>
              <boxGeometry args={[0.07, 0.56, 0.08]} />
              <meshStandardMaterial color="#f2b75c" metalness={0.55} roughness={0.3} />
            </mesh>
          </group>
        </group>
      ))}
    </>
  );
}

function drawBench(b: ReturnType<typeof kit>['b'], x: number, z: number, turn: number, wood: string, iron: string) {
  const yaw = (turn * Math.PI) / 2;
  const place = (lx: number, ly: number, lz: number, w: number, h: number, d: number, color: string) => {
    b(
      x + lx * Math.cos(yaw) + lz * Math.sin(yaw),
      ly,
      z + lz * Math.cos(yaw) - lx * Math.sin(yaw),
      w,
      h,
      d,
      color,
      yaw,
    );
  };
  // Comfortable lower bench slats & soft seat cushion flush under seated character thighs
  for (const dx of [-0.92, 0.92]) place(dx, 0.21, 0, 0.13, 0.42, 0.6, iron);
  for (let j = 0; j < 4; j++) place(0, 0.43, -0.28 + j * 0.19, 2.5, 0.08, 0.16, wood);
  place(0, 0.48, 0.02, 2.38, 0.04, 0.56, '#246a64');
  for (let j = 0; j < 3; j++) place(0, 0.68 + j * 0.17, -0.35, 2.5, 0.13, 0.11, wood);
}

function drawTree(
  r: ReturnType<typeof kit>['r'],
  l: ReturnType<typeof kit>['l'],
  x: number,
  z: number,
  wood: string,
  crown: string,
  accent: string,
) {
  r(x, 1.6, z, 0.55, 3.2, 0.55, wood);
  l(x, 4.0, z, 4.0, 4.6, 4.0, crown);
  l(x + 0.98, 3.36, z, 2.8, 3.0, 3.0, '#608e42');
  l(x - 1.0, 4.51, z, 2.6, 3.0, 3.0, accent);
}

function drawLamp(r: ReturnType<typeof kit>['r'], x: number, z: number, iron: string, gold: string) {
  r(x, 1.8, z, 0.13, 3.6, 0.13, iron);
  r(x, 0.28, z, 0.42, 0.56, 0.42, iron);
  r(x, 3.6, z, 0.51, 0.65, 0.51, '#fff1a5');
  r(x, 3.96, z, 0.74, 0.15, 0.74, iron);
  r(x, 4.12, z, 0.2, 0.21, 0.2, gold);
}

export const Scenery = memo(function Scenery({
  doorMaskRef,
  peersRef,
}: {
  doorMaskRef?: MutableRefObject<number>;
  peersRef?: MutableRefObject<Map<string, Peer>>;
}) {
  const { parts, b, r, l } = kit();
  const ivory = '#ffebcc',
    wood = '#985539',
    iron = '#25444a',
    gold = '#f2b75c',
    sand = '#e5c699',
    paving = '#ead2ac';

  // Wide lush ground carpet & distant grassy landscape hills extending seamlessly to horizon
  b(0, -0.14, 0, 380, 0.24, 380, '#88b965');
  // Central road & outer university pathways / quad loop
  b(0, 0, 14, 96, 0.04, 4.2, '#697378');
  for (let i = -20; i <= 20; i++) b(i * 2.2, 0.026, 14, 1.0, 0.01, 0.07, ivory);
  for (const x of [-9, 0, 9])
    for (let i = -3; i <= 3; i++) b(x + i * 0.48, 0.035, 14, 0.29, 0.014, 3, ivory);
  // Central courtyard paving
  for (const x of [-9, 0, 9]) b(x, 0.01, 2, 3.9, 0.06, 20, sand);
  for (const z of [-6, 2, 10]) b(0, 0.02, z, 36, 0.05, 3.4, paving);
  for (const x of [-9, 0, 9]) for (let i = -8; i < 12; i++) b(x, 0.052, i, 3.86, 0.01, 0.02, '#ba9a75');

  // Extended walkable loop walkways: East/West avenues + North rear quad + South boulevard
  for (const x of [-33, -21, 21, 33]) b(x, 0.015, 2, 3.8, 0.05, 62, sand);
  for (const z of [-24, -6, 24, 34]) b(0, 0.015, z, 96, 0.045, 3.6, paving);
  b(0, 0.015, -2, 3.8, 0.05, 64, sand);

  // Study Library & Relax Room main buildings with raised stone steps, landing & see-through 3D interiors
  for (const [i, { x }] of doors.entries()) {
    const trim = i ? '#833f36' : '#15555c',
      wall = i ? '#c26c49' : '#e9bc84';
    // Side wing walls & deep rear wall leaving a 3.6m × 3.8m walkable illuminated interior foyer
    b(x - 4.35, 3, -12, 5.3, 6, 8, wall);
    b(x + 4.35, 3, -12, 5.3, 6, 8, wall);
    b(x, 3, -13.5, 3.6, 6, 5.0, wall);
    b(x, 4.75, -8.5, 3.6, 2.5, 1.3, wall);
    b(x, 6, -12, 14.6, 0.34, 8.6, trim);
    b(x, 6.25, -12, 13.8, 0.2, 8, ivory);
    b(x, 3.24, -7.92, 14, 0.22, 0.36, ivory);
    for (const a of [-5.6, -3.6, 3.6, 5.6])
      for (const y of [1.72, 4.6]) {
        b(x + a, y, -7.91, 1.72, 2.28, 0.19, ivory);
        b(x + a, y, -7.78, 1.5, 2.06, 0.12, i ? '#ffca79' : '#417d91');
        b(x + a, y, -7.68, 0.08, 2.1, 0.08, trim);
        b(x + a, y + 0.36, -7.68, 1.52, 0.08, 0.08, trim);
        b(x + a, y - 1.14, -7.8, 1.9, 0.15, 0.51, trim);
      }
    // Exterior entrance stone stairs rising up to the y = 0.66m threshold porch landing
    b(x, 0.1, -5.96, 3.55, 0.2, 0.45, ivory);
    b(x, 0.2, -6.4, 3.55, 0.4, 0.45, sand);
    b(x, 0.3, -6.84, 3.55, 0.6, 0.45, ivory);
    b(x, 0.33, -7.36, 3.85, 0.66, 0.68, '#d9be95');
    for (const s of [-1, 1]) {
      b(x + s * 1.9, 0.46, -6.38, 0.24, 0.92, 1.5, ivory);
      b(x + s * 1.9, 0.95, -6.38, 0.28, 0.08, 1.54, trim);
      b(x + s * 2.02, 1.65, -7.85, 1.06, 3.3, 0.56, trim);
      b(x + s * 2.34, 1.7, -6.98, 0.36, 3.4, 0.36, ivory);
    }
    b(x, 4.95, -7.85, 5.1, 3.5, 0.56, trim);
    b(x, 3.16, -7.54, 3.25, 0.18, 0.28, '#192c37');
    b(x, 3.3, -7.14, 5.48, 0.24, 2, ivory);
    b(x, 3.48, -7.14, 5.5, 0.15, 2, gold);
    for (let j = -2; j <= 2; j++)
      b(x + j * 0.66, 5.67, -7.5, 0.4, 1.25 - Math.abs(j) * 0.24, 0.13, gold);

    // See-through 3D illuminated interior hall visible whenever doors swing open
    b(x, 0.33, -9.35, 3.5, 0.66, 3.6, '#d2b48c'); // oak floorboards (y = 0.66 top)
    b(x, 3.46, -9.35, 3.5, 0.16, 3.6, '#f4e6cf'); // ceiling
    b(x, 2.05, -10.96, 3.5, 2.8, 0.16, i ? '#f2dfcc' : '#f7ecd8'); // back hall wall
    for (const side of [-1, 1]) {
      b(x + side * 1.68, 2.05, -9.35, 0.14, 2.8, 3.4, '#efe0c4'); // side plaster walls
      b(x + side * 1.6, 1.06, -9.35, 0.06, 0.8, 3.3, '#7c5134'); // wainscot
    }
    r(x, 3.18, -8.85, 0.34, 0.24, 0.34, '#fff2ba'); // warm glowing foyer pendant globe

    if (i === 0) {
      // Study Library interior preview: stocked oak bookshelves, reading gate arch & mini study desks
      for (const side of [-1, 1]) {
        b(x + side * 1.4, 1.65, -8.8, 0.36, 1.98, 1.25, '#7c5134');
        for (let row = 0; row < 3; row++) {
          b(x + side * 1.28, 1.08 + row * 0.52, -8.8, 0.22, 0.28, 1.05, ['#a34e3b', '#1f6396', '#2d6a4f'][row]);
        }
        // Mini study desks + open books visible right through the open doors
        b(x + side * 0.68, 1.26, -10.15, 0.92, 0.06, 0.56, '#c6925c');
        b(x + side * 0.68, 0.96, -10.15, 0.82, 0.6, 0.46, '#765033');
        b(x + side * 0.68, 1.31, -10.15, 0.32, 0.03, 0.22, '#fffdf7');
        b(x + side * 0.68, 1.06, -9.65, 0.44, 0.46, 0.44, '#5c3d24');
      }
      // Inner oak Reading Room Gate archway framing the open study hall
      for (const s of [-1, 1]) b(x + s * 1.18, 1.98, -9.4, 0.18, 2.6, 0.22, '#5c3d24');
      b(x, 3.2, -9.4, 2.55, 0.22, 0.24, '#5c3d24');
    } else {
      // Relax Room interior preview: cozy rug, armchair, lamp glow & wall art
      b(x, 0.675, -9.5, 2.2, 0.03, 2.4, '#a64d4a');
      b(x - 0.95, 1.05, -9.85, 0.95, 0.72, 0.9, '#216f6d');
      r(x + 1.1, 1.38, -9.85, 0.32, 1.44, 0.32, '#ffe9a8');
      b(x, 2.1, -10.84, 1.4, 0.9, 0.06, gold);
    }
  }

  // West Wing: Science & Lecture Hall (-33, -12)
  {
    const hx = -33,
      trim = '#25444a',
      wall = '#dfc9a4';
    b(hx, 3.3, -12, 14, 6.6, 8, wall);
    b(hx, 6.72, -12, 14.8, 0.4, 8.6, '#486a76');
    b(hx, 7.15, -12, 10, 0.55, 5.5, ivory);
    b(hx, 4.34, -7.75, 4.6, 1.15, 0.54, trim);
    b(hx, 3.25, -7.14, 5.5, 0.25, 2, ivory);
    for (const s of [-1, 1]) b(hx + s * 2.34, 1.63, -6.98, 0.38, 3.26, 0.38, ivory);
    b(hx, 1.5, -7.85, 3.1, 3, 0.25, trim);
    for (const a of [-5.2, -3.5, 3.5, 5.2]) {
      for (const y of [1.75, 4.7]) {
        b(hx + a, y, -7.9, 1.45, 2.1, 0.18, ivory);
        b(hx + a, y, -7.78, 1.22, 1.88, 0.12, '#629eb2');
      }
    }
  }

  // East Wing: Student Cafe & Arts Pavilion (+33, -12) with patio terrace
  {
    const cx = 33,
      trim = '#8c4435',
      wall = '#f3d9b1';
    b(cx, 2.8, -12, 14, 5.6, 8, wall);
    b(cx, 5.75, -12, 14.8, 0.36, 8.6, trim);
    b(cx, 4.34, -7.75, 4.6, 1.15, 0.54, trim);
    b(cx, 3.25, -7.14, 5.5, 0.25, 2, '#d87052');
    for (const s of [-1, 1]) b(cx + s * 2.34, 1.63, -6.98, 0.38, 3.26, 0.38, ivory);
    b(cx, 1.5, -7.85, 3.1, 3, 0.24, '#36585c');
    for (const a of [-5.2, -3.5, 3.5, 5.2]) {
      for (const y of [1.7, 4.2]) {
        b(cx + a, y, -7.9, 1.55, 1.9, 0.18, ivory);
        b(cx + a, y, -7.78, 1.32, 1.68, 0.12, '#ffe099');
      }
    }
    // Outdoor patio tables with parasols, open study notebooks & warm coffee cups
    for (const px of [30.5, 35.5]) {
      r(px, 0.38, -3.6, 0.14, 0.76, 0.14, iron);
      r(px, 0.78, -3.6, 1.25, 0.08, 1.25, wood);
      r(px, 1.55, -3.6, 0.07, 1.6, 0.07, iron);
      r(px, 2.45, -3.6, 2.15, 0.36, 2.15, px < 33 ? '#e06b54' : '#2a7d79');
      // Open textbook + mug on each outdoor patio table
      b(px - 0.16, 0.835, -3.72, 0.38, 0.025, 0.26, '#15555c');
      b(px - 0.25, 0.852, -3.72, 0.17, 0.018, 0.22, '#fffdf7');
      b(px - 0.07, 0.852, -3.72, 0.17, 0.018, 0.22, '#fffdf7');
      r(px + 0.24, 0.865, -3.52, 0.11, 0.09, 0.11, '#fffdf7');
    }
  }

  // North Quad Clock Tower (0, -34)
  b(0, 6.2, -34, 6.2, 12.4, 6.2, '#b96949');
  b(0, 0.9, -34, 6.8, 1.8, 6.8, ivory);
  b(0, 12.6, -34, 6.8, 0.5, 6.8, '#21484d');
  b(0, 13.7, -34, 4.4, 1.8, 4.4, '#21484d');
  b(0, 15.1, -34, 1.2, 1.2, 1.2, gold);
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const sinY = Math.sin(yaw),
      cosY = Math.cos(yaw);
    b(3.12 * sinY, 10.6, -34 + 3.12 * cosY, 2.1, 2.1, 0.14, ivory, yaw);
    b(3.22 * sinY, 10.6, -34 + 3.22 * cosY, 1.7, 1.7, 0.08, '#1e293b', yaw);
    b(3.28 * sinY, 10.9, -34 + 3.28 * cosY, 0.12, 0.7, 0.06, gold, yaw);
  }

  // South Welcoming Arch Gate Pillars (±4.8, 33)
  for (const s of [-1, 1]) {
    b(s * 4.8, 2.3, 33, 1.2, 4.6, 1.2, ivory);
    b(s * 4.8, 4.75, 33, 1.5, 0.34, 1.5, '#15555c');
    r(s * 4.8, 5.1, 33, 0.56, 0.56, 0.56, gold);
  }
  b(0, 4.65, 33, 11.2, 0.62, 0.8, '#15555c');

  // West Botanical Garden & East Reflection Pond at (±34, 16)
  for (const s of [-1, 1]) {
    const px = s * 34;
    b(px, 0.24, 16, 6.6, 0.48, 4.8, ivory);
    b(px, 0.32, 16, 5.9, 0.36, 4.1, '#44b4cb');
    r(px + s * 1.1, 0.52, 16.5, 0.7, 0.06, 0.7, '#4f9a5b');
    r(px - s * 1.2, 0.52, 15.2, 0.55, 0.06, 0.55, '#5ca864');
  }

  // Interactive Courtyard & Campus Park Benches + Lamps + Flowerbeds + Trees
  for (const bench of CAMPUS_BENCHES) {
    drawBench(b, bench.x, bench.z, bench.turn, wood, iron);
  }
  for (const s of [-1, 1]) {
    for (const z of [-4, 8]) drawLamp(r, s * 11.6, z, iron, gold);
    for (const z of [-24, 24]) drawLamp(r, s * 21, z, iron, gold);
    for (const z of [-6, 0, 6, 12, 18, -19]) {
      drawTree(r, l, s * 15, z, wood, z % 4 ? '#509254' : '#7fac48', '#a8bf4f');
    }
    for (const z of [-26, -12, 2, 26, 38]) {
      drawTree(r, l, s * 46, z, wood, '#4b8e57', z % 2 === 0 ? '#a8bf4f' : '#f29fb5');
    }
    for (const x of [-42, -26, 26, 42]) {
      drawTree(r, l, x, s * 39, wood, '#569354', '#9ec052');
    }
    // Central courtyard flowerbeds
    for (const z of [-2, 6]) {
      for (let j = 0; j < 15; j++) {
        const a = Math.sign(s) * (3.1 + j * 0.25);
        l(a, 0.29, z, 0.7, 0.59, 0.92, '#407f52');
        l(
          a,
          0.62,
          z + Math.sin(j) * 0.22,
          0.26,
          0.28,
          0.25,
          [gold, '#e86463', ivory, '#e78caa'][j % 4],
        );
      }
    }
  }

  // Ornamental Campus Perimeter Curb & Hedges at ±55, ±49 + Rich Surrounding Skyline Ring
  for (const sx of [-56, 56]) {
    b(sx, 0.35, 0, 0.9, 0.7, 100, '#c8b698');
  }
  for (const sz of [-50, 50]) {
    b(0, 0.35, sz, 112, 0.7, 0.9, '#c8b698');
  }

  // Distant surrounding university district buildings & treeline on all 4 horizons (360° scenic view!)
  for (let i = -9; i <= 9; i++) {
    const h = 7 + 4 * Math.abs(Math.sin(i * 1.7));
    b(i * 10, h / 2, -72, 7.5, h, 8, i % 2 ? '#8ba5a6' : '#a99382');
    b(i * 10, h / 2, 72, 7.5, h * 0.85, 8, i % 2 ? '#98aba9' : '#b7a08d');
    l(i * 7, 3.2, -60, 6.2, 6.4, 6.2, '#5a8f63');
    l(i * 7, 3.0, 60, 6.2, 6.0, 6.2, '#5a8f63');
  }
  for (let i = -6; i <= 6; i++) {
    const h = 6.5 + 3.5 * Math.abs(Math.cos(i * 1.9));
    b(-74, h / 2, i * 11, 8, h, 7.2, i % 2 ? '#9ab0af' : '#b69c84');
    b(74, h / 2, i * 11, 8, h * 0.9, 7.2, i % 2 ? '#8ca4a5' : '#b9a38c');
    l(-62, 3.2, i * 8.5, 6.2, 6.4, 6.2, '#5d9164');
    l(62, 3.2, i * 8.5, 6.2, 6.4, 6.2, '#5d9164');
  }

  // Central Plaza Fountain
  for (const [d, h, c] of [
    [10, 0.09, ivory],
    [9.5, 0.11, '#c9956d'],
    [9, 0.13, '#ecd3ae'],
    [5, 0.27, wood],
    [4.7, 0.58, ivory],
    [4.28, 0.6, '#40b4cb'],
    [0.63, 1.66, ivory],
  ] as const)
    r(0, h / 2, 2, d, h, d, c);
  r(0, 1.65, 2, 1.6, 0.18, 1.6, gold);
  r(0, 1.75, 2, 1.45, 0.08, 1.45, '#40b4cb');
  r(0, 0.7, 2, 1.16, 0.25, 1.16, ivory);
  l(0, 1.94, 2, 0.45, 0.45, 0.45, gold);

  // Courtyard Direction Post frames
  for (const sign of [-1, 1]) {
    const x = sign * 3.55;
    r(x, 1.1, 10, 0.1, 2.2, 0.1, iron);
  }

  return (
    <>
      <color attach="background" args={['#b8e1f2']} />
      <fog attach="fog" args={['#d9ecf4', 52, 165]} />
      <Batches parts={parts} />
      <Water />
      <CampusBuildingDoors doorMaskRef={doorMaskRef} peersRef={peersRef} />
      {[-1, 1].map((s) => (
        <FacadeSignboard
          key={s}
          text={s < 0 ? '← Library' : 'Relax →'}
          width={2.55}
          height={0.64}
          position={[s * 3.55, 2.02, 10]}
          background="#25444a"
          color="#fff4d6"
          doubleSided
          fontSize={72}
        />
      ))}
      {doors.map(({ x, label }) => (
        <FacadeSignboard
          key={x}
          text={label}
          position={[x, 4.34, -7.42]}
          width={4.4}
          height={0.96}
          background="#14353a"
          color="#ffffff"
          fontSize={74}
        />
      ))}
      <FacadeSignboard
        text="Science Hall"
        position={[-33, 4.34, -7.42]}
        width={4.2}
        height={0.9}
        background="#21424a"
        color="#fff6e0"
        fontSize={68}
      />
      <FacadeSignboard
        text="Campus Café"
        position={[33, 4.34, -7.42]}
        width={4.2}
        height={0.9}
        background="#6f362d"
        color="#fff6e0"
        fontSize={68}
      />
      <FacadeSignboard
        text="StudyHub Gate"
        position={[0, 4.65, 33.46]}
        width={4.6}
        height={0.72}
        background="#15555c"
        color="#ffefca"
        fontSize={62}
      />
      <group rotation-y={Math.PI} position={[0, 4.65, 32.54]}>
        <FacadeSignboard
          text="StudyHub Gate"
          position={[0, 0, 0]}
          width={4.6}
          height={0.72}
          background="#15555c"
          color="#ffefca"
          fontSize={62}
        />
      </group>
    </>
  );
});
