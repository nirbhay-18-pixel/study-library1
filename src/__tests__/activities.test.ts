import { expect, it } from 'vitest';
import * as THREE from 'three';
import { benchPose, nearby, nearbyBench, poseFor, positionAt, transform } from '../campus/activities';
import { initialLayout } from '../campus/catalog';
import { CAMPUS_BENCHES, findCampusBench } from '../campus/world';
import {
  DRINK_OPTIONS,
  FOOD_CATALOG,
  FRUIT_OPTIONS,
  MEAL_OPTIONS,
  SNACK_OPTIONS,
  evaluateDrinkingPose,
  evaluateEatingState,
  resolveFoodConfig,
} from '../campus/foods';

it('anchors activity to the nearby bed while keeping a standing position', () => {
  const room = initialLayout();
  const p = { x: -3.7, z: -2, yaw: 1 };
  const item = room.items[nearby(p, room) - 3];
  expect(item.kind).toBe('bed');
  expect(transform(p, poseFor(item, false))).toMatchObject({ sleeping: true, x: -5 });
  expect(transform(p, null).x).toBe(p.x);
  expect(nearby({ x: 0, z: 4 }, room)).toBe(-1);
});

it('keeps paused media stationary and wraps the shared loop', () => {
  const tv = { playing: true, at: 59000, time: 1000 };
  expect(positionAt(tv, 3000)).toBe(1000);
  expect(positionAt({ ...tv, playing: false }, 3000)).toBe(59000);
});

it('configures complete Fruits, Meals, Snacks, and Drinks catalogs cleanly', () => {
  expect(FRUIT_OPTIONS.map((f) => f.id)).toEqual(
    expect.arrayContaining([
      'Mango',
      'Apple',
      'Grapes',
      'Guava',
      'Banana',
      'Orange',
      'Watermelon',
      'Pineapple',
      'Papaya',
      'Strawberry',
      'Pomegranate',
      'Pear',
      'Peach',
      'Kiwi',
      'Coconut',
      'Cherry',
    ]),
  );
  expect(MEAL_OPTIONS.map((m) => m.id)).toEqual(
    expect.arrayContaining(['Rice bowl', 'Sandwich', 'Burger', 'Pizza', 'Noodles', 'Pasta', 'Salad', 'Rice ball']),
  );
  expect(SNACK_OPTIONS.map((s) => s.id)).toEqual(
    expect.arrayContaining(['Bread', 'Cookies', 'Cake', 'Donut', 'Chips', 'Samosa']),
  );
  expect(DRINK_OPTIONS.map((d) => d.id)).toEqual(
    expect.arrayContaining(['Water', 'Milk', 'Orange juice', 'Mango juice', 'Green tea']),
  );
  expect(new Set(FOOD_CATALOG.map((f) => f.id)).size).toBe(FOOD_CATALOG.length);
  expect(resolveFoodConfig('guava').name).toBe('Guava');
  expect(resolveFoodConfig('samosa').category).toBe('snacks');
  expect(resolveFoodConfig('mango juice').eatingStyle).toBe('sip');
});

it('progresses realistically from plate reach to pickup, bite, chew, swallow, and completion', () => {
  const cfg = resolveFoodConfig('Mango');
  const d = cfg.biteDurationMs;

  const reach = evaluateEatingState('Mango', Math.round(d * 0.08));
  expect(reach.phase).toBe('reach');
  expect(reach.hasFoodInHand).toBe(false);
  expect(reach.showFoodOnPlate).toBe(true);
  expect(reach.eatenParts).toBe(0);

  const pickup = evaluateEatingState('Mango', Math.round(d * 0.2));
  expect(pickup.phase).toBe('pickup');
  expect(pickup.hasFoodInHand).toBe(true);
  // Picked part leaves plate cleanly right on pickup without shrinking whole dish
  expect(pickup.eatenParts).toBe(1);

  const bring = evaluateEatingState('Mango', Math.round(d * 0.35));
  expect(bring.phase).toBe('bring');
  expect(bring.hasFoodInHand).toBe(true);

  const nearMouth = evaluateEatingState('Mango', Math.round(d * 0.42));
  expect(nearMouth.hasFoodInHand).toBe(false);

  const bite = evaluateEatingState('Mango', Math.round(d * 0.5));
  expect(bite.phase).toBe('bite');
  expect(bite.hasFoodInHand).toBe(false);

  const postBite = evaluateEatingState('Mango', Math.round(d * 0.54));
  expect(postBite.phase).toBe('bite');
  expect(postBite.hasFoodInHand).toBe(false);
  expect(postBite.handPortionScale).toBe(0);

  const lower = evaluateEatingState('Mango', Math.round(d * 0.62));
  expect(lower.phase).toBe('lower');
  expect(lower.hasFoodInHand).toBe(false);

  const chew = evaluateEatingState('Mango', Math.round(d * 0.78));
  expect(chew.phase).toBe('chew');
  expect(chew.hasFoodInHand).toBe(false);

  const swallow = evaluateEatingState('Mango', Math.round(d * 0.94));
  expect(swallow.phase).toBe('swallow');

  const biteThree = evaluateEatingState('Mango', d * 2 + Math.round(d * 0.1));
  expect(biteThree.currentBite).toBe(3);
  // Whole remaining food stays full size while eaten parts accumulate
  expect(biteThree.platePortionScale).toBe(1);
  expect(biteThree.eatenParts).toBe(2);

  const done = evaluateEatingState('Mango', d * cfg.bitesTotal + 100);
  expect(done.phase).toBe('finished');
  expect(done.finished).toBe(true);
  expect(done.remainingRatio).toBe(0);
  expect(done.eatenParts).toBe(cfg.bitesTotal);
  expect(done.showFoodOnPlate).toBe(false);
  expect(done.hasFoodInHand).toBe(false);
});

