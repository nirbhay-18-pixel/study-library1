import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { positionAt } from './activities';
import type { TV } from './rooms';
import { memo, useMemo, useRef, type MutableRefObject } from 'react';
import { FacadeSignboard } from '../components/FacadeSignboard';
import { Batches, kit } from './Scenery';
import { catalog, type Item, type Layout } from './catalog';
import { FoodMesh, evaluateEatingState, resolveFoodConfig } from './foods';
import {
  BED_METRICS,
  getDuvetCuffGeometry,
  getDuvetGeometry,
  getDuvetThrowGeometry,
  getPlushPillowGeometry,
  getThrowCushionGeometry,
} from './sleepPose';
import type { Peer } from './useNetwork';
import {
  SOFA_BASE_BOTTOM_Y,
  SOFA_BASE_DEPTH,
  SOFA_BASE_TOP_Y,
  SOFA_CUSHION_CENTER_Z,
  SOFA_CUSHION_DEPTH,
  SOFA_CUSHION_HEIGHT,
  SOFA_CUSHION_TOP_Y,
  SOFA_CUSHION_WIDTH,
  SOFA_LUMBAR_CENTER_Y,
  SOFA_LUMBAR_CENTER_Z,
  SOFA_LUMBAR_DEPTH,
  SOFA_LUMBAR_HEIGHT,
  SOFA_LUMBAR_WIDTH,
  SOFA_SEAT_X,
} from './seating';

