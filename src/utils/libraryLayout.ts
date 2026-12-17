import {
  resolveObstructedCameraPosition,
  type CameraBounds3D,
  type CameraBox3D,
} from './thirdPersonCamera';

export const INITIAL_LIBRARY_DESKS = 8;
export const MAX_LIBRARY_DESKS = 160;
export const LIBRARY_COLUMNS = 4;
export const DESK_X_POSITIONS = [-3.18, -1.08, 1.08, 3.18] as const;
export const DESK_ROW_START_Z = -2.2;
export const DESK_ROW_SPACING = 3.2;
export const CHAIR_Z_OFFSET = -0.64;

export const ENTRANCE_DOOR_HALF_WIDTH = 1.05;
export const ENTRANCE_PORCH_MIN_Z = -6.7;
export const ENTRANCE_STAIRS_MIN_Z = -8.1;
export const ENTRANCE_PORCH_HALF_WIDTH = 1.75;
export const ENTRANCE_PASSAGE_HALF_WIDTH = 0.82;
export const ENTRANCE_DOOR_TRIGGER_RADIUS = 2.7;
export const LIBRARY_CAMPUS_ENTRY_POS: readonly [number, number, number] = [0, 0, -3.9];
export const LIBRARY_GATE_EXIT_Z_OFFSET = 0.55;
export const LIBRARY_GATE_EXIT_HALF_WIDTH = 1.55;

/**
 * Returns true when a walking student inside the Study Library has stepped
 * outside the oak entrance gate into the Campus doorway transition zone.
 */
export function shouldExitLibraryViaGate(
  x: number,
  z: number,
  roomBounds: Pick<RoomBounds, 'minZ'>
): boolean {
  return (
    Number.isFinite(x) &&
    Number.isFinite(z) &&
    z <= roomBounds.minZ - LIBRARY_GATE_EXIT_Z_OFFSET &&
    Math.abs(x) < LIBRARY_GATE_EXIT_HALF_WIDTH
  );
}

export function getLibraryEntranceElevation(x: number, z: number): number {
  if (z >= ENTRANCE_PORCH_MIN_Z || Math.abs(x) > ENTRANCE_PORCH_HALF_WIDTH) return 0;
  if (z >= -7.15) return -0.22;
  if (z >= -7.6) return -0.44;
  return -0.66;
}

export interface RoomBounds {
  halfWidth: number;
  minZ: number;
  maxZ: number;
  centerZ: number;
  depth: number;
  walkMinZ: number;
  walkMaxZ: number;
}

export interface Box2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY?: number;
}

/**
 * Computes room seat count cleanly in 4-seat rows, starting at 8 seats,
 * keeping at least 1 free seat ahead of demand, and capping at 160 seats.
 */
export function computeRoomSeatCount(occupiedCount: number, highestOccupiedIndex: number): number {
  const minNeeded = Math.max(
    INITIAL_LIBRARY_DESKS,
    occupiedCount + 1,
    highestOccupiedIndex + 1
  );
  const roundedRows = Math.ceil(minNeeded / LIBRARY_COLUMNS) * LIBRARY_COLUMNS;
  return Math.min(MAX_LIBRARY_DESKS, Math.max(INITIAL_LIBRARY_DESKS, roundedRows));
}

export function createDeskPositions(seatCount: number): Array<[number, number, number]> {
  const safeCount = Math.max(0, Math.min(MAX_LIBRARY_DESKS, Math.floor(seatCount)));
  return Array.from({ length: safeCount }, (_, index) => {
    const column = index % LIBRARY_COLUMNS;
    const row = Math.floor(index / LIBRARY_COLUMNS);
    return [DESK_X_POSITIONS[column], 0, DESK_ROW_START_Z + row * DESK_ROW_SPACING];
  });
}

export function getRoomBounds(seatCount: number): RoomBounds {
  const rows = Math.max(2, Math.ceil(Math.max(INITIAL_LIBRARY_DESKS, seatCount) / LIBRARY_COLUMNS));
  const lastDeskZ = DESK_ROW_START_Z + (rows - 1) * DESK_ROW_SPACING;
  const minZ = -5.0;
  const maxZ = Math.max(4.8, lastDeskZ + 3.2);
  return {
    halfWidth: 5.65,
    minZ,
    maxZ,
    centerZ: (minZ + maxZ) / 2,
    depth: maxZ - minZ,
    walkMinZ: minZ + 0.9,
    walkMaxZ: maxZ - 0.75,
  };
}

/**
 * Side bookshelves positioned cleanly outside desk footprints and walking aisles.
 */
export function getSideBookshelfZPositions(roomBounds: RoomBounds): number[] {
  const positions: number[] = [];
  for (let z = 0.2; z <= roomBounds.maxZ - 2.6; z += 6.4) {
    positions.push(Number(z.toFixed(2)));
  }
  return positions;
}