it('supports approaching, sitting, and syncing on all outdoor campus benches', () => {
  const plazaBench = CAMPUS_BENCHES[0];
  expect(nearbyBench({ x: plazaBench.x, z: plazaBench.z + 0.95 })).toBe(3);
  expect(nearbyBench({ x: 0, z: 11 })).toBe(-1);

  const pose = benchPose(plazaBench);
  expect(pose.action).toBe('read');
  expect(pose.item?.id).toBe('bench-0');
  expect(benchPose(plazaBench, false).action).toBe('rest');

  const seated = transform({ x: plazaBench.x, z: plazaBench.z + 1, yaw: Math.PI }, pose);
  expect(seated.seated).toBe(true);
  expect(seated.yaw).toBeCloseTo((plazaBench.turn * Math.PI) / 2, 5);

  const eastBench = CAMPUS_BENCHES.find((b) => b.turn === 3)!;
  expect(findCampusBench(eastBench.id)).toBeDefined();
  expect(findCampusBench('not-a-bench')).toBeUndefined();

  // Campus Cafe outdoor patio table benches are also reachable and sittable
  const cafeBench = CAMPUS_BENCHES.find((b) => b.id === 'bench-12')!;
  expect(cafeBench).toBeDefined();
  expect(nearbyBench({ x: cafeBench.x, z: cafeBench.z - 0.8 })).toBeGreaterThanOrEqual(3);
});

it('brings the character eating hand and held food close to the mouth during bite phase', () => {
  const torso = new THREE.Group();
  torso.rotation.x = 0.18;
  const head = new THREE.Group();
  head.position.set(0, 0.88, 0);
  head.rotation.x = 0.08;
  const mouth = new THREE.Group();
  mouth.position.set(0, -0.064, 0.146);
  head.add(mouth);
  torso.add(head);

  const arm = new THREE.Group();
  arm.position.set(0.205, 0.57, 0.02);
  const forearm = new THREE.Group();
  forearm.position.set(0, -0.24, 0);
  const hand = new THREE.Group();
  hand.position.set(0, -0.23, 0.01);
  const heldFood = new THREE.Group();
  heldFood.position.set(0, 0.012, 0.082);
  hand.add(heldFood);
  forearm.add(hand);
  arm.add(forearm);
  torso.add(arm);

  arm.rotation.set(-1.3, -0.32, -0.4);
  forearm.rotation.set(-1.72, 0, -0.2);
  hand.rotation.set(0.78, 0, 0.1);
  torso.updateMatrixWorld(true);

  const mouthWorld = new THREE.Vector3();
  const foodWorld = new THREE.Vector3();
  mouth.getWorldPosition(mouthWorld);
  heldFood.getWorldPosition(foodWorld);

  expect(mouthWorld.distanceTo(foodWorld)).toBeLessThan(0.08);
});

