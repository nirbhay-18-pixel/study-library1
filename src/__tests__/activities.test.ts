import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createElement } from 'react';
import { act, createRoot, extend, type RootState } from '@react-three/fiber';
import { createSharedAssets, StudentCharacter } from '../components/Library3D';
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
import {
  BED_METRICS,
  SLEEP_BODY_TRANSFORM,
  SLEEP_JOINT_ANGLES,
  evaluateDuvetTopY,
  evaluatePillowHeight,
  getDuvetCuffGeometry,
  getDuvetGeometry,
  getPlushPillowGeometry,
  stepSleepTransition,
} from '../campus/sleepPose';
import {
  RELAX_TRANSITION_DURATION_SECONDS,
  SEATED_RELAX_POSE,
  blendRelaxEuler,
  blendRelaxScalar,
  easeRelaxTransition,
  shouldBlendRelaxTransition,
  shortestAngleDelta,
  stepRelaxTransition,
} from '../campus/relaxPose';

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
  expect(pose.seat).toBe('middle');
  expect(benchPose(plazaBench, false).action).toBe('rest');

  const seated = transform({ x: plazaBench.x, z: plazaBench.z + 1, yaw: Math.PI }, pose);
  expect(seated.seated).toBe(true);
  expect(seated.yaw).toBeCloseTo((plazaBench.turn * Math.PI) / 2, 5);
  const leftSeated = transform(
    { x: plazaBench.x, z: plazaBench.z + 1, yaw: Math.PI },
    benchPose(plazaBench, true, 'left'),
  );
  const rightSeated = transform(
    { x: plazaBench.x, z: plazaBench.z + 1, yaw: Math.PI },
    benchPose(plazaBench, true, 'right'),
  );
  expect(leftSeated.x).toBeCloseTo(seated.x - 0.78, 5);
  expect(rightSeated.x).toBeCloseTo(seated.x + 0.78, 5);
  expect(leftSeated.z).toBeCloseTo(seated.z, 5);
  expect(rightSeated.z).toBeCloseTo(seated.z, 5);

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

