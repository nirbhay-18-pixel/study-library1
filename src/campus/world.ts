import type { Box2D } from '../utils/libraryLayout';
import type { Item } from './catalog';

export type Point = { x: number; z: number };
export type World = { width: number; length: number; obstacles: Box2D[] };
export type CampusBench = { id: string; x: number; z: number; turn: number };
export type PlayerCollider = {
  prevX: number;
  prevZ: number;
  x: number;
  z: number;
  radius?: number;
};

export const PLAYER_COLLISION_RADIUS = 0.28;
const COLLISION_SUBSTEP_MAX_METERS = 0.08;
const COLLISION_MAX_SUBSTEPS = 32;
const COLLISION_EPS = 1e-6;

export function isClearOfPlayers(
  p: Point,
  colliders: readonly PlayerCollider[] | undefined,
  selfRadius = PLAYER_COLLISION_RADIUS,
): boolean {
  if (!colliders || colliders.length === 0) return true;
  for (const c of colliders) {
    const minDist = selfRadius + (c.radius ?? PLAYER_COLLISION_RADIUS);
    if (Math.hypot(p.x - c.x, p.z - c.z) < minDist - COLLISION_EPS) return false;
  }
  return true;
}

/**
 * Returns the first dynamic collider blocking a relative swept substep from (px, pz)
 * moving by (sx, sz) while each collider moves from (c0x, c0z) by (rx, rz).
 *
 * Normal convention: outward unit normal (nx, nz) points FROM the remote collider
 * TOWARD the local player. Moving away from or tangentially to an existing overlap
 * (dot(d0, rel) >= 0) is always allowed so players can never be trapped.
 */
function findBlockingCollider(
  px: number,
  pz: number,
  sx: number,
  sz: number,
  colliders: readonly PlayerCollider[],
  t0: number,
  t1: number,
  selfRadius: number,
): { nx: number; nz: number; rx: number; rz: number } | null {
  let closestT = Number.POSITIVE_INFINITY;
  let hit: { nx: number; nz: number; rx: number; rz: number } | null = null;
  for (const c of colliders) {
    const c0x = c.prevX + (c.x - c.prevX) * t0;
    const c0z = c.prevZ + (c.z - c.prevZ) * t0;
    const c1x = c.prevX + (c.x - c.prevX) * t1;
    const c1z = c.prevZ + (c.z - c.prevZ) * t1;
    const rx = c1x - c0x;
    const rz = c1z - c0z;
    const relX = sx - rx;
    const relZ = sz - rz;
    const d0x = px - c0x;
    const d0z = pz - c0z;
    const approachDot = d0x * relX + d0z * relZ;
    // Allow staying still, moving tangentially, or walking out of an existing overlap.
    if (approachDot >= -1e-9) continue;

    const minDist = selfRadius + (c.radius ?? PLAYER_COLLISION_RADIUS);
    const minDistSq = minDist * minDist;
    const relLenSq = relX * relX + relZ * relZ;
    const tMin =
      relLenSq > 1e-12 ? Math.max(0, Math.min(1, -approachDot / relLenSq)) : 0;
    const closestX = d0x + relX * tMin;
    const closestZ = d0z + relZ * tMin;
    if (closestX * closestX + closestZ * closestZ < minDistSq - COLLISION_EPS && tMin < closestT) {
      const dist0 = Math.hypot(d0x, d0z);
      if (dist0 > 1e-9) {
        closestT = tMin;
        hit = { nx: d0x / dist0, nz: d0z / dist0, rx, rz };
      } else {
        const relLen = Math.hypot(relX, relZ);
        closestT = tMin;
        hit = {
          nx: relLen > 1e-9 ? -relX / relLen : 1,
          nz: relLen > 1e-9 ? -relZ / relLen : 0,
          rx,
          rz,
        };
      }
    }
  }
  return hit;
}