export function getFurnitureCollisionBoxes(roomBounds: RoomBounds): Box2D[] {
  const boxes: Box2D[] = [
    // Back-wall bookcases sit flush at minZ = -5.0 well away from the central doorway (|x| <= 1.05)
    { minX: -5.35, maxX: -3.05, minZ: -4.95, maxZ: -4.35, maxY: 2.55 },
    { minX: 3.05, maxX: 5.35, minZ: -4.95, maxZ: -4.35, maxY: 2.55 },
    // Rolling book trolley & plants in corners away from doorway and aisles
    { minX: 3.7, maxX: 4.7, minZ: roomBounds.maxZ - 1.35, maxZ: roomBounds.maxZ - 0.65, maxY: 1.0 },
    { minX: -5.0, maxX: -4.3, minZ: roomBounds.maxZ - 1.45, maxZ: roomBounds.maxZ - 0.75, maxY: 1.1 },
    { minX: -4.95, maxX: -4.35, minZ: -3.85, maxZ: -3.25, maxY: 1.1 },
    { minX: 4.35, maxX: 4.95, minZ: -3.85, maxZ: -3.25, maxY: 1.1 },
  ];

  for (const z of getSideBookshelfZPositions(roomBounds)) {
    boxes.push({ minX: -5.55, maxX: -4.85, minZ: z - 1.25, maxZ: z + 1.25, maxY: 2.55 });
    boxes.push({ minX: 4.85, maxX: 5.55, minZ: z - 1.25, maxZ: z + 1.25, maxY: 2.55 });
  }

  return boxes;
}

export function getDeskCollisionBoxes(deskPositions: Array<[number, number, number]>): Box2D[] {
  return deskPositions.map(([dx, , dz]) => ({
    minX: dx - 0.62,
    maxX: dx + 0.62,
    minZ: dz - 0.94,
    maxZ: dz + 0.38,
    maxY: 1.05,
  }));
}

/**
 * Checks whether (x, z) is within the approach radius of the double entrance doors.
 */
export function isPointNearEntranceDoor(
  x: number,
  z: number,
  roomBounds: RoomBounds,
  triggerRadius = ENTRANCE_DOOR_TRIGGER_RADIUS
): boolean {
  return Number.isFinite(x) && Number.isFinite(z) && Math.hypot(x, z - roomBounds.minZ) < triggerRadius;
}

/**
 * Determines whether the entrance double doors should swing open because the local
 * standing player or any nearby remote standing character is approaching or walking through.
 */
export function shouldOpenEntranceDoor(
  localPlayer: { x: number; z: number; isSeated: boolean },
  remotePlayers: ReadonlyArray<{ x: number; z: number }>,
  roomBounds: RoomBounds,
  triggerRadius = ENTRANCE_DOOR_TRIGGER_RADIUS
): boolean {
  if (!localPlayer.isSeated && isPointNearEntranceDoor(localPlayer.x, localPlayer.z, roomBounds, triggerRadius)) {
    return true;
  }
  for (let i = 0; i < remotePlayers.length; i++) {
    if (isPointNearEntranceDoor(remotePlayers[i].x, remotePlayers[i].z, roomBounds, triggerRadius)) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether (x, z) is inside the open doorway threshold or exterior entrance porch.
 */
export function isInEntranceZone(x: number, z: number, roomBounds: RoomBounds): boolean {
  if (z < roomBounds.minZ && z >= ENTRANCE_STAIRS_MIN_Z + 0.25) {
    return Math.abs(x) <= ENTRANCE_PORCH_HALF_WIDTH - 0.35;
  }
  if (z <= roomBounds.walkMinZ && z >= roomBounds.minZ) {
    return Math.abs(x) <= ENTRANCE_PASSAGE_HALF_WIDTH;
  }
  return false;
}

export function isBlockedPlayerPosition(
  x: number,
  z: number,
  deskPositions: Array<[number, number, number]>,
  roomBounds: RoomBounds,
  doorOpen = true
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return true;

  // Entrance porch, stairs & doorway passage allow walking smoothly through when door is open.
  if (z < roomBounds.walkMinZ) {
    if (!doorOpen && z <= roomBounds.minZ + 0.12) {
      return true;
    }
    if (z >= roomBounds.minZ - 0.25 && z <= roomBounds.walkMinZ) {
      return Math.abs(x) > ENTRANCE_PASSAGE_HALF_WIDTH;
    }
    if (z >= ENTRANCE_STAIRS_MIN_Z + 0.25 && z < roomBounds.minZ - 0.25) {
      return Math.abs(x) > ENTRANCE_PORCH_HALF_WIDTH - 0.35;
    }
    return true;
  }

  if (
    x < -roomBounds.halfWidth + 0.85 ||
    x > roomBounds.halfWidth - 0.85 ||
    z > roomBounds.walkMaxZ
  ) {
    return true;
  }

  for (const box of getDeskCollisionBoxes(deskPositions)) {
    if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) {
      return true;
    }
  }

  for (const box of getFurnitureCollisionBoxes(roomBounds)) {
    if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) {
      return true;
    }
  }

  return false;
}

/**
 * Finds the nearest unoccupied desk whose 3D footprint (front, back, or either side)
 * is within `maxApproachDistance` of the player's current position.
 */
