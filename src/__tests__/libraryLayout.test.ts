import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CHAIR_Z_OFFSET,
  ENTRANCE_PORCH_MIN_Z,
  ENTRANCE_STAIRS_MIN_Z,
  LIBRARY_CAMPUS_ENTRY_POS,
  MAX_LIBRARY_DESKS,
  computeRoomSeatCount,
  createDeskPositions,
  findNearestReachableDesk,
  findSafeStandPosition,
  getDeskCollisionBoxes,
  getFurnitureCollisionBoxes,
  getLibraryEntranceElevation,
  getRoomBounds,
  isBlockedPlayerPosition,
  isPointNearEntranceDoor,
  resolveThirdPersonCameraPosition,
  shouldExitLibraryViaGate,
  shouldOpenEntranceDoor,
} from '../utils/libraryLayout';
import { SEATED_STUDY_POSE, resolveDeskStudyMode } from '../components/Library3D';
import { DEFAULT_FOCUS_BOARD_CONFIG, wrapCanvasText } from '../components/LibraryFocusWall';

describe('Library Layout, Entrance, 4-Side Sitting, Per-Desk Mode & Camera Bounds', () => {
  it('expands cleanly across 8, 30, 40, 80, and 160 seats', () => {
    expect(computeRoomSeatCount(0, -1)).toBe(8);
    expect(computeRoomSeatCount(7, 6)).toBe(8);
    expect(computeRoomSeatCount(8, 7)).toBe(12);
    expect(computeRoomSeatCount(30, 29)).toBe(32);
    expect(computeRoomSeatCount(40, 39)).toBe(44);
    expect(computeRoomSeatCount(80, 79)).toBe(84);
    expect(computeRoomSeatCount(160, 159)).toBe(160);
    expect(computeRoomSeatCount(200, 199)).toBe(MAX_LIBRARY_DESKS);
  });

  it('keeps the entrance doorway and porch walkable at all room capacities', () => {
    for (const count of [8, 30, 40, 80, 160]) {
      const desks = createDeskPositions(count);
      const bounds = getRoomBounds(count);

      for (let z = ENTRANCE_PORCH_MIN_Z + 0.5; z <= bounds.walkMaxZ; z += 0.4) {
        expect(isBlockedPlayerPosition(0, z, desks, bounds)).toBe(false);
      }
      expect(isBlockedPlayerPosition(-2.2, bounds.minZ, desks, bounds)).toBe(true);
      expect(isBlockedPlayerPosition(2.2, bounds.minZ, desks, bounds)).toBe(true);
    }
  });

  it('detects available desks from front, back, left side, and right side, and blocks occupied ones', () => {
    const desks = createDeskPositions(40);
    const bounds = getRoomBounds(40);
    const occupied = new Set<number>([1]);

    for (let i = 0; i < desks.length; i++) {
      const [dx, , dz] = desks[i];
      const approaches: Array<[number, number]> = [
        [dx, dz + 0.65],
        [dx, dz - 1.2],
        [dx - 0.88, dz - 0.25],
        [dx + 0.88, dz - 0.25],
      ];
      for (const [px, pz] of approaches) {
        expect(isBlockedPlayerPosition(px, pz, desks, bounds)).toBe(false);
        const detected = findNearestReachableDesk(px, pz, desks, occupied, bounds);
        if (i === 1) {
          expect(detected).not.toBe(1);
        } else {
          expect(detected).toBe(i);
        }
      }

      const [sx, , sz] = findSafeStandPosition(desks[i], desks, bounds);
      expect(isBlockedPlayerPosition(sx, sz, desks, bounds)).toBe(false);
    }
  });

  it('isolates Book and Lecture study modes per desk/occupant', () => {
    const deskModes = Array.from({ length: 8 }, (_, idx) => {
      if (idx === 0) return resolveDeskStudyMode({ studyMode: 'lecture' });
      if (idx === 2) return resolveDeskStudyMode({ studyMode: 'book' });
      return resolveDeskStudyMode(undefined);
    });
    expect(deskModes[0]).toBe('lecture');
    expect(deskModes[1]).toBe('book');
    expect(deskModes[2]).toBe('book');
    expect(deskModes.slice(3).every((m) => m === 'book')).toBe(true);
  });

  it('never overlaps desks/chairs with bookshelves or other furniture up to 160 seats', () => {
    for (const count of [8, 30, 40, 80, 160]) {
      const desks = createDeskPositions(count);
      const bounds = getRoomBounds(count);
      const deskBoxes = getDeskCollisionBoxes(desks);
      const furnitureBoxes = getFurnitureCollisionBoxes(bounds);

      for (const d of deskBoxes) {
        for (const f of furnitureBoxes) {
          const overlapX = d.minX < f.maxX && d.maxX > f.minX;
          const overlapZ = d.minZ < f.maxZ && d.maxZ > f.minZ;
          expect(overlapX && overlapZ).toBe(false);
        }
      }
    }
  });

  it('keeps the 360-degree third-person camera inside room bounds and porch without clipping', () => {
    for (const count of [8, 30, 40, 80, 160]) {
      const desks = createDeskPositions(count);
      const bounds = getRoomBounds(count);
      const shelves = getFurnitureCollisionBoxes(bounds).filter((b) => (b.maxY ?? 2.5) > 1.3);

      const testFocusPoints = [
        { x: 0, y: 1.24, z: 0.2 },
        { x: 0, y: 1.24, z: -5.4 },
        { x: -3.18, y: 1.32, z: desks[0][2] - 0.64 },
        { x: 3.18, y: 1.32, z: desks[desks.length - 1][2] - 0.64 },
      ];

      for (const focus of testFocusPoints) {
        for (let deg = 0; deg < 360; deg += 15) {
          const yaw = (deg * Math.PI) / 180;
          for (const pitch of [0.05, 0.24, 0.78, 1.1]) {
            const cam = resolveThirdPersonCameraPosition(focus, yaw, pitch, 8.0, bounds);
            expect(cam.x).toBeGreaterThanOrEqual(-bounds.halfWidth + 0.4);
            expect(cam.x).toBeLessThanOrEqual(bounds.halfWidth - 0.4);
            expect(cam.z).toBeGreaterThanOrEqual(ENTRANCE_PORCH_MIN_Z + 0.3);
            expect(cam.z).toBeLessThanOrEqual(bounds.maxZ - 0.4);
            expect(cam.y).toBeGreaterThanOrEqual(0.38);
            expect(cam.y).toBeLessThanOrEqual(4.62);

            for (const s of shelves) {
              const insideShelf =
                cam.x > s.minX && cam.x < s.maxX && cam.z > s.minZ && cam.z < s.maxZ && cam.y < (s.maxY ?? 2.55);
              expect(insideShelf).toBe(false);
            }
          }
        }
      }
    }
  });

  it('provides configurable Focus Wall content with zero personal student data and clear walkway margin', () => {
    expect(DEFAULT_FOCUS_BOARD_CONFIG.brandTitle).toBe('STUDYHUB');
    expect(DEFAULT_FOCUS_BOARD_CONFIG.roomTitle).toBe('QUIET READING ROOM');
    expect(DEFAULT_FOCUS_BOARD_CONFIG.challenges.length).toBeGreaterThanOrEqual(1);
    expect(DEFAULT_FOCUS_BOARD_CONFIG.notices.length).toBe(3);

    for (const count of [8, 30, 40, 80, 160]) {
      const bounds = getRoomBounds(count);
      expect(bounds.maxZ - bounds.walkMaxZ).toBeGreaterThanOrEqual(0.7);
    }

    const mockCtx = {
      measureText: (s: string) => ({ width: s.length * 10 }),
    } as unknown as CanvasRenderingContext2D;
    const wrapped = wrapCanvasText(
      mockCtx,
      'This is a long daily study challenge description that must wrap cleanly across lines',
      320,
      3
    );
    expect(wrapped.length).toBeGreaterThan(1);
    expect(wrapped.every((line) => line.length * 10 <= 320)).toBe(true);
  });

  it('positions seated character palms and fingers directly on the open book and laptop keyboard', () => {
    for (const mode of ['book', 'lecture'] as const) {
      const pose = SEATED_STUDY_POSE[mode];
      const desk = new THREE.Group();
      const chair = new THREE.Group();
      chair.position.set(0, 0, CHAIR_Z_OFFSET);
      desk.add(chair);

      const upper = new THREE.Group();
      upper.position.set(0, SEATED_STUDY_POSE.hipY, SEATED_STUDY_POSE.offsetZ);
      upper.rotation.set(SEATED_STUDY_POSE.leanX, 0, 0);
      chair.add(upper);

      const arm = new THREE.Group();
      arm.position.set(
        SEATED_STUDY_POSE.shoulderXOffset,
        SEATED_STUDY_POSE.shoulderY - SEATED_STUDY_POSE.hipY,
        SEATED_STUDY_POSE.shoulderZ
      );
      arm.rotation.set(pose.shoulderX, 0, -pose.armZ);
      upper.add(arm);

      const forearm = new THREE.Group();
      forearm.position.set(0, -0.24, 0);
      forearm.rotation.set(pose.forearmX, -pose.forearmY, 0);
      arm.add(forearm);

      const hand = new THREE.Group();
      hand.position.set(0, -0.23, 0.01);
      hand.rotation.set(pose.handX, 0, 0);
      forearm.add(hand);

      const palm = new THREE.Object3D();
      palm.position.set(0, 0, 0.03);
      hand.add(palm);

      const finger = new THREE.Object3D();
      finger.position.set(0, -0.002, 0.072);
      hand.add(finger);

      desk.updateMatrixWorld(true);
      const palmWorld = new THREE.Vector3();
      const fingerWorld = new THREE.Vector3();
      palm.getWorldPosition(palmWorld);
      finger.getWorldPosition(fingerWorld);

      // Book surface top is ~0.816m; laptop keyboard surface top is ~0.813m (no floating in air)
      expect(palmWorld.y).toBeGreaterThanOrEqual(0.808);
      expect(palmWorld.y).toBeLessThanOrEqual(0.832);
      expect(fingerWorld.y).toBeGreaterThanOrEqual(0.806);
      expect(fingerWorld.y).toBeLessThanOrEqual(0.832);
      // Horizontal contact falls squarely over open pages (|x| <= 0.22) / keyboard (|x| <= 0.16)
      expect(palmWorld.x).toBeGreaterThanOrEqual(0.06);
      expect(palmWorld.x).toBeLessThanOrEqual(0.16);
      expect(palmWorld.z).toBeGreaterThanOrEqual(-0.14);
      expect(palmWorld.z).toBeLessThanOrEqual(0.02);
    }
  });

  it('opens entrance doors for remote players passing through even while local player is seated', () => {
    const bounds = getRoomBounds(8);
    expect(isPointNearEntranceDoor(0, bounds.minZ + 1.2, bounds)).toBe(true);
    expect(isPointNearEntranceDoor(0, 0.2, bounds)).toBe(false);

    // Local seated player (even with stale position near door) does not prop doors open alone
    expect(
      shouldOpenEntranceDoor({ x: 0, z: bounds.minZ + 0.5, isSeated: true }, [], bounds)
    ).toBe(false);

    // Remote character approaching through porch or doorway opens doors on the viewer's screen
    expect(
      shouldOpenEntranceDoor(
        { x: 1.08, z: 1.0, isSeated: true },
        [{ x: 0, z: bounds.minZ - 0.8 }],
        bounds
      )
    ).toBe(true);
    expect(
      shouldOpenEntranceDoor(
        { x: 1.08, z: 1.0, isSeated: true },
        [{ x: 0, z: bounds.minZ + 2.1 }],
        bounds
      )
    ).toBe(true);

    // Doors close again once remote players move well away from the doorway
    expect(
      shouldOpenEntranceDoor(
        { x: 1.08, z: 1.0, isSeated: true },
        [{ x: -1.08, z: 0.4 }],
        bounds
      )
    ).toBe(false);
  });

  it('blocks closed entrance door and steps elevation down exterior stairs when opened', () => {
    const bounds = getRoomBounds(8);
    expect(getLibraryEntranceElevation(0, ENTRANCE_PORCH_MIN_Z + 0.2)).toBe(0);
    expect(getLibraryEntranceElevation(0, -6.95)).toBe(-0.22);
    expect(getLibraryEntranceElevation(0, -7.4)).toBe(-0.44);
    expect(getLibraryEntranceElevation(0, ENTRANCE_STAIRS_MIN_Z + 0.1)).toBe(-0.66);

    // Closed entrance blocks crossing past front wall into porch/stairs
    expect(isBlockedPlayerPosition(0, bounds.minZ - 0.5, [], bounds, false)).toBe(true);
    // Opening the entrance allows stepping across porch and down exterior stairs
    expect(isBlockedPlayerPosition(0, bounds.minZ - 0.5, [], bounds, true)).toBe(false);
    expect(isBlockedPlayerPosition(0, -7.4, [], bounds, true)).toBe(false);
  });

  it('spawns Campus entrants clear of all desks and exits automatically through the open gate', () => {
    const desks = createDeskPositions(8);
    const bounds = getRoomBounds(8);
    const [sx, , sz] = LIBRARY_CAMPUS_ENTRY_POS;

    // Entering the library spawns cleanly in the entrance aisle with no desk in auto-reach
    expect(isBlockedPlayerPosition(sx, sz, desks, bounds, true)).toBe(false);
    expect(findNearestReachableDesk(sx, sz, desks, new Set(), bounds, 0.82)).toBeNull();

    // Stepping outside through the oak entrance gate triggers automatic transition to Campus
    expect(shouldExitLibraryViaGate(0, sz, bounds)).toBe(false);
    expect(shouldExitLibraryViaGate(0, bounds.minZ - 0.2, bounds)).toBe(false);
    expect(shouldExitLibraryViaGate(0, bounds.minZ - 0.55, bounds)).toBe(true);
    expect(shouldExitLibraryViaGate(2.1, bounds.minZ - 0.65, bounds)).toBe(false);
  });
});