export const box = (x: number, z: number, w: number, d: number, maxY?: number): Box2D => ({
  minX: x - w / 2,
  maxX: x + w / 2,
  minZ: z - d / 2,
  maxZ: z + d / 2,
  ...(maxY !== undefined ? { maxY } : {}),
});

export function distance(p: Point, b: Box2D) {
  return Math.hypot(Math.max(0, b.minX - p.x, p.x - b.maxX), Math.max(0, b.minZ - p.z, p.z - b.maxZ));
}

export const doors = [
  { x: -9, z: -8, label: 'Study Library' },
  { x: 9, z: -8, label: 'Relax Room' },
];

export const CAMPUS_STAIR_FOOT_Z = -5.75;
export const CAMPUS_STAIR_TOP_Z = -7.05;
export const CAMPUS_STAIR_ELEVATION = 0.66;
export const CAMPUS_FOYER_TRIGGER_Z = -9.15;
export const CAMPUS_DOOR_EXIT_SPAWN_Z = -7.35;
export const CAMPUS_DOOR_EXIT_COURTYARD_Z = -4.6;
export const DOOR_PASS_CLOSE_MS = 3_000;
export const DOOR_AUTO_CLOSE_MS = 18_000;

export function getCampusElevation(x: number, z: number): number {
  for (const door of doors) {
    if (Math.abs(x - door.x) <= 1.75 && z <= CAMPUS_STAIR_FOOT_Z && z >= -11.4) {
      if (z > -6.18) return 0.2;
      if (z > -6.62) return 0.4;
      if (z > CAMPUS_STAIR_TOP_Z) return 0.6;
      return CAMPUS_STAIR_ELEVATION;
    }
  }
  return 0;
}

export function getInteriorDoorElevation(x: number, z: number, roomLength: number): number {
  const doorZ = roomLength / 2;
  if (Math.abs(x) <= 1.35 && z >= doorZ + 0.1) {
    if (z < doorZ + 0.75) return -0.18;
    if (z < doorZ + 1.2) return -0.38;
    return -0.58;
  }
  return 0;
}