it('rests dining-table hands on tabletop and Relax palms flat on their matching thighs', () => {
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

  const RELAX_SHOULDER_Y = 1.06;
  const TORSO_RADIUS = 0.175;
  const TORSO_AXIS_MIN_Y = 0.16;
  const TORSO_AXIS_MAX_Y = 0.56;
  const THIGH_RADIUS = 0.066;
  const THIGH_AXIS_Y = 0.56;
  const THIGH_AXIS_Z_MIN = 0.13;
  const THIGH_AXIS_Z_MAX = 0.37;
  const THIGH_AXIS_X = 0.105;
  const UPPER_ARM_RADIUS = 0.056;
  const FOREARM_RADIUS = 0.046;
  const FINGER_RADIUS = 0.0075;
  const THUMB_RADIUS = 0.009;
  const UPPER_ARM_LENGTH = 0.24;
  const HAND_OFFSET = new THREE.Vector3(0, -0.23, 0.01);
  const MAX_ARM_REACH = UPPER_ARM_LENGTH + HAND_OFFSET.length();

  const measureTorsoGap = (torso: THREE.Group, worldPoint: THREE.Vector3) => {
    const local = torso.worldToLocal(worldPoint.clone());
    const axisY = THREE.MathUtils.clamp(local.y, TORSO_AXIS_MIN_Y, TORSO_AXIS_MAX_Y);
    const offset = local.sub(new THREE.Vector3(0, axisY, 0));
    return offset.length() - TORSO_RADIUS;
  };

  const measureThighSurfaceY = (x: number, z: number, axisX: number) => {
    const dx = x - axisX;
    const dz =
      z < THIGH_AXIS_Z_MIN
        ? z - THIGH_AXIS_Z_MIN
        : z > THIGH_AXIS_Z_MAX
        ? z - THIGH_AXIS_Z_MAX
        : 0;
    const radialSquared = dx * dx + dz * dz;
    if (radialSquared > THIGH_RADIUS * THIGH_RADIUS) return null;
    return THIGH_AXIS_Y + Math.sqrt(THIGH_RADIUS * THIGH_RADIUS - radialSquared);
  };

  const measureSegmentDistance = (
    startA: THREE.Vector3,
    endA: THREE.Vector3,
    startB: THREE.Vector3,
    endB: THREE.Vector3,
  ) => {
    const deltaA = endA.clone().sub(startA);
    const deltaB = endB.clone().sub(startB);
    const relative = startA.clone().sub(startB);
    const a = deltaA.dot(deltaA);
    const e = deltaB.dot(deltaB);
    const f = deltaB.dot(relative);
    const c = deltaA.dot(relative);
    const b = deltaA.dot(deltaB);
    const denominator = a * e - b * b;
    let s =
      denominator > 1e-12
        ? THREE.MathUtils.clamp((b * f - c * e) / denominator, 0, 1)
        : 0;
    let t = (b * s + f) / e;
    if (t < 0) {
      t = 0;
      s = THREE.MathUtils.clamp(-c / a, 0, 1);
    } else if (t > 1) {
      t = 1;
      s = THREE.MathUtils.clamp((b - c) / a, 0, 1);
    }
    const closestA = startA.clone().addScaledVector(deltaA, s);
    const closestB = startB.clone().addScaledVector(deltaB, t);
    return closestA.distanceTo(closestB);
  };

  const measureRelaxArm = (
    side: 'left' | 'right',
    armRot: readonly [number, number, number],
    forearmRot: readonly [number, number, number],
    handRot: readonly [number, number, number],
  ) => {
    const root = new THREE.Group();
    const torso = new THREE.Group();
    torso.position.set(0, 0.56, 0.08);
    torso.rotation.x = -0.04;
    const arm = new THREE.Group();
    arm.position.set(side === 'left' ? -0.205 : 0.205, RELAX_SHOULDER_Y - 0.56, 0.02);
    arm.rotation.set(...armRot);
    const forearm = new THREE.Group();
    forearm.position.set(0, -UPPER_ARM_LENGTH, 0);
    forearm.rotation.set(...forearmRot);
    const hand = new THREE.Group();
    hand.position.copy(HAND_OFFSET);
    hand.rotation.set(...handRot);
    forearm.add(hand);
    arm.add(forearm);
    torso.add(arm);
    root.add(torso);
    root.updateMatrixWorld(true);

    const world = (object: THREE.Object3D, x: number, y: number, z: number) =>
      object.localToWorld(new THREE.Vector3(x, y, z));
    const shoulder = world(arm, 0, 0, 0);
    const elbow = world(forearm, 0, 0, 0);
    const wrist = world(hand, 0, 0, 0);
    const palm = world(hand, 0, 0, 0.03);
    const palmBottomCenter = world(hand, 0, -0.012, 0.03);
    const handQuaternion = hand.getWorldQuaternion(new THREE.Quaternion());
    const forearmQuaternion = forearm.getWorldQuaternion(new THREE.Quaternion());
    const handY = new THREE.Vector3(0, 1, 0).applyQuaternion(handQuaternion);
    const handZ = new THREE.Vector3(0, 0, 1).applyQuaternion(handQuaternion);

    const thighAxisX = side === 'left' ? -THIGH_AXIS_X : THIGH_AXIS_X;
    const thighStart = new THREE.Vector3(thighAxisX, THIGH_AXIS_Y, THIGH_AXIS_Z_MIN);
    const thighEnd = new THREE.Vector3(thighAxisX, THIGH_AXIS_Y, THIGH_AXIS_Z_MAX);

    let palmFaceMinGap = Number.POSITIVE_INFINITY;
    let palmFaceMaxGap = Number.NEGATIVE_INFINITY;
    let palmOffThigh = 0;
    let palmTorsoGap = Number.POSITIVE_INFINITY;
    const samples = 40;
    for (let ix = 0; ix <= samples; ix++) {
      for (let iz = 0; iz <= samples; iz++) {
        const point = world(
          hand,
          -0.041 + (0.082 * ix) / samples,
          -0.012,
          -0.007 + (0.074 * iz) / samples,
        );
        palmTorsoGap = Math.min(palmTorsoGap, measureTorsoGap(torso, point));
        const thighSurfaceY = measureThighSurfaceY(point.x, point.z, thighAxisX);
        if (thighSurfaceY === null) {
          palmOffThigh += 1;
          continue;
        }
        const gap = point.y - thighSurfaceY;
        palmFaceMinGap = Math.min(palmFaceMinGap, gap);
        palmFaceMaxGap = Math.max(palmFaceMaxGap, gap);
      }
    }
    const centerSurfaceY = measureThighSurfaceY(
      palmBottomCenter.x,
      palmBottomCenter.z,
      thighAxisX,
    );
    const palmCenterGap =
      centerSurfaceY === null ? Number.POSITIVE_INFINITY : palmBottomCenter.y - centerSurfaceY;
    const palmTilt = Math.acos(THREE.MathUtils.clamp(handY.y, -1, 1));

    let fingerMinGap = Number.POSITIVE_INFINITY;
    let fingerMaxGap = Number.NEGATIVE_INFINITY;
    const fingerXs = [-0.027, -0.009, 0.009, 0.027];
    for (let index = 0; index < fingerXs.length; index++) {
      const fingerZ = (index - 1.5) * 0.03;
      const fingerDirection = new THREE.Vector3(-Math.sin(fingerZ), 0, Math.cos(fingerZ));
      const fingerCenter = new THREE.Vector3(fingerXs[index], -0.002, 0.072);
      const fingerLocalStart = fingerCenter.clone().addScaledVector(fingerDirection, -0.012);
      const fingerLocalEnd = fingerCenter.clone().addScaledVector(fingerDirection, 0.012);
      const fingerStart = world(hand, fingerLocalStart.x, fingerLocalStart.y, fingerLocalStart.z);
      const fingerEnd = world(hand, fingerLocalEnd.x, fingerLocalEnd.y, fingerLocalEnd.z);
      const gap =
        measureSegmentDistance(fingerStart, fingerEnd, thighStart, thighEnd) -
        FINGER_RADIUS -
        THIGH_RADIUS;
      fingerMinGap = Math.min(fingerMinGap, gap);
      fingerMaxGap = Math.max(fingerMaxGap, gap);
    }

    const thumbRotationZ = (side === 'left' ? 1 : -1) * 1.15;
    const thumbDirection = new THREE.Vector3(
      -Math.sin(thumbRotationZ),
      Math.cos(thumbRotationZ),
      0,
    );
    const thumbCenter = new THREE.Vector3(side === 'left' ? 0.048 : -0.048, 0, 0.025);
    const thumbLocalStart = thumbCenter.clone().addScaledVector(thumbDirection, -0.012);
    const thumbLocalEnd = thumbCenter.clone().addScaledVector(thumbDirection, 0.012);
    const thumbStart = world(hand, thumbLocalStart.x, thumbLocalStart.y, thumbLocalStart.z);
    const thumbEnd = world(hand, thumbLocalEnd.x, thumbLocalEnd.y, thumbLocalEnd.z);
    const thumbGap =
      measureSegmentDistance(thumbStart, thumbEnd, thighStart, thighEnd) -
      THUMB_RADIUS -
      THIGH_RADIUS;

    const sleeveStart = world(forearm, 0, -0.21, 0);
    const sleeveEnd = world(forearm, 0, -0.02, 0);
    const sleeveGap =
      measureSegmentDistance(sleeveStart, sleeveEnd, thighStart, thighEnd) -
      FOREARM_RADIUS -
      THIGH_RADIUS;

    let upperArmClearance = Number.POSITIVE_INFINITY;
    let forearmClearance = Number.POSITIVE_INFINITY;
    let forearmElbowSideClearance = Number.POSITIVE_INFINITY;
    for (let i = 1; i <= 20; i++) {
      const t = i / 20;
      if (t >= 0.25) {
        const upperPoint = shoulder.clone().lerp(elbow, t);
        upperArmClearance = Math.min(
          upperArmClearance,
          measureTorsoGap(torso, upperPoint) - UPPER_ARM_RADIUS,
        );
      }
      const forearmPoint = elbow.clone().lerp(wrist, t);
      const forearmGap = measureTorsoGap(torso, forearmPoint) - FOREARM_RADIUS;
      forearmClearance = Math.min(forearmClearance, forearmGap);
      if (t <= 0.65) {
        forearmElbowSideClearance = Math.min(forearmElbowSideClearance, forearmGap);
      }
    }
    const elbowTorsoGap = measureTorsoGap(torso, elbow);

    const upperDirection = elbow.clone().sub(shoulder).normalize();
    const forearmDirection = wrist.clone().sub(elbow).normalize();
    const elbowInterior =
      Math.PI - Math.acos(THREE.MathUtils.clamp(upperDirection.dot(forearmDirection), -1, 1));
    const wristBend = Math.acos(
      THREE.MathUtils.clamp(forearmDirection.dot(handZ), -1, 1),
    );
    const handLocalToForearm = forearmQuaternion.clone().invert().multiply(handQuaternion);
    const forearmTwistAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(handLocalToForearm);
    const forearmTwist = Math.acos(THREE.MathUtils.clamp(forearmTwistAxis.x, -1, 1));
    const reachRatio = shoulder.distanceTo(wrist) / MAX_ARM_REACH;

    return {
      side,
      shoulder,
      palm,
      palmBottomCenter,
      handY,
      handZ,
      thighAxisX,
      palmFaceMinGap,
      palmFaceMaxGap,
      palmOffThigh,
      palmCenterGap,
      palmTilt,
      palmTorsoGap,
      fingerMinGap,
      fingerMaxGap,
      thumbGap,
      sleeveGap,
      upperArmClearance,
      forearmClearance,
      forearmElbowSideClearance,
      elbowTorsoGap,
      elbowInterior,
      wristBend,
      forearmTwist,
      reachRatio,
    };
  };

  const left = measureRelaxArm(
    'left',
    SEATED_RELAX_POSE.leftArmRot,
    SEATED_RELAX_POSE.leftForearmRot,
    SEATED_RELAX_POSE.leftHandRot,
  );
  const right = measureRelaxArm(
    'right',
    SEATED_RELAX_POSE.rightArmRot,
    SEATED_RELAX_POSE.rightForearmRot,
    SEATED_RELAX_POSE.rightHandRot,
  );

  expect(SEATED_RELAX_POSE.leftArmRot).toEqual([-0.192, 0.717, 0.062]);
  expect(SEATED_RELAX_POSE.leftForearmRot).toEqual([-0.403, 0, 0]);
  expect(SEATED_RELAX_POSE.leftHandRot).toEqual([0.604, -0.277, 0.094]);
  expect(SEATED_RELAX_POSE.rightArmRot).toEqual([-0.192, -0.717, -0.062]);
  expect(SEATED_RELAX_POSE.rightForearmRot).toEqual([-0.403, 0, 0]);
  expect(SEATED_RELAX_POSE.rightHandRot).toEqual([0.604, 0.277, -0.094]);

  for (const arm of [left, right]) {
    const inwardSign = arm.side === 'left' ? 1 : -1;

    // Shoulders stay at the natural upright seated height (~1.0604m), not lowered to the old 0.99m watch height.
    expect(arm.shoulder.y).toBeGreaterThan(1.05);
    expect(arm.shoulder.y).toBeLessThan(1.07);

    // Palms rest face-down with fingers pointing forward and angled inward along the thighs.
    expect(arm.handY.y).toBeGreaterThan(0.999);
    expect(arm.palmTilt).toBeLessThan((0.5 * Math.PI) / 180);
    expect(arm.handZ.z).toBeGreaterThan(0.85);
    expect(Math.abs(arm.handZ.y)).toBeLessThan(0.01);
    expect(arm.handZ.x * inwardSign).toBeGreaterThan(0.35);

    // Full palm face stays on the matching thigh with centre contact and no penetration.
    expect(arm.palmOffThigh).toBe(0);
    expect(arm.palmFaceMinGap).toBeGreaterThanOrEqual(0);
    expect(arm.palmFaceMinGap).toBeLessThan(0.002);
    expect(arm.palmCenterGap).toBeGreaterThan(0);
    expect(arm.palmCenterGap).toBeLessThanOrEqual(0.002);
    expect(arm.palmFaceMaxGap).toBeLessThan(0.03); // rigid flat palm corners hover ~28.5mm over curved thigh
    expect(Math.abs(arm.palmBottomCenter.x - arm.thighAxisX)).toBeLessThan(0.01); // centred over matching thigh axis (~1.1mm)
    expect(arm.palmBottomCenter.z).toBeGreaterThan(THIGH_AXIS_Z_MIN);
    expect(arm.palmBottomCenter.z).toBeLessThan(THIGH_AXIS_Z_MAX);
    expect(arm.palmTorsoGap).toBeGreaterThan(0.01); // clear of torso (~13.8mm)

    // Fingers and thumb relax close to the thigh without clipping.
    expect(arm.fingerMinGap).toBeGreaterThan(0.001); // ~3.1mm measured
    expect(arm.fingerMaxGap).toBeLessThan(0.02); // ~11.4mm measured
    expect(arm.thumbGap).toBeGreaterThan(0.005); // ~13.3mm measured
    expect(arm.thumbGap).toBeLessThan(0.025);

    // Natural reach and joint limits without stretching or wrist twisting.
    expect(arm.elbowInterior).toBeGreaterThan((150 * Math.PI) / 180);
    expect(arm.elbowInterior).toBeLessThan((160 * Math.PI) / 180);
    expect(arm.reachRatio).toBeLessThan(0.98);
    expect(arm.wristBend).toBeLessThan((56 * Math.PI) / 180);
    expect(arm.forearmTwist).toBeLessThan((30 * Math.PI) / 180);

    // The 46mm-radius forearm sleeve capsule overhangs the wrist pivot by 20mm and
    // inherently intersects the 66mm-radius thigh capsule for a flat centre-contacting
    // palm. Document and bound the ~-18.6mm overlap instead of distorting proportions.
    expect(arm.sleeveGap).toBeGreaterThan(-0.022);
    expect(arm.sleeveGap).toBeLessThan(0);

    // Inherent arm/torso capsule baselines stay bounded; the elbow itself clears the torso.
    expect(arm.upperArmClearance).toBeGreaterThan(-0.035);
    expect(arm.forearmClearance).toBeGreaterThan(-0.035);
    expect(arm.forearmElbowSideClearance).toBeGreaterThan(-0.035);
    expect(arm.elbowTorsoGap).toBeGreaterThan(0.02);
  }

  // Independent side checks verify the left and right arms rest on their matching thighs.
  expect(left.palmBottomCenter.x).toBeLessThan(left.thighAxisX);
  expect(right.palmBottomCenter.x).toBeGreaterThan(right.thighAxisX);
  expect(left.handZ.x).toBeGreaterThan(0);
  expect(right.handZ.x).toBeLessThan(0);
});

