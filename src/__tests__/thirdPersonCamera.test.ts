import { describe, expect, it } from 'vitest';
import { catalog, initialLayout, type Layout } from '../campus/catalog';
import { plaza } from '../campus/world';
import {
  clampCameraSensitivity,
  computeCameraRelativeMovement,
  createCampusCameraBoxes,
  resolveCampusCameraFocus,
  resolveObstructedCameraPosition,
} from '../utils/thirdPersonCamera';

describe('thirdPersonCamera controller math', () => {
  it('computes camera-relative movement across cardinal and arbitrary 360° yaw angles', () => {
    const north = computeCameraRelativeMovement({ strafe: 0, forward: 1, cameraYaw: 0 });
    expect(north.worldX).toBeCloseTo(0, 5);
    expect(north.worldZ).toBeCloseTo(-1, 5);

    const rightAtZero = computeCameraRelativeMovement({ strafe: 1, forward: 0, cameraYaw: 0 });
    expect(rightAtZero.worldX).toBeCloseTo(1, 5);
    expect(rightAtZero.worldZ).toBeCloseTo(0, 5);

    const rotatedQuarter = computeCameraRelativeMovement({
      strafe: 0,
      forward: 1,
      cameraYaw: Math.PI / 2,
    });
    expect(rotatedQuarter.worldX).toBeCloseTo(-1, 5);
    expect(rotatedQuarter.worldZ).toBeCloseTo(0, 5);

    const flipped = computeCameraRelativeMovement({
      strafe: 0,
      forward: 1,
      cameraYaw: Math.PI,
    });
    expect(flipped.worldX).toBeCloseTo(0, 5);
    expect(flipped.worldZ).toBeCloseTo(1, 5);

    // For every full 360-degree yaw angle, pressing forward (W) moves strictly along camera forward
    for (let deg = -180; deg <= 360; deg += 15) {
      const yaw = (deg * Math.PI) / 180;
      const move = computeCameraRelativeMovement({ strafe: 0, forward: 1, cameraYaw: yaw });
      const camForwardX = -Math.sin(yaw);
      const camForwardZ = -Math.cos(yaw);
      const dot = move.worldX * camForwardX + move.worldZ * camForwardZ;
      expect(dot).toBeCloseTo(1, 5);
      expect(Math.hypot(move.worldX, move.worldZ)).toBeCloseTo(1, 5);
    }
  });

  it('clamps sensitivity values within safe desktop and mobile bounds', () => {
    expect(clampCameraSensitivity(NaN)).toBe(1.0);
    expect(clampCameraSensitivity(0.1)).toBe(0.4);
    expect(clampCameraSensitivity(1.3)).toBe(1.3);
    expect(clampCameraSensitivity(4.5)).toBe(2.0);
  });

  it('adjusts character focus target by activity (standing, sitting, eating, sleeping)', () => {
    const stand = resolveCampusCameraFocus({
      x: 1,
      z: 2,
      yaw: 0,
      seated: false,
      sleeping: false,
    });
    const sit = resolveCampusCameraFocus({
      x: 1,
      z: 2,
      yaw: 0,
      seated: true,
      sleeping: false,
      action: 'sit',
    });
    const eat = resolveCampusCameraFocus({
      x: 1,
      z: 2,
      yaw: Math.PI / 2,
      seated: true,
      sleeping: false,
      action: 'eat',
    });
    const eatNorth = resolveCampusCameraFocus({
      x: 1,
      z: 2,
      yaw: Math.PI,
      seated: true,
      sleeping: false,
      action: 'eat',
    });
    const sleep = resolveCampusCameraFocus({
      x: -5,
      z: -3,
      yaw: 0,
      seated: false,
      sleeping: true,
      action: 'sleep',
    });

    expect(stand.y).toBeGreaterThan(sit.y);
    expect(sit.y).toBeGreaterThan(sleep.y);
    expect(eat.y).toBeGreaterThan(sleep.y);
    // Eating centers slightly forward along the facing direction so hands + plate remain visible
    expect(eat.x).toBeGreaterThan(1);
    expect(eatNorth.z).toBeLessThan(2);
    expect(sleep).toEqual({ x: -5, y: 0.82, z: -3 });
  });

  it('supports rotated bed headboards and custom room sizes from small to large presets', () => {
    const smallCustom: Layout = {
      width: 8,
      length: 8,
      items: [{ id: 'b1', kind: 'bed', x: -2.4, z: 0, turn: 1 }],
    };
    const { bounds, obstacles } = createCampusCameraBoxes({
      world: { ...smallCustom, obstacles: [] },
      layout: smallCustom,
      catalogSizes: catalog,
    });
    // Bed contributes both mattress (maxY ~0.62) and headboard (maxY ~1.24)
    expect(obstacles.length).toBe(2);
    expect(obstacles.some((o) => o.maxY < 0.7)).toBe(true);
    expect(obstacles.some((o) => o.maxY > 1.1)).toBe(true);

    // Camera cannot pierce behind the rotated headboard at -X when pitching low toward -X
    const behindBed = resolveObstructedCameraPosition({
      focus: { x: -2.4, y: 0.82, z: 0 },
      yaw: -Math.PI / 2,
      pitch: 0.08,
      distance: 4.5,
      bounds,
      obstacles,
    });
    expect(behindBed.obstructed).toBe(true);
    expect(behindBed.x).toBeGreaterThan(-3.5);
    expect(behindBed.x).toBeLessThanOrEqual(bounds.maxX);
    expect(behindBed.x).toBeGreaterThanOrEqual(bounds.minX);
  });

  it('keeps camera inside room walls, ceiling, floor, and pulls in ahead of bed/furniture obstacles', () => {
    const layout = initialLayout();
    const { bounds, obstacles } = createCampusCameraBoxes({
      world: { ...layout, obstacles: [] },
      layout,
      catalogSizes: catalog,
    });

    expect(bounds.minY).toBeGreaterThanOrEqual(0.4);
    expect(bounds.maxY).toBeLessThanOrEqual(3.2);
    expect(obstacles.length).toBeGreaterThanOrEqual(layout.items.length);

    // Near back-left corner looking outward toward wall/ceiling -> must stay inside room bounds
    const cornerFocus = { x: -layout.width / 2 + 0.8, y: 1.24, z: -layout.length / 2 + 0.8 };
    const cornerPos = resolveObstructedCameraPosition({
      focus: cornerFocus,
      yaw: (-3 * Math.PI) / 4,
      pitch: 1.05,
      distance: 6.5,
      bounds,
      obstacles,
    });
    expect(cornerPos.x).toBeGreaterThanOrEqual(bounds.minX);
    expect(cornerPos.x).toBeLessThanOrEqual(bounds.maxX);
    expect(cornerPos.y).toBeGreaterThanOrEqual(bounds.minY);
    expect(cornerPos.y).toBeLessThanOrEqual(bounds.maxY);
    expect(cornerPos.z).toBeGreaterThanOrEqual(bounds.minZ);
    expect(cornerPos.z).toBeLessThanOrEqual(bounds.maxZ);
    expect(cornerPos.obstructed).toBe(true);
    expect(cornerPos.distance).toBeLessThan(6.5);

    // Looking up from low pitch must stay safely above floor
    const lowPitch = resolveObstructedCameraPosition({
      focus: { x: 0, y: 0.82, z: 0 },
      yaw: 0,
      pitch: -0.14,
      distance: 5.5,
      bounds,
      obstacles: [],
    });
    expect(lowPitch.y).toBeGreaterThanOrEqual(bounds.minY);

    // Ray straight through a tall shelf/wall-mounted TV obstacle pulls in front of the obstacle
    const customLayout: Layout = {
      width: 14,
      length: 12,
      items: [{ id: 's1', kind: 'shelf', x: 0, z: 2.2, turn: 0 }],
    };
    const shelfCol = createCampusCameraBoxes({
      world: { ...customLayout, obstacles: [] },
      layout: customLayout,
      catalogSizes: catalog,
    });
    const blockedByShelf = resolveObstructedCameraPosition({
      focus: { x: 0, y: 1.1, z: 0 },
      yaw: 0,
      pitch: 0.1,
      distance: 5.0,
      bounds: shelfCol.bounds,
      obstacles: shelfCol.obstacles,
    });
    expect(blockedByShelf.obstructed).toBe(true);
    expect(blockedByShelf.z).toBeLessThan(2.2 - 0.15);

    // Entering Study Library with camera yaw=Math.PI positions camera behind the entrant (door side -Z)
    // so both camera gaze and forward (W) point toward +Z (StudyHub Focus Boards & Desks).
    const libEntryCam = resolveObstructedCameraPosition({
      focus: { x: 0, y: 1.24, z: -2.6 },
      yaw: Math.PI,
      pitch: 0.24,
      distance: 3.1,
      bounds: { minX: -5.2, maxX: 5.2, minY: 0.35, maxY: 4.5, minZ: -4.58, maxZ: 4.38 },
      obstacles: [],
    });
    expect(libEntryCam.z).toBeLessThan(-2.6);
    const libForward = computeCameraRelativeMovement({ strafe: 0, forward: 1, cameraYaw: Math.PI });
    expect(libForward.worldZ).toBeGreaterThan(0.9);
  });

  it('generates outdoor plaza building & fountain colliders that block camera pass-through', () => {
    const { bounds, obstacles } = createCampusCameraBoxes({
      world: plaza,
      layout: null,
      catalogSizes: catalog,
    });

    expect(bounds.minX).toBeGreaterThan(-plaza.width / 2);
    expect(bounds.maxX).toBeLessThan(plaza.width / 2);
    // Focus south of Study Library wing looking north into solid facade wall at z=-8
    const pos = resolveObstructedCameraPosition({
      focus: { x: -12, y: 1.24, z: -5.5 },
      yaw: Math.PI,
      pitch: 0.2,
      distance: 7.5,
      bounds,
      obstacles,
    });
    expect(pos.obstructed).toBe(true);
    // Building wing covers z=[-16, -8] so camera looking toward -Z stops south of z=-8
    expect(pos.z).toBeGreaterThanOrEqual(-8.05);

    // Focus straight into the doorway vestibule stops in front of the vestibule rear wall (z=-10.8)
    const foyerPos = resolveObstructedCameraPosition({
      focus: { x: -9, y: 1.24, z: -5.5 },
      yaw: Math.PI,
      pitch: 0.2,
      distance: 7.5,
      bounds,
      obstacles,
    });
    expect(foyerPos.obstructed).toBe(true);
    expect(foyerPos.z).toBeGreaterThanOrEqual(-10.85);
  });

  it('never slams the camera forward onto benches or dining chairs while seated on them', () => {
    const { bounds, obstacles } = createCampusCameraBoxes({
      world: plaza,
      layout: null,
      catalogSizes: catalog,
    });

    // Sitting on outdoor bench-1 at (-5.5, 8) facing South; camera orbiting behind/side at pitch 0.2
    const benchFocus = resolveCampusCameraFocus({
      x: -5.5,
      z: 8,
      yaw: 0,
      seated: true,
      sleeping: false,
      action: 'rest',
    });
    const benchCam = resolveObstructedCameraPosition({
      focus: benchFocus,
      yaw: 0.4,
      pitch: 0.22,
      distance: 3.2,
      bounds,
      obstacles,
    });
    expect(benchCam.obstructed).toBe(false);
    expect(benchCam.distance).toBeCloseTo(3.2, 2);

    // Sitting in Relax Room dining chair with dining table right in front must also stay unobstructed
    const room = initialLayout();
    const roomCol = createCampusCameraBoxes({
      world: { ...room, obstacles: [] },
      layout: room,
      catalogSizes: catalog,
    });
    const chair = room.items.find((i) => i.kind === 'chair')!;
    const diningFocus = resolveCampusCameraFocus({
      x: chair.x,
      z: chair.z,
      yaw: (chair.turn * Math.PI) / 2,
      seated: true,
      sleeping: false,
      action: 'eat',
    });
    const diningCam = resolveObstructedCameraPosition({
      focus: diningFocus,
      yaw: Math.PI / 4,
      pitch: 0.24,
      distance: 2.6,
      bounds: roomCol.bounds,
      obstacles: roomCol.obstacles,
    });
    expect(diningCam.obstructed).toBe(false);
    expect(diningCam.distance).toBeCloseTo(2.6, 2);
  });
});