function furnish(k: ReturnType<typeof kit>, { kind, x, z, turn }: Item, lightsOff = false) {
  const [w, d] = catalog[kind],
    yaw = (turn * Math.PI) / 2;
  const walnut = '#7c4a32',
    oak = '#a46846',
    cream = '#fff5df',
    linen = '#f3e5cc',
    sage = '#216f6d',
    night = '#1d3242',
    brass = '#e8b353',
    coral = '#df6a52';

  function piece(
    a: number,
    y: number,
    c: number,
    width: number,
    h: number,
    depth: number,
    color: string,
  ) {
    k.b(
      x + a * Math.cos(yaw) + c * Math.sin(yaw),
      y,
      z + c * Math.cos(yaw) - a * Math.sin(yaw),
      width,
      h,
      depth,
      color,
      yaw,
    );
  }

  if (kind === 'plant') {
    k.r(x, 0.24, z, 0.5, 0.48, 0.5, '#c4603e');
    k.r(x, 0.48, z, 0.54, 0.06, 0.54, '#b35334');
    k.r(x, 0.5, z, 0.44, 0.04, 0.44, '#4a3224');
    for (let i = 0; i < 7; i++)
      k.l(
        x + 0.18 * Math.sin(i * 0.9),
        0.92 + (i % 3) * 0.12,
        z + 0.18 * Math.cos(i * 0.9),
        0.34,
        0.82,
        0.36,
        i % 2 ? '#4d8e52' : '#356d4f',
      );
  } else if (kind === 'lamp') {
    k.r(x, 0.05, z, 0.54, 0.1, 0.54, night);
    k.r(x, 0.12, z, 0.14, 0.08, 0.14, brass);
    k.r(x, 0.94, z, 0.07, 1.82, 0.07, oak);
    k.r(x, 1.84, z, 0.58, 0.46, 0.58, lightsOff ? '#64748b' : '#ffe9a8');
    k.r(x, 1.62, z, 0.59, 0.03, 0.59, brass);
  } else if (kind === 'tv') {
    piece(0, 0.29, 0, w, 0.56, d, walnut);
    for (const s of [-1, 1]) {
      piece(s * 0.65, 0.3, 0.29, 0.95, 0.44, 0.04, oak);
      piece(s * 0.32, 0.32, 0.31, 0.05, 0.12, 0.03, brass);
    }
    piece(0, 0.61, 0.12, 1.15, 0.08, 0.14, night);
    piece(0, 1.38, 0, w - 0.06, 1.44, 0.12, '#111827');
    piece(0, 1.38, 0.07, w - 0.18, 1.32, 0.04, lightsOff ? '#0f172a' : '#2b5876');
  } else if (kind === 'console') {
    piece(0, 0.35, 0, w, 0.7, d, night);
    piece(0, 0.75, 0, 0.78, 0.11, 0.42, cream);
    piece(0, 0.81, 0, 0.78, 0.03, 0.08, brass);
    for (const s of [-1, 1]) piece(s * 0.33, 0.86, 0, 0.18, 0.16, 0.36, s < 0 ? '#f87171' : '#38bdf8');
  } else if (kind === 'shelf') {
    piece(0, 1.02, -0.22, w, 2.04, 0.08, walnut);
    for (const s of [-1, 1]) piece(s * (w / 2 - 0.05), 1.02, 0, 0.08, 2.04, 0.46, walnut);
    for (let j = 0; j < 5; j++) piece(0, 0.06 + j * 0.48, 0, w - 0.08, 0.06, 0.46, oak);
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 4; j++)
        piece(
          -0.72 + i * 0.18,
          0.25 + j * 0.48,
          0.02,
          0.14,
          0.3 + ((i + j) % 2) * 0.05,
          0.32,
          [night, sage, coral, brass, cream][(i + j) % 5],
        );
  } else if (kind === 'bed') {
    piece(0, 0.24, 0, w, 0.44, d, walnut);
    piece(0, 0.66, -d / 2 + 0.08, w, 1.12, 0.14, walnut);
    piece(0, 0.74, -d / 2 + 0.16, w - 0.22, 0.72, 0.05, oak);
    piece(0, 0.34, d / 2 - 0.07, w, 0.48, 0.12, walnut);
    piece(0, 0.56, 0, w - 0.08, 0.24, d - 0.24, cream);
    // Crisp flush bottom fitted sheet only; soft curved pillows & duvet render via BedBedding / SleepBlanket
    piece(0, 0.682, 0.02, w - 0.1, 0.008, d - 0.3, '#faf5ea');
  } else if (kind === 'sofa') {
    for (const sx of [-1.05, 1.05])
      for (const sz of [-0.2, 0.2]) piece(sx, 0.08, sz, 0.1, 0.16, 0.1, walnut);
    piece(
      0,
      (SOFA_BASE_BOTTOM_Y + SOFA_BASE_TOP_Y) / 2,
      0,
      w,
      SOFA_BASE_TOP_Y - SOFA_BASE_BOTTOM_Y,
      SOFA_BASE_DEPTH,
      sage,
    );
    for (const s of [-1, 1]) {
      piece(
        s * SOFA_SEAT_X,
        SOFA_CUSHION_TOP_Y - SOFA_CUSHION_HEIGHT / 2,
        SOFA_CUSHION_CENTER_Z,
        SOFA_CUSHION_WIDTH,
        SOFA_CUSHION_HEIGHT,
        SOFA_CUSHION_DEPTH,
        '#298784',
      );
    }
    piece(
      0,
      SOFA_LUMBAR_CENTER_Y,
      SOFA_LUMBAR_CENTER_Z,
      SOFA_LUMBAR_WIDTH,
      SOFA_LUMBAR_HEIGHT,
      SOFA_LUMBAR_DEPTH,
      sage,
    );
    piece(0, 0.84, -0.44, w, 0.74, 0.28, sage);
    for (const s of [-1, 1]) piece(s * 1.16, 0.64, 0, 0.24, 0.52, d, sage);
  } else {
    const seat = kind === 'chair',
      y = seat ? 0.5 : 0.87;
    for (const s of [-1, 1])
      for (const t of [-1, 1]) piece(s * (w / 2 - 0.12), y / 2, t * (d / 2 - 0.12), 0.1, y, 0.1, walnut);
    piece(0, y, 0, w, 0.1, d, seat ? walnut : oak);
    if (seat) {
      piece(0, 0.57, 0.02, w - 0.12, 0.06, d - 0.12, '#d8874a');
      piece(0, 0.86, -0.34, w - 0.06, 0.64, 0.1, walnut);
      piece(0, 0.9, -0.28, w - 0.18, 0.46, 0.06, '#e09862');
    }
    if (kind === 'table') {
      piece(0.16, 0.94, 0, 0.56, 0.04, 0.36, night);
      piece(-0.46, 0.98, -0.1, 0.24, 0.12, 0.2, cream);
    }
    if (kind === 'dining') {
      piece(0, 0.79, 0, w - 0.26, 0.08, d - 0.26, walnut);
      piece(0, 0.925, 0, 2.05, 0.014, 0.32, linen);
      for (const s of [-1, 1]) {
        k.r(
          x - s * 0.36 * Math.sin(yaw),
          0.935,
          z + s * 0.36 * Math.cos(yaw),
          0.42,
          0.025,
          0.42,
          cream,
        );
        k.r(
          x - s * 0.36 * Math.sin(yaw) + 0.32 * Math.cos(yaw),
          0.97,
          z + s * 0.36 * Math.cos(yaw) - 0.32 * Math.sin(yaw),
          0.11,
          0.1,
          0.11,
          '#e0f2fe',
        );
      }
    }
  }
}