it('eases Relax arm transitions with shortest Euler angles only for read, rest and standing', () => {
  expect(shortestAngleDelta(3, -3)).toBeCloseTo(2 * Math.PI - 6, 6);
  expect(shortestAngleDelta(-3, 3)).toBeCloseTo(6 - 2 * Math.PI, 6);
  expect(shortestAngleDelta(0.2, -0.1)).toBeCloseTo(-0.3, 6);

  expect(easeRelaxTransition(-1)).toBe(0);
  expect(easeRelaxTransition(0)).toBe(0);
  expect(easeRelaxTransition(0.5)).toBeCloseTo(0.5, 6);
  expect(easeRelaxTransition(1)).toBe(1);
  expect(easeRelaxTransition(2)).toBe(1);

  expect(stepRelaxTransition(0, -0.016)).toBe(0);
  expect(stepRelaxTransition(0, 0)).toBe(0);
  expect(stepRelaxTransition(0, Number.NaN)).toBe(0);
  expect(stepRelaxTransition(0, Number.POSITIVE_INFINITY)).toBe(0);
  expect(stepRelaxTransition(0, 0.016)).toBeCloseTo(
    0.016 / RELAX_TRANSITION_DURATION_SECONDS,
    6,
  );
  expect(stepRelaxTransition(1, 0.016)).toBe(1);
  expect(stepRelaxTransition(0, 5)).toBe(1);

  let progress = 0;
  for (let i = 0; i < 40; i++) {
    const next = stepRelaxTransition(progress, 0.016);
    expect(next).toBeGreaterThanOrEqual(progress);
    progress = next;
  }
  expect(progress).toBe(1);

  // Reading -> Relax blends from the existing book-holding arm angles toward the thigh-rest pose.
  const readRightArm = [-0.46, -0.16, -0.14] as const;
  const start = blendRelaxEuler(readRightArm, SEATED_RELAX_POSE.rightArmRot, 0);
  expect(start[0]).toBeCloseTo(readRightArm[0], 6);
  expect(start[1]).toBeCloseTo(readRightArm[1], 6);
  expect(start[2]).toBeCloseTo(readRightArm[2], 6);
  const midpoint = blendRelaxEuler(readRightArm, SEATED_RELAX_POSE.rightArmRot, 0.5);
  expect(midpoint[0]).toBeCloseTo((readRightArm[0] + SEATED_RELAX_POSE.rightArmRot[0]) / 2, 6);
  expect(midpoint[1]).toBeCloseTo((readRightArm[1] + SEATED_RELAX_POSE.rightArmRot[1]) / 2, 6);
  expect(midpoint[2]).toBeCloseTo((readRightArm[2] + SEATED_RELAX_POSE.rightArmRot[2]) / 2, 6);
  const end = blendRelaxEuler(readRightArm, SEATED_RELAX_POSE.rightArmRot, 1);
  expect(end[0]).toBeCloseTo(SEATED_RELAX_POSE.rightArmRot[0], 6);
  expect(end[1]).toBeCloseTo(SEATED_RELAX_POSE.rightArmRot[1], 6);
  expect(end[2]).toBeCloseTo(SEATED_RELAX_POSE.rightArmRot[2], 6);

  // Shortest-angle blend crosses ±PI instead of unwinding the long way around.
  const wrappedFrom = [3, 0, 0] as const;
  const wrappedTo = [-3, 0.4, 0] as const;
  const wrappedMid = blendRelaxEuler(wrappedFrom, wrappedTo, 0.5);
  expect(wrappedMid[0]).toBeGreaterThan(3);
  expect(Math.abs(shortestAngleDelta(wrappedMid[0], wrappedTo[0]))).toBeLessThan(Math.PI);
  const wrappedEnd = blendRelaxEuler(wrappedFrom, wrappedTo, 1);
  expect(Math.abs(shortestAngleDelta(wrappedEnd[0], wrappedTo[0]))).toBeLessThan(1e-9);
  expect(wrappedEnd[1]).toBeCloseTo(wrappedTo[1], 6);

  // Full-body Relax blends: shoulder world height (read/rest/standing), torso lean, and head orientation.
  expect(blendRelaxScalar(1.13, 1.06, 0)).toBeCloseTo(1.13, 6);
  expect(blendRelaxScalar(1.13, 1.06, 0.5)).toBeCloseTo(1.095, 6);
  expect(blendRelaxScalar(1.13, 1.06, 1)).toBeCloseTo(1.06, 6);
  expect(blendRelaxScalar(1.26, 1.06, 0.5)).toBeCloseTo(1.16, 6);
  expect(blendRelaxScalar(1.26, 1.06, -0.5)).toBeCloseTo(1.26, 6);
  expect(blendRelaxScalar(1.26, 1.06, 1.5)).toBeCloseTo(1.06, 6);
  expect(blendRelaxScalar(Number.NaN, 1.06, 0.5)).toBe(1.06);

  const torsoMid = blendRelaxEuler([0.05, 0, 0], [-0.04, 0, 0], 0.5);
  expect(torsoMid[0]).toBeCloseTo(0.005, 6);
  const headMid = blendRelaxEuler([0.2, 0, 0], [-0.08, 0, 0], 0.5);
  expect(headMid[0]).toBeCloseTo(0.06, 6);

  const context = (activity: string | undefined, seated: boolean) => ({ activity, seated });
  expect(shouldBlendRelaxTransition(context('read', true), context('rest', true))).toBe(true);
  expect(shouldBlendRelaxTransition(context('rest', true), context('read', true))).toBe(true);
  expect(shouldBlendRelaxTransition(context('read', true), context(undefined, false))).toBe(true);
  expect(shouldBlendRelaxTransition(context('rest', true), context(undefined, false))).toBe(true);
  expect(shouldBlendRelaxTransition(context(undefined, false), context('read', true))).toBe(true);
  expect(shouldBlendRelaxTransition(context(undefined, false), context('rest', true))).toBe(true);
  expect(shouldBlendRelaxTransition(context('rest', true), context('rest', true))).toBe(false);
  expect(shouldBlendRelaxTransition(context('read', true), context('read', true))).toBe(false);
  expect(shouldBlendRelaxTransition(context(undefined, false), context(undefined, false))).toBe(false);

  for (const activity of ['sleep', 'eat', 'sit', 'study', 'watch', 'phone', 'play'] as const) {
    expect(shouldBlendRelaxTransition(context('read', true), context(activity, true))).toBe(false);
    expect(shouldBlendRelaxTransition(context('rest', true), context(activity, true))).toBe(false);
    expect(shouldBlendRelaxTransition(context(activity, true), context('read', true))).toBe(false);
    expect(shouldBlendRelaxTransition(context(activity, true), context('rest', true))).toBe(false);
    expect(shouldBlendRelaxTransition(context(activity, false), context(undefined, false))).toBe(false);
  }
});