export function walk(
  p: Point,
  dx: number,
  dz: number,
  w: World,
  openDoorMask = 0,
  dynamicColliders?: readonly PlayerCollider[],
) {
  const isPlaza = w === plaza;
  const closedDoorBlocking = (x: number, z: number) =>
    isPlaza &&
    doors.some((door, idx) => {
      if ((openDoorMask & (1 << idx)) !== 0) return false;
      return Math.abs(x - door.x) <= 1.8 && z <= -7.12 && z >= -8.05;
    });

  const clear = (x: number, z: number) => {
    const inOpenRoomExit =
      !isPlaza &&
      (openDoorMask & 1) !== 0 &&
      Math.abs(x) <= 1.0 &&
      z >= w.length / 2 - 0.35 &&
      z <= w.length / 2 + 1.45;
    const inBounds =
      inOpenRoomExit ||
      (Math.abs(x) <= w.width / 2 - 0.35 && Math.abs(z) <= w.length / 2 - 0.35);
    return (
      inBounds &&
      !closedDoorBlocking(x, z) &&
      w.obstacles.every((b) => distance({ x, z }, b) > 0.3)
    );
  };

  // Resolve static axes exactly as for a solo walker before testing peer motion.
  if (!clear(p.x + dx, p.z)) dx = 0;
  if (!clear(p.x + dx, p.z + dz)) dz = 0;
  if (dx === 0 && dz === 0) return;
  if (!dynamicColliders?.length ||
      !findBlockingCollider(p.x, p.z, dx, dz, dynamicColliders, 0, 1, PLAYER_COLLISION_RADIUS)) {
    p.x += dx;
    p.z += dz;
    return;
  }

  let maxRemoteDisp = 0;
  for (const c of dynamicColliders) {
    const d = Math.hypot(c.x - c.prevX, c.z - c.prevZ);
    if (d > maxRemoteDisp) maxRemoteDisp = d;
  }
  const totalDisp = Math.max(Math.hypot(dx, dz), maxRemoteDisp);
  const steps = Math.min(
    COLLISION_MAX_SUBSTEPS,
    Math.max(1, Math.ceil(totalDisp / COLLISION_SUBSTEP_MAX_METERS)),
  );
  const sx = dx / steps;
  const sz = dz / steps;

  const tryStep = (mx: number, mz: number, t0: number, t1: number): boolean => {
    if (mx === 0 && mz === 0) return false;
    if (!clear(p.x + mx, p.z + mz)) return false;
    if (
      findBlockingCollider(
        p.x,
        p.z,
        mx,
        mz,
        dynamicColliders,
        t0,
        t1,
        PLAYER_COLLISION_RADIUS,
      )
    ) {
      return false;
    }
    p.x += mx;
    p.z += mz;
    return true;
  };

  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const blocker = findBlockingCollider(
      p.x,
      p.z,
      sx,
      sz,
      dynamicColliders,
      t0,
      t1,
      PLAYER_COLLISION_RADIUS,
    );
    if (!blocker) {
      // No dynamic player blocks the full step: keep existing static axis-slide behavior.
      if (clear(p.x + sx, p.z + sz)) {
        p.x += sx;
        p.z += sz;
      } else {
        tryStep(sx, 0, t0, t1);
        tryStep(0, sz, t0, t1);
      }
      continue;
    }

    // Remove the inward normal component along the outward normal (from remote toward local).
    const inwardDot = sx * blocker.nx + sz * blocker.nz;
    if (inwardDot < 0) {
      const tanX = sx - inwardDot * blocker.nx;
      const tanZ = sz - inwardDot * blocker.nz;
      if (tryStep(tanX, tanZ, t0, t1)) continue;
    }
    // Axis-aligned slide fallbacks when tangent hits a wall or a second player.
    if (tryStep(sx, 0, t0, t1)) continue;
    tryStep(0, sz, t0, t1);
  }
}

export const CAMPUS_BENCHES: readonly CampusBench[] = [
  // Central courtyard benches facing South toward the plaza fountain
  { id: 'bench-0', x: -5.5, z: -4, turn: 0 },
  { id: 'bench-1', x: -5.5, z: 8, turn: 0 },
  { id: 'bench-2', x: 5.5, z: -4, turn: 0 },
  { id: 'bench-3', x: 5.5, z: 8, turn: 0 },
  // North Clock Tower Quad benches
  { id: 'bench-4', x: -6.2, z: -25.5, turn: 0 },
  { id: 'bench-5', x: 6.2, z: -25.5, turn: 0 },
  // East Garden & Pond Promenade benches
  { id: 'bench-6', x: 24.5, z: 4, turn: 3 },
  { id: 'bench-7', x: 25.5, z: 16, turn: 1 },
  // West Botanical Garden & Hall benches
  { id: 'bench-8', x: -24.5, z: 4, turn: 1 },
  { id: 'bench-9', x: -25.5, z: 16, turn: 3 },
  // South Boulevard Park benches
  { id: 'bench-10', x: -6.2, z: 26, turn: 2 },
  { id: 'bench-11', x: 6.2, z: 26, turn: 2 },
  // East Campus Cafe patio table benches facing South toward patio tables
  { id: 'bench-12', x: 30.5, z: -4.85, turn: 0 },
  { id: 'bench-13', x: 35.5, z: -4.85, turn: 0 },
];

export function benchBounds(bench: CampusBench): Box2D {
  const odd = ((bench.turn % 2) + 2) % 2 === 1;
  return box(bench.x, bench.z, odd ? 0.82 : 2.5, odd ? 2.5 : 0.82, 1.1);
}