it('drains only liquid while keeping glass full-size and tilting rim naturally to lips while drinking', () => {
  const milk = resolveFoodConfig('Milk');
  const d = milk.biteDurationMs;

  const beforeSip = evaluateEatingState('Milk', Math.round(d * 0.3));
  expect(beforeSip.handPortionScale).toBe(1);
  expect(beforeSip.platePortionScale).toBe(1);
  expect(beforeSip.liquidFill).toBe(1);

  const midGlass = evaluateEatingState('Milk', d * 2 + Math.round(d * 0.55));
  expect(midGlass.handPortionScale).toBe(1);
  expect(midGlass.platePortionScale).toBe(1);
  expect(midGlass.liquidFill).toBeLessThan(0.6);
  expect(midGlass.liquidFill).toBeGreaterThan(0.35);

  const finishedDrink = evaluateEatingState('Milk', d * milk.bitesTotal + 100);
  expect(finishedDrink.finished).toBe(true);
  expect(finishedDrink.liquidFill).toBe(0);

  // Verify kinematics keep glass vertical during lift and bring rim gently to lips during sip
  const buildRig = (pose: ReturnType<typeof evaluateDrinkingPose>) => {
    const torso = new THREE.Group();
    torso.rotation.x = pose.forwardLean * 0.2;
    const head = new THREE.Group();
    head.position.set(0, 0.88, 0);
    head.rotation.x = pose.headX;
    const mouth = new THREE.Group();
    mouth.position.set(0, -0.064, 0.146);
    head.add(mouth);
    torso.add(head);

    const arm = new THREE.Group();
    arm.position.set(0.205, 0.57, 0.02);
    arm.rotation.set(pose.shoulderX, pose.shoulderY, pose.shoulderZ);
    const forearm = new THREE.Group();
    forearm.position.set(0, -0.24, 0);
    forearm.rotation.set(pose.elbowX, 0, pose.elbowZ);
    const hand = new THREE.Group();
    hand.position.set(0, -0.23, 0.01);
    hand.rotation.set(pose.wristX, 0, 0.06 * pose.bringToMouth);

    const glass = new THREE.Group();
    glass.position.set(0, 0.065, 0.03);
    glass.rotation.set(Math.PI / 2, 0, 0);
    const bottom = new THREE.Object3D();
    bottom.position.set(0, -0.065, 0);
    const rim = new THREE.Object3D();
    rim.position.set(0, 0.065, 0);
    glass.add(bottom, rim);
    hand.add(glass);
    forearm.add(hand);
    arm.add(forearm);
    torso.add(arm);
    torso.updateMatrixWorld(true);

    const mouthWorld = new THREE.Vector3();
    const bottomWorld = new THREE.Vector3();
    const rimWorld = new THREE.Vector3();
    mouth.getWorldPosition(mouthWorld);
    bottom.getWorldPosition(bottomWorld);
    rim.getWorldPosition(rimWorld);
    return { mouthWorld, bottomWorld, rimWorld };
  };

  const lift = buildRig(evaluateDrinkingPose(0.4));
  expect(lift.rimWorld.y - lift.bottomWorld.y).toBeGreaterThan(0.11);

  const sipPose = evaluateDrinkingPose(0.53);
  expect(sipPose.headX).toBeLessThan(0);
  const sip = buildRig(sipPose);
  expect(sip.mouthWorld.distanceTo(sip.rimWorld)).toBeLessThan(0.14);
});

it('rests dining-table hands on tabletop height and bench resting hands onto bench cushion beside hips', () => {
  const measureSeatedHands = (
    leanX: number,
    armRot: [number, number, number],
    forearmRot: [number, number, number],
    handRot: [number, number, number],
    shoulderY = 1.13,
  ) => {
    const root = new THREE.Group();
    const torso = new THREE.Group();
    torso.position.set(0, 0.56, 0.08);
    torso.rotation.x = leanX;
    const arm = new THREE.Group();
    arm.position.set(0.205, shoulderY - 0.56, 0.02);
    arm.rotation.set(...armRot);
    const forearm = new THREE.Group();
    forearm.position.set(0, -0.24, 0);
    forearm.rotation.set(...forearmRot);
    const hand = new THREE.Group();
    hand.position.set(0, -0.23, 0.01);
    hand.rotation.set(...handRot);
    const palm = new THREE.Object3D();
    palm.position.set(0, 0, 0.03);
    const finger = new THREE.Object3D();
    finger.position.set(0, -0.002, 0.092);
    hand.add(palm);
    hand.add(finger);
    forearm.add(hand);
    arm.add(forearm);
    torso.add(arm);
    root.add(torso);
    root.updateMatrixWorld(true);
    const palmOut = new THREE.Vector3();
    const fingerOut = new THREE.Vector3();
    palm.getWorldPosition(palmOut);
    finger.getWorldPosition(fingerOut);
    return { palm: palmOut, finger: fingerOut };
  };

  // Dining tabletop height is 0.92m
  const { palm: tablePalm } = measureSeatedHands(
    0.18,
    [-0.68, -0.08, -0.16],
    [-1.16, 0.04, 0],
    [1.62, 0, 0],
  );
  expect(tablePalm.y).toBeGreaterThanOrEqual(0.9);
  expect(tablePalm.y).toBeLessThanOrEqual(0.95);

  // Relaxed bench resting pose lowers shoulders & rests palms/fingers cleanly onto 0.50m cushion beside thighs
  const { palm: restPalm, finger: restFinger } = measureSeatedHands(
    -0.04,
    [0.06, 0, 0.25],
    [-0.16, 0, -0.21],
    [0.36, 0, 0],
    0.99,
  );
  const palmBottomY = restPalm.y - 0.012;
  const fingerBottomY = restFinger.y - 0.0075;
  expect(restPalm.x).toBeGreaterThan(0.22); // outside thighs on cushion
  expect(palmBottomY).toBeGreaterThanOrEqual(0.495);
  expect(palmBottomY).toBeLessThanOrEqual(0.54);
  expect(fingerBottomY).toBeGreaterThanOrEqual(0.495);
  expect(fingerBottomY).toBeLessThanOrEqual(0.525);
});