function DuvetLayers({ occupied }: { occupied: boolean }) {
  const duvetGeo = useMemo(() => getDuvetGeometry(occupied), [occupied]);
  const cuffGeo = useMemo(() => getDuvetCuffGeometry(occupied), [occupied]);
  const throwGeo = useMemo(() => getDuvetThrowGeometry(occupied), [occupied]);
  return (
    <>
      <mesh geometry={duvetGeo} castShadow receiveShadow>
        <meshStandardMaterial color="#1d7d78" roughness={0.86} />
      </mesh>
      <mesh geometry={cuffGeo} castShadow receiveShadow>
        <meshStandardMaterial color="#f8fafc" roughness={0.84} />
      </mesh>
      <mesh geometry={throwGeo} castShadow receiveShadow>
        <meshStandardMaterial color="#df6a52" roughness={0.9} />
      </mesh>
    </>
  );
}

/**
 * Plush curved pillow + twin accent cushions + unoccupied rounded duvet rendered
 * cleanly per bed so occupied beds hand off seamlessly to SleepBlanket.
 */
function BedBedding({
  bed,
  localSleepItemId,
  peersRef,
}: {
  bed: Item;
  localSleepItemId?: string;
  peersRef?: MutableRefObject<Map<string, Peer>>;
}) {
  const flatDuvetRef = useRef<Group>(null);
  const pillowGeo = useMemo(() => getPlushPillowGeometry(), []);
  const cushionGeo = useMemo(() => getThrowCushionGeometry(), []);
  const yaw = (bed.turn * Math.PI) / 2;

  useFrame(() => {
    if (!flatDuvetRef.current) return;
    let occupied = localSleepItemId === bed.id;
    if (!occupied && peersRef) {
      const now = Date.now();
      for (const peer of peersRef.current.values()) {
        if (now - peer.seen < 65_000 && peer.activity === 'sleep' && peer.item === bed.id) {
          occupied = true;
          break;
        }
      }
    }
    flatDuvetRef.current.visible = !occupied;
  });

  return (
    <group position={[bed.x, 0, bed.z]} rotation-y={yaw}>
      <mesh
        geometry={pillowGeo}
        position={[0, BED_METRICS.mattressTopY, BED_METRICS.pillowCenterZ]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#fffdf8" roughness={0.9} />
      </mesh>
      {([-1, 1] as const).map((side) => (
        <mesh
          key={side}
          geometry={cushionGeo}
          position={[side * 0.49, BED_METRICS.mattressTopY + 0.015, -0.92]}
          rotation-x={0.28}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={side < 0 ? '#df6a52' : '#216f6d'} roughness={0.9} />
        </mesh>
      ))}
      <group ref={flatDuvetRef} position={[0, BED_METRICS.mattressTopY, 0]}>
        <DuvetLayers occupied={false} />
      </group>
    </group>
  );
}

/**
 * Contoured soft rounded duvet + rolled collar fold anchored strictly at the mattress
 * top (y = 0.68) with subtle looping breathing motion synced to the sleeping chest.
 */
export function SleepBlanket({ revealRef }: { revealRef?: MutableRefObject<number> }) {
  const quiltRef = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!quiltRef.current) return;
    const reveal = revealRef ? revealRef.current : 1;
    const breath = 0.5 - 0.5 * Math.cos(clock.elapsedTime * 1.35);
    quiltRef.current.scale.y = 0.72 + 0.28 * reveal + breath * 0.048 * reveal;
  });
  return (
    <group ref={quiltRef} position={[0, BED_METRICS.mattressTopY, 0]}>
      <DuvetLayers occupied />
    </group>
  );
}

/**
 * Renders the chosen dish/drink on a plate/coaster in front of the dining seat,
 * synchronized smoothly via timestamp-based consumption without extra React rerenders.
 */
