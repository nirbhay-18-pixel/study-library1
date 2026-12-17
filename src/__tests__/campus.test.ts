import { expect, it } from 'vitest';
import {
  CAMPUS_BENCHES,
  CAMPUS_DOOR_EXIT_COURTYARD_Z,
  CAMPUS_DOOR_EXIT_SPAWN_Z,
  CAMPUS_FOYER_TRIGGER_Z,
  DOOR_AUTO_CLOSE_MS,
  DOOR_PASS_CLOSE_MS,
  doors,
  getCampusElevation,
  getInteriorDoorElevation,
  plaza,
  walk,
} from '../campus/world';
import { initialLayout, interior } from '../campus/catalog';
import { benchPose } from '../campus/activities';

it('blocks the fountain and reaches both doors from spawn', () => {
  const p = { x: 0, z: 11 };
  for (let i = 0; i < 100; i++) walk(p, 0, -0.2, plaza);
  expect(p.z).toBeGreaterThan(4);
  for (const door of doors) {
    const pos = { x: 0, z: 11 };
    for (let i = 0; i < 45; i++) walk(pos, door.x / 45, 0, plaza);
    for (let i = 0; i < 140; i++) walk(pos, 0, -0.2, plaza);
    expect(pos.z).toBeGreaterThan(door.z);
    expect(pos.z).toBeLessThan(door.z + 2);
  }
});

it('blocks flowerbeds, porch pillars, and outer map boundaries', () => {
  const flowerWalk = { x: 4.85, z: 0 };
  for (let i = 0; i < 40; i++) walk(flowerWalk, 0, -0.1, plaza);
  expect(flowerWalk.z).toBeGreaterThan(-1.7);

  const pillarWalk = { x: -9 - 2.34, z: -5 };
  for (let i = 0; i < 40; i++) walk(pillarWalk, 0, -0.1, plaza);
  expect(pillarWalk.z).toBeGreaterThan(-6.9);

  const edge = { x: 16, z: 14 };
  for (let i = 0; i < 40; i++) walk(edge, 0.2, 0.2, plaza);
  // Expanded walkable campus allows walking smoothly past the old 18m courtyard cutoff
  expect(edge.x).toBeGreaterThan(20);
  expect(edge.z).toBeGreaterThan(18);
  expect(edge.x).toBeLessThanOrEqual(plaza.width / 2 - 0.35);
  expect(edge.z).toBeLessThanOrEqual(plaza.length / 2 - 0.35);

  // Far campus boundary and new outer buildings still collide cleanly
  const farEdge = { x: plaza.width / 2 - 2, z: plaza.length / 2 - 2 };
  for (let i = 0; i < 40; i++) walk(farEdge, 0.2, 0.2, plaza);
  expect(farEdge.x).toBeLessThanOrEqual(plaza.width / 2 - 0.35);
  expect(farEdge.z).toBeLessThanOrEqual(plaza.length / 2 - 0.35);
});

it('climbs doorway stairs, respects closed/open doorway collision, and defaults outdoor benches to reading', () => {
  expect(getCampusElevation(-9, -4.5)).toBe(0);
  expect(getCampusElevation(-9, -6.0)).toBe(0.2);
  expect(getCampusElevation(-9, -6.4)).toBe(0.4);
  expect(getCampusElevation(-9, -6.9)).toBe(0.6);
  expect(getCampusElevation(-9, -8.2)).toBe(0.66);

  // Closed door (mask=0) stops character at porch edge z > -7.12
  const closedTry = { x: -9, z: -5.2 };
  for (let i = 0; i < 30; i++) walk(closedTry, 0, -0.2, plaza, 0);
  expect(closedTry.z).toBeGreaterThan(-7.25);

  // Open door (mask=1) lets character climb stairs & step inside vestibule past foyer trigger
  const openTry = { x: -9, z: -5.2 };
  for (let i = 0; i < 30; i++) walk(openTry, 0, -0.2, plaza, 1);
  expect(openTry.z).toBeLessThanOrEqual(CAMPUS_FOYER_TRIGGER_Z);

  const outdoorPose = benchPose(CAMPUS_BENCHES[0]);
  expect(outdoorPose.action).toBe('read');
  expect(outdoorPose.item?.id).toBe(CAMPUS_BENCHES[0].id);
});

it('auto-closes doors under 30s and gates Relax Room door exit & stairs cleanly', () => {
  expect(DOOR_PASS_CLOSE_MS).toBeGreaterThan(0);
  expect(DOOR_AUTO_CLOSE_MS).toBeGreaterThan(DOOR_PASS_CLOSE_MS);
  expect(DOOR_AUTO_CLOSE_MS).toBeLessThan(30_000);

  const room = interior(initialLayout());
  // Closed Relax Room door blocks walking through South doorway wall
  const closedRoomWalk = { x: 0, z: room.length / 2 - 1.0 };
  for (let i = 0; i < 25; i++) walk(closedRoomWalk, 0, 0.2, room, 0);
  expect(closedRoomWalk.z).toBeLessThanOrEqual(room.length / 2 - 0.35 + 1e-6);

  // Open Relax Room door allows walking smoothly out across threshold and down stairs
  const openRoomWalk = { x: 0, z: room.length / 2 - 1.0 };
  for (let i = 0; i < 25; i++) walk(openRoomWalk, 0, 0.2, room, 1);
  expect(openRoomWalk.z).toBeGreaterThan(room.length / 2 + 0.9);

  expect(getInteriorDoorElevation(0, room.length / 2 - 0.5, room.length)).toBe(0);
  expect(getInteriorDoorElevation(0, room.length / 2 + 0.4, room.length)).toBe(-0.18);
  expect(getInteriorDoorElevation(0, room.length / 2 + 0.95, room.length)).toBe(-0.38);
  expect(getInteriorDoorElevation(0, room.length / 2 + 1.35, room.length)).toBe(-0.58);

  // Exiting from Library/Relax doors spawns on porch landing, descends all 3 stairs to courtyard,
  // and requires climbing back up the stairs (with open doors) to re-enter.
  expect(getCampusElevation(-9, CAMPUS_DOOR_EXIT_SPAWN_Z)).toBe(0.66);
  expect(getCampusElevation(-9, CAMPUS_DOOR_EXIT_COURTYARD_Z)).toBe(0);
  const exitWalk = { x: -9, z: CAMPUS_DOOR_EXIT_SPAWN_Z };
  for (let i = 0; i < 20; i++) {
    walk(exitWalk, 0, Math.min(0.25, CAMPUS_DOOR_EXIT_COURTYARD_Z - exitWalk.z), plaza, 1);
  }
  expect(exitWalk.z).toBeCloseTo(CAMPUS_DOOR_EXIT_COURTYARD_Z, 2);
  // Closed doors after exit block walking back inside until player climbs up and door opens
  const closedReentry = { x: -9, z: CAMPUS_DOOR_EXIT_COURTYARD_Z };
  for (let i = 0; i < 25; i++) walk(closedReentry, 0, -0.2, plaza, 0);
  expect(closedReentry.z).toBeGreaterThan(-7.25);
});