it('blends rendered shoulders and arm rotations continuously across a reversed Relax transition', async () => {
  // Run the real frame callbacks and JSX commits with an inert drawing surface.
  const canvas = { getContext: () => null } as unknown as HTMLCanvasElement;
  vi.stubGlobal('document', { createElement: () => canvas });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend(THREE);
  const assets = createSharedAssets();
  let state: RootState;
  const root = createRoot(canvas).configure({
    frameloop: 'never', onCreated: (rootState) => { state = rootState; },
    size: { width: 1, height: 1, top: 0, left: 0 },
    gl: () => ({ render() {}, setPixelRatio() {}, setSize() {} }),
  });
  const pose = async (activity?: string) => {
    await act(async () => {
      root.render(createElement(StudentCharacter, { assets, color: 'blue', seated: !!activity, activity }));
    });
  };
  try {
    await pose('read');
    const arm = state!.scene.getObjectByProperty('geometry', assets.upperArmGeo)!.parent!;
    const head = state!.scene.getObjectByProperty('geometry', assets.headGeo)!.parent!;
    const height = () => arm.getWorldPosition(new THREE.Vector3()).y;
    const frame = (time: number) => state.advance(time, false);
    frame(0);
    const readY = height();
    const restY = 0.56 + Math.cos(-0.04) * (1.06 - 0.56) - Math.sin(-0.04) * 0.02;
    const readArm = arm.rotation.x;
    await pose('rest');
    frame(0);
    expect(height()).toBeCloseTo(readY, 10);
    frame(0.08);
    const restHead = -0.08 + 0.03 * Math.sin(0.32);
    expect(head.rotation.x).toBeCloseTo(0.2 + (restHead - 0.2) * easeRelaxTransition(0.25), 10);
    frame(0.16);
    expect(head.rotation.x).toBeCloseTo((0.2 + restHead) / 2, 10);
    const midY = (readY + restY) / 2;
    expect(height()).toBeCloseTo(midY, 10);
    const midArm = (readArm + SEATED_RELAX_POSE.leftArmRot[0]) / 2;
    expect(arm.rotation.x).toBeCloseTo(midArm, 10);

    await pose();
    frame(0.16);
    expect(height()).toBeCloseTo(midY, 10);
    expect(arm.rotation.x).toBeCloseTo(midArm, 10);
    frame(0.32);
    expect(height()).toBeCloseTo((midY + 1.26) / 2, 10);
    frame(0.48);
    expect(height()).toBeCloseTo(1.26, 10);
    expect(arm.rotation.x).toBeCloseTo(0.03, 10);
    expect(head.rotation.x).toBeCloseTo(Math.sin(0.48 * 0.6) * 0.02, 10);
    expect(arm.parent!.rotation.x).toBeCloseTo(0, 10);
    frame(0.50);
    expect(height()).toBeCloseTo(1.26, 10);
  } finally {
    await act(async () => root.unmount());
    assets.dispose();
    vi.unstubAllGlobals();
  }
});