export function findNearestReachableDesk(
  playerX: number,
  playerZ: number,
  deskPositions: Array<[number, number, number]>,
  occupiedDeskIndices: ReadonlySet<number>,
  roomBounds: RoomBounds,
  maxApproachDistance = 0.82
): number | null {
  let bestDesk: number | null = null;
  let bestDist = maxApproachDistance;

  const furniture = getFurnitureCollisionBoxes(roomBounds);

  for (let i = 0; i < deskPositions.length; i++) {
    if (occupiedDeskIndices.has(i)) continue;
    const [dx, , dz] = deskPositions[i];
    const minX = dx - 0.62;
    const maxX = dx + 0.62;
    const minZ = dz - 0.94;
    const maxZ = dz + 0.38;

    const clampedX = Math.max(minX, Math.min(maxX, playerX));
    const clampedZ = Math.max(minZ, Math.min(maxZ, playerZ));
    const dist = Math.hypot(playerX - clampedX, playerZ - clampedZ);

    if (dist > bestDist) continue;

    // Prevent sitting through walls or tall bookshelves
    if (playerZ < roomBounds.minZ) continue;
    const midX = (playerX + dx) / 2;
    const midZ = (playerZ + dz) / 2;
    const blockedByShelf = furniture.some(
      (b) =>
        (b.maxY ?? 2.5) > 1.3 &&
        midX >= b.minX &&
        midX <= b.maxX &&
        midZ >= b.minZ &&
        midZ <= b.maxZ
    );
    if (blockedByShelf) continue;

    bestDist = dist;
    bestDesk = i;
  }

  return bestDesk;
}

/**
 * Finds a safe standing spot around a desk when leaving it, preferring the side/front aisle.
 */
export function findSafeStandPosition(
  deskPos: [number, number, number],
  deskPositions: Array<[number, number, number]>,
  roomBounds: RoomBounds
): [number, number, number] {
  const [dx, , dz] = deskPos;
  const candidates: Array<[number, number]> = [
    [dx, dz + 0.92],
    [dx - 0.95, dz - 0.35],
    [dx + 0.95, dz - 0.35],
    [dx, dz - 1.25],
    [0, dz + 0.92],
  ];
  for (const [cx, cz] of candidates) {
    if (!isBlockedPlayerPosition(cx, cz, deskPositions, roomBounds)) {
      return [cx, 0, cz];
    }
  }
  return [0, 0, Math.min(roomBounds.walkMaxZ, dz + 0.92)];
}

export function getLibraryCameraBounds(
  focus: { x: number; y: number; z: number },
  roomBounds: RoomBounds
): CameraBounds3D {
  const onPorch = focus.z < roomBounds.minZ + 0.45 && Math.abs(focus.x) <= ENTRANCE_DOOR_HALF_WIDTH + 0.3;
  const onExteriorStairs = onPorch && focus.z < ENTRANCE_PORCH_MIN_Z;
  return {
    minX: onPorch ? -ENTRANCE_PORCH_HALF_WIDTH + 0.3 : -roomBounds.halfWidth + 0.42,
    maxX: onPorch ? ENTRANCE_PORCH_HALF_WIDTH - 0.3 : roomBounds.halfWidth - 0.42,
    minZ: onExteriorStairs
      ? ENTRANCE_STAIRS_MIN_Z - 0.25
      : onPorch
        ? ENTRANCE_PORCH_MIN_Z + 0.35
        : roomBounds.minZ + 0.42,
    maxZ: roomBounds.maxZ - 0.42,
    minY: onExteriorStairs ? -0.35 : 0.38,
    maxY: 4.62,
  };
}

export function getLibraryCameraObstacles(roomBounds: RoomBounds): CameraBox3D[] {
  return getFurnitureCollisionBoxes(roomBounds)
    .filter((b) => (b.maxY ?? 2.5) > 1.3)
    .map((b) => ({
      minX: b.minX,
      maxX: b.maxX,
      minY: 0,
      maxY: b.maxY ?? 2.55,
      minZ: b.minZ,
      maxZ: b.maxZ,
    }));
}

/**
 * Resolves a third-person camera ray from `focus` toward `desired`, shortening the
 * distance along the exact same direction if it encounters walls, floor, ceiling,
 * or tall library furniture, while allowing smooth follow through the doorway/porch.
 */
export function resolveThirdPersonCameraPosition(
  focus: { x: number; y: number; z: number },
  yaw: number,
  pitch: number,
  distance: number,
  roomBounds: RoomBounds
): { x: number; y: number; z: number } {
  const resolved = resolveObstructedCameraPosition({
    focus,
    yaw,
    pitch,
    distance,
    bounds: getLibraryCameraBounds(focus, roomBounds),
    obstacles: getLibraryCameraObstacles(roomBounds),
    minPitch: 0.04,
    maxPitch: 1.15,
    minDistance: 0.55,
    maxDistance: 10.0,
    obstaclePadding: 0.22,
    steps: 12,
    minScale: 0.08,
  });
  return {
    x: resolved.x,
    y: resolved.y,
    z: resolved.z,
  };
}