export function benchToItem(bench: CampusBench): Item {
  const yaw = (bench.turn * Math.PI) / 2;
  return {
    id: bench.id,
    kind: 'chair',
    x: bench.x + 0.01 * Math.sin(yaw),
    z: bench.z + 0.01 * Math.cos(yaw),
    turn: bench.turn,
  };
}

export function findCampusBench(id: string | undefined): Item | undefined {
  if (!id || !id.startsWith('bench-')) return undefined;
  const match = CAMPUS_BENCHES.find((b) => b.id === id);
  return match ? benchToItem(match) : undefined;
}

// Spacious walkable university grounds surrounding the Central Plaza
export const plaza: World = {
  width: 112,
  length: 100,
  obstacles: [
    // Central plaza fountain
    box(0, 2, 4.4, 4.4, 2.05),
    // North Quad Clock Tower
    box(0, -34, 6.4, 6.4, 14.5),
    // West Science & Lecture Hall + Porch Pillars
    box(-33, -12, 14, 8, 7.4),
    box(-35.34, -6.98, 0.38, 0.38, 3.8),
    box(-30.66, -6.98, 0.38, 0.38, 3.8),
    // East Campus Cafe Pavilion + Terrace Pillars & Patio Tables
    box(33, -12, 14, 8, 6.6),
    box(30.66, -6.98, 0.38, 0.38, 3.8),
    box(35.34, -6.98, 0.38, 0.38, 3.8),
    box(30.5, -3.6, 1.35, 1.35, 1.15),
    box(35.5, -3.6, 1.35, 1.35, 1.15),
    // West Botanical Fountain & East Reflection Pond
    box(-34, 16, 6.6, 4.8, 0.9),
    box(34, 16, 6.6, 4.8, 0.9),
    // South Welcoming Arch Pillars
    box(-4.8, 33, 1.25, 1.25, 5.2),
    box(4.8, 33, 1.25, 1.25, 5.2),
  ],
};

for (const s of [-1, 1]) {
  plaza.obstacles.push(
    // Central directional signposts
    box(s * 3.55, 10, 0.24, 0.24, 2.35),
    // Study Library & Relax Room left/right building wings + rear vestibule wall (leaving open walkable foyer when door opens!)
    box(s * 9 - 4.35, -12, 5.3, 8, 6.8),
    box(s * 9 + 4.35, -12, 5.3, 8, 6.8),
    box(s * 9, -13.4, 3.6, 5.2, 6.8),
    // Porch pillars & staircase cheek handrails
    box(s * 9 - 2.34, -6.98, 0.36, 0.36, 4.1),
    box(s * 9 + 2.34, -6.98, 0.36, 0.36, 4.1),
    box(s * 9 - 1.92, -6.38, 0.28, 1.5, 1.15),
    box(s * 9 + 1.92, -6.38, 0.28, 1.5, 1.15),
  );
  // Central plaza flowerbeds
  for (const z of [-2, 6]) plaza.obstacles.push(box(s * 4.85, z, 3.8, 0.7, 0.75));
  // Central lamps
  for (const z of [-4, 8]) plaza.obstacles.push(box(s * 11.6, z, 0.45, 0.45, 4.1));
  // Outer promenade lamps
  for (const z of [-24, 24]) plaza.obstacles.push(box(s * 21, z, 0.45, 0.45, 4.1));
  // Courtyard trees & outer campus park trees
  for (const z of [-6, 0, 6, 12, 18, -19]) {
    plaza.obstacles.push(box(s * 15, z, 0.65, 0.65, 4.6));
  }
  for (const z of [-26, -12, 2, 26, 38]) {
    plaza.obstacles.push(box(s * 46, z, 0.75, 0.75, 4.8));
  }
  for (const x of [-42, -26, 26, 42]) {
    plaza.obstacles.push(box(x, s * 39, 0.75, 0.75, 4.8));
  }
}

for (const b of CAMPUS_BENCHES) {
  plaza.obstacles.push(benchBounds(b));
}