it('aligns a relaxed side-sleeping character under a smooth, fully covering duvet', () => {
  const bed = new THREE.Group();
  const tilt = new THREE.Group();
  tilt.position.set(
    SLEEP_BODY_TRANSFORM.offsetX,
    SLEEP_BODY_TRANSFORM.offsetY,
    SLEEP_BODY_TRANSFORM.offsetZ,
  );
  tilt.rotation.x = SLEEP_BODY_TRANSFORM.tiltX;
  const spin = new THREE.Group();
  spin.rotation.y = SLEEP_BODY_TRANSFORM.sideYaw;

  const torso = new THREE.Group();
  torso.rotation.set(...SLEEP_JOINT_ANGLES.torsoRot);

  const head = new THREE.Group();
  head.position.set(0, 1.54, 0);
  head.rotation.set(...SLEEP_JOINT_ANGLES.headRot);
  const nose = new THREE.Object3D();
  nose.position.set(0, -0.022, 0.158);
  head.add(nose);
  torso.add(head);

  const capsuleSamples = (
    center: readonly [number, number, number],
    radius: number,
    length: number,
  ) => {
    const points: THREE.Vector3[] = [];
    const half = length / 2;
    for (let iy = -4; iy <= 4; iy++) {
      for (let ia = 0; ia < 12; ia++) {
        const angle = (ia / 12) * Math.PI * 2;
        points.push(
          new THREE.Vector3(
            center[0] + Math.cos(angle) * radius,
            center[1] + (iy / 4) * half,
            center[2] + Math.sin(angle) * radius,
          ),
        );
      }
    }
    for (const sign of [-1, 1]) {
      for (let ip = 1; ip <= 4; ip++) {
        const theta = (ip / 4) * (Math.PI / 2);
        const ring = Math.sin(theta) * radius;
        for (let ia = 0; ia < 12; ia++) {
          const angle = (ia / 12) * Math.PI * 2;
          points.push(
            new THREE.Vector3(
              center[0] + Math.cos(angle) * ring,
              center[1] + sign * (half + Math.cos(theta) * radius),
              center[2] + Math.sin(angle) * ring,
            ),
          );
        }
      }
    }
    return points;
  };
  const boxSamples = (
    center: readonly [number, number, number],
    size: readonly [number, number, number],
  ) => {
    const points: THREE.Vector3[] = [];
    for (let ix = 0; ix <= 2; ix++) {
      for (let iy = 0; iy <= 2; iy++) {
        for (let iz = 0; iz <= 2; iz++) {
          points.push(
            new THREE.Vector3(
              center[0] + (ix / 2 - 0.5) * size[0],
              center[1] + (iy / 2 - 0.5) * size[1],
              center[2] + (iz / 2 - 0.5) * size[2],
            ),
          );
        }
      }
    }
    return points;
  };

  const bodySamples: { name: string; group: THREE.Object3D; points: THREE.Vector3[] }[] = [];
  const addBodyPart = (name: string, group: THREE.Object3D, points: THREE.Vector3[]) =>
    bodySamples.push({ name, group, points });

  addBodyPart('torso', torso, capsuleSamples([0, 1.01, 0], 0.175, 0.4));

  const makeArm = (
    side: 'left' | 'right',
    armRot: readonly [number, number, number],
    forearmRot: readonly [number, number, number],
    handRot: readonly [number, number, number],
  ) => {
    const arm = new THREE.Group();
    arm.position.set(side === 'left' ? -0.205 : 0.205, 1.26, 0.02);
    arm.rotation.set(...armRot);
    const forearm = new THREE.Group();
    forearm.position.set(0, -0.24, 0);
    forearm.rotation.set(...forearmRot);
    const hand = new THREE.Group();
    hand.position.set(0, -0.23, 0.01);
    hand.rotation.set(...handRot);
    forearm.add(hand);
    arm.add(forearm);
    torso.add(arm);
    addBodyPart(`${side} upperArm`, arm, capsuleSamples([0, -0.125, 0], 0.056, 0.2));
    addBodyPart(`${side} forearm`, forearm, capsuleSamples([0, -0.115, 0], 0.046, 0.19));
    addBodyPart(`${side} palm`, hand, boxSamples([0, 0, 0.03], [0.082, 0.024, 0.074]));
    addBodyPart(`${side} fingers`, hand, boxSamples([0, -0.002, 0.072], [0.07, 0.015, 0.04]));
    addBodyPart(
      `${side} thumb`,
      hand,
      boxSamples(
        [side === 'left' ? 0.048 : -0.048, 0, 0.025],
        [0.03, 0.018, 0.03],
      ),
    );
    return { arm, forearm, hand };
  };
  const leftArmRig = makeArm(
    'left',
    SLEEP_JOINT_ANGLES.leftArmRot,
    SLEEP_JOINT_ANGLES.leftForearmRot,
    SLEEP_JOINT_ANGLES.leftHandRot,
  );
  const rightArmRig = makeArm(
    'right',
    SLEEP_JOINT_ANGLES.rightArmRot,
    SLEEP_JOINT_ANGLES.rightForearmRot,
    SLEEP_JOINT_ANGLES.rightHandRot,
  );

  const makeLeg = (
    x: number,
    legRot: readonly [number, number, number],
    kneeRot: readonly [number, number, number],
  ) => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.72, 0);
    leg.rotation.set(...legRot);
    const knee = new THREE.Group();
    knee.position.set(0, -0.35, 0);
    knee.rotation.set(...kneeRot);
    const foot = new THREE.Object3D();
    foot.position.set(0, -0.325, 0.09);
    knee.add(foot);
    leg.add(knee);
    spin.add(leg);
    addBodyPart('thigh', leg, capsuleSamples([0, -0.17, 0], 0.066, 0.24));
    addBodyPart('shin', knee, capsuleSamples([0, -0.16, 0], 0.056, 0.21));
    addBodyPart('shoe', knee, boxSamples([0, -0.325, 0.09], [0.14, 0.09, 0.23]));
    return { leg, knee, foot };
  };

  const left = makeLeg(-0.105, SLEEP_JOINT_ANGLES.leftLegRot, SLEEP_JOINT_ANGLES.leftKneeRot);
  const right = makeLeg(0.105, SLEEP_JOINT_ANGLES.rightLegRot, SLEEP_JOINT_ANGLES.rightKneeRot);

  spin.add(torso);
  tilt.add(spin);
  bed.add(tilt);
  bed.updateMatrixWorld(true);

  const headPos = new THREE.Vector3();
  const nosePos = new THREE.Vector3();
  const lHandPos = new THREE.Vector3();
  const rHandPos = new THREE.Vector3();
  const lKneePos = new THREE.Vector3();
  const rKneePos = new THREE.Vector3();
  const lFootPos = new THREE.Vector3();
  const rFootPos = new THREE.Vector3();

  head.getWorldPosition(headPos);
  nose.getWorldPosition(nosePos);
  leftArmRig.hand.getWorldPosition(lHandPos);
  rightArmRig.hand.getWorldPosition(rHandPos);
  left.knee.getWorldPosition(lKneePos);
  right.knee.getWorldPosition(rKneePos);
  left.foot.getWorldPosition(lFootPos);
  right.foot.getWorldPosition(rFootPos);

  // Head rests cleanly on the pillow with the face/head uncovered and clear of the duvet edge
  expect(headPos.z).toBeGreaterThan(BED_METRICS.headboardInnerZ + 0.16);
  expect(Math.abs(headPos.z - BED_METRICS.pillowCenterZ)).toBeLessThan(BED_METRICS.pillowDepth / 2);
  expect(headPos.y - 0.16).toBeGreaterThanOrEqual(BED_METRICS.mattressTopY - 0.005);
  expect(nosePos.x).toBeGreaterThan(headPos.x + 0.06);
  expect(nosePos.y).toBeGreaterThan(0.88);
  expect(headPos.z).toBeLessThan(BED_METRICS.occupiedDuvetStartZ - 0.1);
  expect(nosePos.z).toBeLessThan(BED_METRICS.occupiedDuvetStartZ - 0.08);
  expect(evaluatePillowHeight(0, 0)).toBeGreaterThan(0.05);

  // Only a tiny back-of-head sliver overlaps the duvet edge; the rest of the head/face stays visible
  const headSphere: THREE.Vector3[] = [];
  const headSampleCount = 200;
  for (let i = 0; i < headSampleCount; i++) {
    // Area-uniform Fibonacci sphere samples centered on the head
    const y = 1 - (2 * (i + 0.5)) / headSampleCount;
    const radiusRing = Math.sqrt(1 - y * y);
    const theta = i * Math.PI * (3 - Math.sqrt(5));
    headSphere.push(
      new THREE.Vector3(Math.cos(theta) * radiusRing, y, Math.sin(theta) * radiusRing).multiplyScalar(0.16),
    );
  }
  const headWorld = headSphere.map((p) => head.localToWorld(p.clone()));
  const visibleHeadPoints = headWorld.filter(
    (p) => p.z < BED_METRICS.occupiedDuvetStartZ,
  );
  expect(visibleHeadPoints.length / headWorld.length).toBeGreaterThan(0.9);
  for (const pt of headWorld) {
    if (pt.z >= BED_METRICS.occupiedDuvetStartZ) {
      expect(evaluateDuvetTopY(pt.x, pt.z, true) - pt.y).toBeGreaterThan(0.03);
    }
  }

  // Relaxed, nearly straight limbs with flat aligned palms (no folded pose)
  for (const knee of [SLEEP_JOINT_ANGLES.leftKneeRot, SLEEP_JOINT_ANGLES.rightKneeRot]) {
    expect(knee[0]).toBeGreaterThan(0.02);
    expect(knee[0]).toBeLessThan(0.2);
  }
  for (const leg of [SLEEP_JOINT_ANGLES.leftLegRot, SLEEP_JOINT_ANGLES.rightLegRot]) {
    expect(Math.abs(leg[0])).toBeLessThan(0.15);
  }
  expect(Math.abs(SLEEP_JOINT_ANGLES.leftForearmRot[0])).toBeLessThan(0.3);
  expect(Math.abs(SLEEP_JOINT_ANGLES.rightForearmRot[0])).toBeLessThan(0.3);
  expect(Math.abs(SLEEP_JOINT_ANGLES.leftHandRot[0] - Math.PI / 2)).toBeLessThan(0.2);
  expect(Math.abs(SLEEP_JOINT_ANGLES.rightHandRot[0] - Math.PI / 2)).toBeLessThan(0.2);

  // Palms lie flat and fingers continue straight along each forearm instead of folding/twisting
  for (const [label, rig] of [
    ['left', leftArmRig],
    ['right', rightArmRig],
  ] as const) {
    const forearmDir = new THREE.Vector3(0, -1, 0).transformDirection(rig.forearm.matrixWorld);
    const fingerDir = new THREE.Vector3(0, 0, 1).transformDirection(rig.hand.matrixWorld);
    const palmNormal = new THREE.Vector3(0, 1, 0).transformDirection(rig.hand.matrixWorld);
    expect(fingerDir.dot(forearmDir), `${label} fingers align with forearm`).toBeGreaterThan(0.95);
    expect(Math.abs(palmNormal.dot(forearmDir)), `${label} palm is not edge-on`).toBeLessThan(0.15);
  }

  // Both hands sit fully inside the blanket footprint and under its surface
  for (const [label, pt] of [
    ['left hand', lHandPos],
    ['right hand', rHandPos],
  ] as const) {
    expect(pt.z, label).toBeGreaterThan(BED_METRICS.occupiedDuvetStartZ + 0.1);
    expect(Math.abs(pt.x), label).toBeLessThan(BED_METRICS.duvetHalfWidth - 0.2);
    expect(pt.y, label).toBeGreaterThanOrEqual(BED_METRICS.mattressTopY - 0.01);
    expect(evaluateDuvetTopY(pt.x, pt.z, true) - pt.y, label).toBeGreaterThan(0.05);
  }

  // Every torso, arm, hand, leg and shoe surface remains under the duvet with margin
  const assertBodyCovered = (context: string) => {
    for (const { name, group, points } of bodySamples) {
      for (const local of points) {
        const pt = group.localToWorld(local.clone());
        const top = evaluateDuvetTopY(pt.x, pt.z, true);
        expect(Math.abs(pt.x), `${name} ${context} x out of duvet`).toBeLessThan(
          BED_METRICS.duvetHalfWidth - 0.02,
        );
        expect(pt.z, `${name} ${context} z before duvet head edge`).toBeGreaterThanOrEqual(
          BED_METRICS.occupiedDuvetStartZ,
        );
        expect(pt.z, `${name} ${context} z past duvet foot`).toBeLessThan(
          BED_METRICS.duvetEndZ - 0.05,
        );
        // The plush mattress compresses slightly under the lower shoulder, even more at full breath
        expect(pt.y, `${name} ${context} sunk too far into mattress`).toBeGreaterThanOrEqual(
          BED_METRICS.mattressTopY - 0.05,
        );
        expect(
          top - pt.y,
          `${name} ${context} pokes through duvet at ${pt.toArray().join(', ')}`,
        ).toBeGreaterThan(0.02);
      }
    }
  };
  assertBodyCovered('at rest');

  // Peak breathing expansion (same transform as StudentCharacter): torso widens/deepens, left arm shifts,
  // head tilts slightly. Evaluating the unscaled duvet is the conservative case (render scales it up).
  torso.scale.set(1 + 0.024, 1, 1 + 0.045);
  leftArmRig.arm.rotation.set(
    SLEEP_JOINT_ANGLES.leftArmRot[0] - 0.022,
    SLEEP_JOINT_ANGLES.leftArmRot[1],
    SLEEP_JOINT_ANGLES.leftArmRot[2] + 0.014,
  );
  head.rotation.set(
    SLEEP_JOINT_ANGLES.headRot[0] + 0.014,
    SLEEP_JOINT_ANGLES.headRot[1],
    SLEEP_JOINT_ANGLES.headRot[2],
  );
  bed.updateMatrixWorld(true);
  assertBodyCovered('at peak breath');
  const breathHead = headSphere.map((p) => head.localToWorld(p.clone()));
  expect(breathHead.filter((p) => p.z < BED_METRICS.occupiedDuvetStartZ).length).toBeGreaterThan(
    breathHead.length * 0.9,
  );
  for (const pt of breathHead) {
    if (pt.z >= BED_METRICS.occupiedDuvetStartZ) {
      expect(evaluateDuvetTopY(pt.x, pt.z, true) - pt.y).toBeGreaterThan(0.03);
    }
  }

  // Occupied duvet is one smooth, localized, continuous surface: no plateau, wall, notch or lumpy steps
  const step = 0.01;
  const nx = Math.round((BED_METRICS.duvetHalfWidth * 2) / step);
  const nz = Math.round(
    (BED_METRICS.duvetEndZ - BED_METRICS.occupiedDuvetStartZ) / step,
  );
  const duvetGrid: number[][] = [];
  let peakTop = -Infinity;
  for (let iz = 0; iz <= nz; iz++) {
    const z = BED_METRICS.occupiedDuvetStartZ + iz * step;
    const row: number[] = [];
    for (let ix = 0; ix <= nx; ix++) {
      const x = -BED_METRICS.duvetHalfWidth + ix * step;
      const top = evaluateDuvetTopY(x, z, true);
      expect(Number.isFinite(top)).toBe(true);
      expect(top).toBeGreaterThanOrEqual(BED_METRICS.mattressTopY - 0.05);
      expect(top).toBeLessThan(1.25);
      peakTop = Math.max(peakTop, top);
      row.push(top);
    }
    duvetGrid.push(row);
  }
  expect(peakTop - BED_METRICS.mattressTopY).toBeGreaterThan(0.42);
  expect(peakTop - BED_METRICS.mattressTopY).toBeLessThan(0.55);

  let maxDx = 0;
  let maxDdx = 0;
  let maxDz = 0;
  let maxDdz = 0;
  for (let iz = 0; iz <= nz; iz++) {
    for (let ix = 0; ix <= nx; ix++) {
      if (ix > 0) {
        maxDx = Math.max(maxDx, Math.abs(duvetGrid[iz][ix] - duvetGrid[iz][ix - 1]));
      }
      if (ix > 0 && ix < nx) {
        maxDdx = Math.max(
          maxDdx,
          Math.abs(duvetGrid[iz][ix + 1] - 2 * duvetGrid[iz][ix] + duvetGrid[iz][ix - 1]),
        );
      }
      if (iz > 0) {
        maxDz = Math.max(maxDz, Math.abs(duvetGrid[iz][ix] - duvetGrid[iz - 1][ix]));
      }
      if (iz > 0 && iz < nz) {
        maxDdz = Math.max(
          maxDdz,
          Math.abs(duvetGrid[iz + 1][ix] - 2 * duvetGrid[iz][ix] + duvetGrid[iz - 1][ix]),
        );
      }
    }
  }
  expect(maxDx).toBeLessThan(0.03); // gentle lateral slope per cm
  expect(maxDz).toBeLessThan(0.05); // gentle longitudinal slope per cm (incl. foot fall)
  expect(maxDdx).toBeLessThan(0.012); // no lateral creases/walls
  expect(maxDdz).toBeLessThan(0.02); // no longitudinal steps/notches

  // The mound is localized over the sleeper instead of a full-width loaf/plateau
  for (let z = BED_METRICS.occupiedDuvetStartZ + 0.02; z <= 0.86; z += 0.04) {
    let crest = -Infinity;
    for (let ix = 0; ix <= nx; ix++) {
      crest = Math.max(crest, duvetGrid[Math.round((z - BED_METRICS.occupiedDuvetStartZ) / step)][ix]);
    }
    const flankDrop =
      crest -
      Math.max(evaluateDuvetTopY(-0.6, z, true), evaluateDuvetTopY(0.6, z, true));
    expect(flankDrop, `localized body mound at z=${z.toFixed(2)}`).toBeGreaterThan(0.2);
    let crownCount = 0;
    let total = 0;
    for (let x = -0.7; x <= 0.7 + 1e-9; x += 0.02) {
      total++;
      if (evaluateDuvetTopY(x, z, true) > crest - 0.05) crownCount++;
    }
    expect(crownCount / total, `no wide flat crown at z=${z.toFixed(2)}`).toBeLessThan(0.4);
  }
  for (const z of [-0.4, -0.2, 0, 0.2, 0.4, 0.6]) {
    const left = evaluateDuvetTopY(-0.65, z, true);
    const right = evaluateDuvetTopY(0.65, z, true);
    expect(left - BED_METRICS.mattressTopY).toBeLessThan(0.12);
    expect(right - BED_METRICS.mattressTopY).toBeLessThan(0.12);
    expect(Math.abs(left - right)).toBeLessThan(0.02);
  }

  // Flat unoccupied bedding keeps its existing subtle shape; occupied & unoccupied geometry stay valid
  for (const geo of [getDuvetGeometry(true), getDuvetCuffGeometry(true), getDuvetGeometry(false)]) {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
    expect(pos.count).toBeGreaterThan(100);
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getX(i))).toBe(true);
      expect(Number.isFinite(pos.getY(i))).toBe(true);
      expect(Number.isFinite(pos.getZ(i))).toBe(true);
    }
    expect(nor.count).toBe(pos.count);
    for (let i = 0; i < nor.count; i++) {
      expect(Number.isFinite(nor.getX(i))).toBe(true);
      expect(Number.isFinite(nor.getY(i))).toBe(true);
      expect(Number.isFinite(nor.getZ(i))).toBe(true);
      expect(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i))).toBeGreaterThan(0.5);
    }
  }
  for (const geo of [getPlushPillowGeometry(), getDuvetCuffGeometry(false)]) {
    expect(geo.getAttribute('position').count).toBeGreaterThan(100);
    expect(geo.getAttribute('normal').count).toBe(geo.getAttribute('position').count);
  }
  expect(evaluateDuvetTopY(0, 0.25, true)).toBeGreaterThan(evaluateDuvetTopY(0, 0.25, false) + 0.15);

  // Enter & wake sleep transitions blend smoothly between 0 (standing) and 1 (asleep)
  let blend = 0;
  for (let i = 0; i < 30; i++) blend = stepSleepTransition(blend, true, 0.016);
  expect(blend).toBe(1);
  for (let i = 0; i < 30; i++) blend = stepSleepTransition(blend, false, 0.016);
  expect(blend).toBe(0);
});