export function ServedDish({
  item,
  food,
  foodAt,
}: {
  item: Item;
  food: string;
  foodAt?: number;
}) {
  const foodWrapperRef = useRef<Group>(null);
  const cfg = resolveFoodConfig(food);
  const yaw = (item.turn * Math.PI) / 2;
  const px = item.x + Math.sin(yaw) * 0.78;
  const pz = item.z + Math.cos(yaw) * 0.78;

  useFrame(({ clock }) => {
    if (!foodWrapperRef.current) return;
    const elapsedMs = foodAt ? Math.max(0, Date.now() - foodAt) : clock.elapsedTime * 1000;
    const state = evaluateEatingState(food, elapsedMs);
    const keepVessel =
      cfg.servingSetup === 'glass' || cfg.servingSetup === 'bowl' || cfg.id === 'Coconut';
    if (cfg.servingSetup === 'glass') {
      foodWrapperRef.current.visible = state.showFoodOnPlate || state.finished;
    } else if (keepVessel) {
      foodWrapperRef.current.visible = true;
    } else {
      foodWrapperRef.current.visible = state.showFoodOnPlate;
    }
    foodWrapperRef.current.scale.setScalar(1);
  });

  return (
    <group position={[px, 0.96, pz]}>
      {cfg.servingSetup === 'glass' ? (
        <mesh receiveShadow>
          <cylinderGeometry args={[0.13, 0.13, 0.018, 18]} />
          <meshStandardMaterial color="#92400e" roughness={0.7} />
        </mesh>
      ) : (
        <>
          <mesh receiveShadow>
            <cylinderGeometry args={[0.21, 0.17, 0.026, 22]} />
            <meshStandardMaterial color="#ffffff" roughness={0.32} />
          </mesh>
          <mesh position={[0, 0.015, 0]}>
            <cylinderGeometry args={[0.16, 0.16, 0.006, 22]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
          </mesh>
        </>
      )}
      <group ref={foodWrapperRef} position={[0, 0.018, 0]}>
        <FoodMesh
          food={food}
          scale={1.32}
          includeUtensil={cfg.eatingStyle === 'utensil'}
          foodAt={foodAt}
          animateLiquid
          partMode="plate"
        />
      </group>
    </group>
  );
}

export function Screen({ layout, tv, offset }: { layout: Layout; tv: TV; offset: number }) {
  const display = useRef<Group>(null);
  const item = layout.items.find((i) => i.kind === 'tv');
  useFrame(() => {
    if (!display.current) return;
    const phase = (positionAt(tv, Date.now() + offset) * Math.PI) / 30000;
    display.current.children.forEach((planet, n) => {
      if (n > 0)
        planet.position.set(
          0.31 * n * Math.cos(phase * (4 - n)),
          0.16 * n * Math.sin(phase * (4 - n)),
          0,
        );
    });
  });
  if (!item) return null;
  return (
    <group position={[item.x, 1.38, item.z]} rotation-y={(item.turn * Math.PI) / 2}>
      <group position-z={0.1} ref={display}>
        {['#ffbf66', '#6be6c8', '#ff8d82', '#b7a6ff'].map((color, n) => (
          <mesh key={color}>
            <circleGeometry args={[n === 0 ? 0.125 : 0.055, 16]} />
            <meshBasicMaterial color={color} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function InteriorDoors({
  length,
  doorOpenRef,
  peersRef,
}: {
  length: number;
  doorOpenRef?: MutableRefObject<boolean>;
  peersRef?: MutableRefObject<Map<string, Peer>>;
}) {
  const leftDoorRef = useRef<Group>(null);
  const rightDoorRef = useRef<Group>(null);
  const openAmountRef = useRef(0);
  const doorZ = length / 2;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    let open = Boolean(doorOpenRef?.current);
    if (!open && peersRef) {
      const now = Date.now();
      for (const peer of peersRef.current.values()) {
        if (now - peer.seen < 65_000 && ((peer.doorOpen ?? 0) & 1) !== 0) {
          open = true;
          break;
        }
      }
    }
    const targetOpen = open ? 1 : 0;
    const rate = targetOpen > openAmountRef.current ? 10 : 7;
    const alpha = 1 - Math.exp(-rate * dt);
    openAmountRef.current += (targetOpen - openAmountRef.current) * alpha;
    const angle = openAmountRef.current * (Math.PI * 0.44);
    if (leftDoorRef.current) leftDoorRef.current.rotation.y = -angle;
    if (rightDoorRef.current) rightDoorRef.current.rotation.y = angle;
  });

  const stairs = [
    { z: doorZ + 0.55, y: -0.18 },
    { z: doorZ + 1.0, y: -0.38 },
    { z: doorZ + 1.45, y: -0.58 },
  ];

  return (
    <group>
      {/* Doorway mat & brass threshold */}
      <mesh position={[0, 0.015, doorZ - 0.36]} receiveShadow>
        <boxGeometry args={[1.75, 0.02, 0.58]} />
        <meshStandardMaterial color="#2f6b64" roughness={0.94} />
      </mesh>
      <mesh position={[0, 0.02, doorZ]}>
        <boxGeometry args={[2.32, 0.02, 0.24]} />
        <meshStandardMaterial color="#d4a84e" metalness={0.5} roughness={0.35} />
      </mesh>

      {/* Oak doorway frame */}
      <mesh position={[-1.2, 1.38, doorZ]} castShadow>
        <boxGeometry args={[0.14, 2.76, 0.26]} />
        <meshStandardMaterial color="#5c3a24" roughness={0.75} />
      </mesh>
      <mesh position={[1.2, 1.38, doorZ]} castShadow>
        <boxGeometry args={[0.14, 2.76, 0.26]} />
        <meshStandardMaterial color="#5c3a24" roughness={0.75} />
      </mesh>
      <mesh position={[0, 2.74, doorZ]} castShadow>
        <boxGeometry args={[2.56, 0.14, 0.28]} />
        <meshStandardMaterial color="#5c3a24" roughness={0.75} />
      </mesh>

      {/* Left outward-swinging glass & walnut double door leaf */}
      <group ref={leftDoorRef} position={[-1.14, 0, doorZ]}>
        <mesh position={[0.56, 1.33, 0]} castShadow>
          <boxGeometry args={[1.12, 2.64, 0.075]} />
          <meshStandardMaterial color="#7c4a32" roughness={0.68} />
        </mesh>
        <mesh position={[0.56, 1.66, 0]}>
          <boxGeometry args={[0.66, 1.1, 0.085]} />
          <meshStandardMaterial color="#bae6fd" transparent opacity={0.45} roughness={0.18} />
        </mesh>
        <mesh position={[0.98, 1.18, -0.06]}>
          <boxGeometry args={[0.04, 0.22, 0.06]} />
          <meshStandardMaterial color="#e8b353" metalness={0.65} roughness={0.28} />
        </mesh>
      </group>

      {/* Right outward-swinging glass & walnut double door leaf */}
      <group ref={rightDoorRef} position={[1.14, 0, doorZ]}>
        <mesh position={[-0.56, 1.33, 0]} castShadow>
          <boxGeometry args={[1.12, 2.64, 0.075]} />
          <meshStandardMaterial color="#7c4a32" roughness={0.68} />
        </mesh>
        <mesh position={[-0.56, 1.66, 0]}>
          <boxGeometry args={[0.66, 1.1, 0.085]} />
          <meshStandardMaterial color="#bae6fd" transparent opacity={0.45} roughness={0.18} />
        </mesh>
        <mesh position={[-0.98, 1.18, -0.06]}>
          <boxGeometry args={[0.04, 0.22, 0.06]} />
          <meshStandardMaterial color="#e8b353" metalness={0.65} roughness={0.28} />
        </mesh>
      </group>

      {/* Wall plaque facing inside the room */}
      <FacadeSignboard
        position={[0, 3.04, doorZ - 0.14]}
        rotationY={Math.PI}
        text="EXIT TO CENTRAL PLAZA"
        width={2.38}
        height={0.34}
        background="#ECFDF5"
        border="#059669"
        color="#065F46"
        fontSize={52}
      />

      {/* Exterior landing, 3 descending stone steps & handrails */}
      <mesh position={[0, -0.02, doorZ + 0.18]} receiveShadow>
        <boxGeometry args={[2.9, 0.08, 0.42]} />
        <meshStandardMaterial color="#d9cfbe" roughness={0.86} />
      </mesh>
      {stairs.map((st, idx) => (
        <mesh key={idx} position={[0, st.y - 0.1, st.z]} receiveShadow castShadow>
          <boxGeometry args={[2.8, 0.2, 0.48]} />
          <meshStandardMaterial color={idx % 2 === 0 ? '#dfd6c7' : '#d2c8b6'} roughness={0.86} />
        </mesh>
      ))}
      {[-1.34, 1.34].map((hx) => (
        <group key={hx}>
          <mesh position={[hx, 0.14, doorZ + 0.88]} rotation={[-0.38, 0, 0]} castShadow>
            <boxGeometry args={[0.09, 0.08, 1.5]} />
            <meshStandardMaterial color="#5c3a24" roughness={0.75} />
          </mesh>
          <mesh position={[hx, -0.32, doorZ + 1.58]} castShadow>
            <boxGeometry args={[0.11, 0.68, 0.11]} />
            <meshStandardMaterial color="#5c3a24" roughness={0.75} />
          </mesh>
        </group>
      ))}

      {/* Sunlit exterior Central Plaza vista outside the doorway */}
      <group position={[0, -0.6, doorZ + 5.2]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
          <planeGeometry args={[26, 10]} />
          <meshStandardMaterial color="#8ec654" roughness={0.94} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow>
          <planeGeometry args={[4.4, 9]} />
          <meshStandardMaterial color="#dfd4c3" roughness={0.88} />
        </mesh>
        {[-3.1, 3.1].map((lx) => (
          <group key={lx} position={[lx, 0, -1.6]}>
            <mesh position={[0, 0.28, 0]} castShadow>
              <boxGeometry args={[1.4, 0.56, 0.9]} />
              <meshStandardMaterial color="#4e8a3e" roughness={0.92} />
            </mesh>
            <mesh position={[0, 1.3, 1.4]} castShadow>
              <cylinderGeometry args={[0.07, 0.1, 2.6, 8]} />
              <meshStandardMaterial color="#254251" roughness={0.7} />
            </mesh>
            <mesh position={[0, 2.68, 1.4]}>
              <sphereGeometry args={[0.2, 10, 8]} />
              <meshBasicMaterial color="#fff6d2" />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 3.6, 4.8]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[26, 9]} />
          <meshBasicMaterial color="#cde7fb" />
        </mesh>
      </group>
    </group>
  );
}

export const Interior = memo(function Interior({
  layout,
  lightsOff = false,
  localSleepItemId,
  doorOpenRef,
  peersRef,
}: {
  layout: Layout;
  lightsOff?: boolean;
  localSleepItemId?: string;
  doorOpenRef?: MutableRefObject<boolean>;
  peersRef?: MutableRefObject<Map<string, Peer>>;
}) {
  const { width: w, length: d, items } = layout;
  const k = useMemo(() => {
    const b = kit();
    const walnut = '#7c4a32',
      ivory = '#fff4de',
      brass = '#e8b353',
      curtain = '#e88b6d';

    // Textured plank flooring + skirting perimeter border
    for (let i = 0; i < d * 2; i++)
      b.b(
        0,
        -0.08,
        i * 0.5 - d / 2 + 0.25,
        w,
        0.16,
        0.494,
        ['#d79c6c', '#dfa979', '#d29361'][i % 3],
      );

    // Architectural walls, wainscoting, dado rails, and crown molding
    b.b(0, 1.85, -d / 2 - 0.09, w + 0.36, 3.7, 0.18, '#3f6e72');
    b.b(0, 3.69, -d / 2, w + 0.36, 0.16, 0.28, '#ffd285');
    b.b(0, 0.42, -d / 2 + 0.02, w, 0.84, 0.04, '#9a5f42');
    b.b(0, 0.86, -d / 2 + 0.04, w, 0.07, 0.07, ivory);

    const sideDoorWall = Math.max(0.5, w / 2 - 1.2);
    for (const s of [-1, 1]) {
      b.b(s * (w / 2 + 0.09), 1.6, 0, 0.18, 3.2, d, '#e5bb92');
      b.b(s * (w / 2 + 0.01), 0.38, 0, 0.05, 0.76, d, walnut);
      b.b(s * (w / 2 + 0.06), 3.2, 0, 0.24, 0.14, d + 0.2, walnut);
      // Full South front wall wings framing the 2.4m central double-doorway
      b.b(s * (1.2 + sideDoorWall / 2), 1.6, d / 2, sideDoorWall, 3.2, 0.18, '#e5bb92');
      b.b(s * (1.2 + sideDoorWall / 2), 0.38, d / 2 - 0.1, sideDoorWall, 0.76, 0.05, walnut);
      b.b(s * (1.2 + sideDoorWall / 2), 3.2, d / 2, sideDoorWall, 0.14, 0.22, walnut);

      // Sunlit / midnight windows + linen side drapes + oak window sill
      const wx = s * w * 0.26;
      b.b(wx, 2.25, -d / 2, 2.24, 1.8, 0.1, ivory);
      b.b(wx, 2.25, -d / 2 + 0.06, 2, 1.58, 0.08, lightsOff ? '#10203a' : '#80c4d4');
      b.b(wx, 2.25, -d / 2 + 0.11, 0.09, 1.58, 0.08, ivory);
      b.b(wx, 2.25, -d / 2 + 0.11, 2, 0.08, 0.08, ivory);
      b.b(wx, 1.32, -d / 2 + 0.09, 2.4, 0.1, 0.22, walnut);
      for (const cs of [-1, 1]) {
        b.b(wx + cs * 1.15, 2.24, -d / 2 + 0.12, 0.36, 1.98, 0.14, curtain);
      }
    }

    // Transom wall above the South double doorway
    b.b(0, 3.04, d / 2, 2.52, 0.52, 0.18, '#e5bb92');
    b.b(0, 3.2, d / 2, 2.6, 0.14, 0.22, walnut);

    // Center wall clock above TV media space & framed artwork above bedroom zone
    b.b(0, 3.05, -d / 2 + 0.04, 0.68, 0.68, 0.07, ivory);
    b.b(0, 3.05, -d / 2 + 0.07, 0.56, 0.56, 0.05, '#1e293b');
    b.b(-0.02, 3.12, -d / 2 + 0.1, 0.04, 0.2, 0.04, brass);
    b.b(0.08, 3.05, -d / 2 + 0.1, 0.18, 0.04, 0.04, ivory);

    if (w >= 12) {
      const artX = -w * 0.48;
      b.b(artX, 2.1, -1.6, 0.08, 1.12, 1.48, walnut);
      b.b(artX + 0.03, 2.1, -1.6, 0.04, 0.94, 1.3, '#fef3c7');
      b.b(artX + 0.05, 1.92, -1.6, 0.04, 0.38, 1.16, '#2e7d67');
      b.b(artX + 0.05, 2.28, -1.88, 0.04, 0.26, 0.26, '#f59e0b');
    }

    // Layered woven living-room rug
    b.b(0, 0.015, 0, w * 0.45, 0.03, d * 0.54, '#a64d4a');
    b.b(0, 0.034, 0, w * 0.45 - 0.28, 0.01, d * 0.54 - 0.28, '#e8b377');
    b.b(0, 0.042, 0, w * 0.45 - 0.42, 0.01, d * 0.54 - 0.42, '#c55b4e');

    for (const item of items) furnish(b, item, lightsOff);
    return b;
  }, [w, d, items, lightsOff]);

  const bedItems = useMemo(() => items.filter((i) => i.kind === 'bed'), [items]);
  const bedItem = bedItems[0];

  return (
    <>
      <color attach="background" args={[lightsOff ? '#070e1c' : '#254747']} />
      <pointLight
        position={[0, 3.1, 0]}
        intensity={lightsOff ? 0 : Math.min(46, (w * d) / 8)}
        distance={Math.max(w, d) + 4}
        decay={1.2}
        color="#ffd28e"
      />
      {lightsOff && bedItem && (
        <pointLight
          position={[bedItem.x + 1.2, 1.6, bedItem.z]}
          intensity={3.6}
          distance={6.5}
          decay={1.5}
          color="#ffb36b"
        />
      )}
      <Batches parts={k.parts} />
      {bedItems.map((bed) => (
        <BedBedding
          key={bed.id}
          bed={bed}
          localSleepItemId={localSleepItemId}
          peersRef={peersRef}
        />
      ))}
      <InteriorDoors length={d} doorOpenRef={doorOpenRef} peersRef={peersRef} />
    </>
  );
});
