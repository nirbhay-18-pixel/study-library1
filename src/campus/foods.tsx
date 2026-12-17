import { memo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export type FoodCategory = 'fruits' | 'meals' | 'snacks' | 'drinks';
export type ServingStyle = 'plate' | 'bowl' | 'glass' | 'handheld';
export type EatingStyle = 'bite' | 'utensil' | 'sip';

export interface FoodConfig {
  id: string;
  name: string;
  category: FoodCategory;
  dimensions: [number, number, number];
  servingSetup: ServingStyle;
  eatingStyle: EatingStyle;
  bitesTotal: number;
  biteDurationMs: number;
  color: string;
  accentColor: string;
  leafColor?: string;
}

export const FOOD_CATEGORIES: Array<{ id: FoodCategory; label: string }> = [
  { id: 'fruits', label: 'Fruits' },
  { id: 'meals', label: 'Meals' },
  { id: 'snacks', label: 'Snacks' },
  { id: 'drinks', label: 'Drinks' },
];

export const FOOD_CATALOG: FoodConfig[] = [
  // FRUITS (16 distinct models)
  { id: 'Mango', name: 'Mango', category: 'fruits', dimensions: [0.09, 0.11, 0.08], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 5, biteDurationMs: 2800, color: '#f59e0b', accentColor: '#fb7185', leafColor: '#22c55e' },
  { id: 'Apple', name: 'Apple', category: 'fruits', dimensions: [0.09, 0.09, 0.09], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 5, biteDurationMs: 2700, color: '#dc2626', accentColor: '#fca5a5', leafColor: '#22c55e' },
  { id: 'Grapes', name: 'Grapes', category: 'fruits', dimensions: [0.09, 0.10, 0.09], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 6, biteDurationMs: 2500, color: '#7e22ce', accentColor: '#a855f7', leafColor: '#4ade80' },
  { id: 'Guava', name: 'Guava', category: 'fruits', dimensions: [0.09, 0.10, 0.09], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 5, biteDurationMs: 2800, color: '#84cc16', accentColor: '#f472b6', leafColor: '#4d7c0f' },
  { id: 'Banana', name: 'Banana', category: 'fruits', dimensions: [0.13, 0.07, 0.05], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 4, biteDurationMs: 2600, color: '#facc15', accentColor: '#713f12' },
  { id: 'Orange', name: 'Orange', category: 'fruits', dimensions: [0.09, 0.09, 0.09], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 5, biteDurationMs: 2700, color: '#ea580c', accentColor: '#fed7aa', leafColor: '#16a34a' },
  { id: 'Watermelon', name: 'Watermelon', category: 'fruits', dimensions: [0.12, 0.09, 0.07], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 5, biteDurationMs: 2800, color: '#e11d48', accentColor: '#15803d' },
  { id: 'Pineapple', name: 'Pineapple', category: 'fruits', dimensions: [0.09, 0.14, 0.09], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 6, biteDurationMs: 2900, color: '#ca8a04', accentColor: '#16a34a' },
  { id: 'Papaya', name: 'Papaya', category: 'fruits', dimensions: [0.12, 0.09, 0.08], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 5, biteDurationMs: 2800, color: '#f97316', accentColor: '#fbbf24', leafColor: '#16a34a' },
  { id: 'Strawberry', name: 'Strawberry', category: 'fruits', dimensions: [0.08, 0.09, 0.08], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 4, biteDurationMs: 2400, color: '#ef4444', accentColor: '#fde047', leafColor: '#22c55e' },
  { id: 'Pomegranate', name: 'Pomegranate', category: 'fruits', dimensions: [0.09, 0.10, 0.09], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 5, biteDurationMs: 2800, color: '#be123c', accentColor: '#fda4af' },
  { id: 'Pear', name: 'Pear', category: 'fruits', dimensions: [0.08, 0.11, 0.08], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 5, biteDurationMs: 2700, color: '#a3e635', accentColor: '#fef08a', leafColor: '#65a30d' },
  { id: 'Peach', name: 'Peach', category: 'fruits', dimensions: [0.09, 0.09, 0.09], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 4, biteDurationMs: 2600, color: '#fb7185', accentColor: '#fdba74', leafColor: '#22c55e' },
  { id: 'Kiwi', name: 'Kiwi', category: 'fruits', dimensions: [0.08, 0.09, 0.08], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 4, biteDurationMs: 2600, color: '#92400e', accentColor: '#84cc16' },
  { id: 'Coconut', name: 'Coconut', category: 'fruits', dimensions: [0.10, 0.10, 0.10], servingSetup: 'bowl', eatingStyle: 'sip', bitesTotal: 5, biteDurationMs: 2700, color: '#78350f', accentColor: '#f8fafc' },
  { id: 'Cherry', name: 'Cherry', category: 'fruits', dimensions: [0.09, 0.10, 0.07], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 4, biteDurationMs: 2400, color: '#be123c', accentColor: '#e11d48', leafColor: '#15803d' },

  // MEALS (8 distinct models)
  { id: 'Rice bowl', name: 'Rice bowl', category: 'meals', dimensions: [0.14, 0.09, 0.14], servingSetup: 'bowl', eatingStyle: 'utensil', bitesTotal: 6, biteDurationMs: 2900, color: '#f8fafc', accentColor: '#f97316' },
  { id: 'Sandwich', name: 'Sandwich', category: 'meals', dimensions: [0.12, 0.07, 0.11], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 5, biteDurationMs: 2800, color: '#d97706', accentColor: '#4ade80' },
  { id: 'Burger', name: 'Burger', category: 'meals', dimensions: [0.12, 0.09, 0.12], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 6, biteDurationMs: 2900, color: '#b45309', accentColor: '#7c2d12' },
  { id: 'Pizza', name: 'Pizza', category: 'meals', dimensions: [0.14, 0.04, 0.14], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 5, biteDurationMs: 2800, color: '#facc15', accentColor: '#dc2626' },
  { id: 'Noodles', name: 'Noodles', category: 'meals', dimensions: [0.14, 0.09, 0.14], servingSetup: 'bowl', eatingStyle: 'utensil', bitesTotal: 6, biteDurationMs: 2900, color: '#fde047', accentColor: '#f97316' },
  { id: 'Pasta', name: 'Pasta', category: 'meals', dimensions: [0.14, 0.06, 0.14], servingSetup: 'plate', eatingStyle: 'utensil', bitesTotal: 6, biteDurationMs: 2900, color: '#fef08a', accentColor: '#dc2626' },
  { id: 'Salad', name: 'Salad', category: 'meals', dimensions: [0.14, 0.08, 0.14], servingSetup: 'bowl', eatingStyle: 'utensil', bitesTotal: 5, biteDurationMs: 2700, color: '#22c55e', accentColor: '#ef4444' },
  { id: 'Rice ball', name: 'Rice ball', category: 'meals', dimensions: [0.10, 0.09, 0.07], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 4, biteDurationMs: 2600, color: '#f8fafc', accentColor: '#14532d' },

  // SNACKS (6 distinct models)
  { id: 'Bread', name: 'Bread', category: 'snacks', dimensions: [0.13, 0.08, 0.09], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 5, biteDurationMs: 2700, color: '#d97706', accentColor: '#fef08a' },
  { id: 'Cookies', name: 'Cookies', category: 'snacks', dimensions: [0.11, 0.05, 0.11], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 4, biteDurationMs: 2500, color: '#b45309', accentColor: '#451a03' },
  { id: 'Cake', name: 'Cake', category: 'snacks', dimensions: [0.11, 0.09, 0.11], servingSetup: 'plate', eatingStyle: 'utensil', bitesTotal: 5, biteDurationMs: 2700, color: '#fde68a', accentColor: '#fb7185' },
  { id: 'Donut', name: 'Donut', category: 'snacks', dimensions: [0.11, 0.05, 0.11], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 4, biteDurationMs: 2500, color: '#d97706', accentColor: '#f472b6' },
  { id: 'Chips', name: 'Chips', category: 'snacks', dimensions: [0.12, 0.08, 0.12], servingSetup: 'bowl', eatingStyle: 'bite', bitesTotal: 6, biteDurationMs: 2400, color: '#facc15', accentColor: '#ef4444' },
  { id: 'Samosa', name: 'Samosa', category: 'snacks', dimensions: [0.12, 0.08, 0.10], servingSetup: 'plate', eatingStyle: 'bite', bitesTotal: 4, biteDurationMs: 2700, color: '#d97706', accentColor: '#22c55e' },

  // DRINKS (5 distinct models)
  { id: 'Water', name: 'Water', category: 'drinks', dimensions: [0.08, 0.14, 0.08], servingSetup: 'glass', eatingStyle: 'sip', bitesTotal: 5, biteDurationMs: 2600, color: '#38bdf8', accentColor: '#e0f2fe' },
  { id: 'Milk', name: 'Milk', category: 'drinks', dimensions: [0.08, 0.14, 0.08], servingSetup: 'glass', eatingStyle: 'sip', bitesTotal: 5, biteDurationMs: 2600, color: '#f8fafc', accentColor: '#e2e8f0' },
  { id: 'Orange juice', name: 'Orange juice', category: 'drinks', dimensions: [0.08, 0.14, 0.08], servingSetup: 'glass', eatingStyle: 'sip', bitesTotal: 5, biteDurationMs: 2600, color: '#f97316', accentColor: '#fdba74' },
  { id: 'Mango juice', name: 'Mango juice', category: 'drinks', dimensions: [0.08, 0.14, 0.08], servingSetup: 'glass', eatingStyle: 'sip', bitesTotal: 5, biteDurationMs: 2600, color: '#f59e0b', accentColor: '#fde047' },
  { id: 'Green tea', name: 'Green tea', category: 'drinks', dimensions: [0.09, 0.10, 0.09], servingSetup: 'glass', eatingStyle: 'sip', bitesTotal: 5, biteDurationMs: 2800, color: '#4ade80', accentColor: '#f8fafc' },
];

export const FRUIT_OPTIONS = FOOD_CATALOG.filter((f) => f.category === 'fruits');
export const MEAL_OPTIONS = FOOD_CATALOG.filter((f) => f.category === 'meals');
export const SNACK_OPTIONS = FOOD_CATALOG.filter((f) => f.category === 'snacks');
export const DRINK_OPTIONS = FOOD_CATALOG.filter((f) => f.category === 'drinks');

const FOOD_BY_KEY = new Map(FOOD_CATALOG.map((item) => [item.id.toLowerCase(), item]));

export function resolveFoodConfig(food?: string): FoodConfig {
  const key = (food || '').trim().toLowerCase();
  return FOOD_BY_KEY.get(key) ?? FOOD_BY_KEY.get('rice bowl')!;
}

export type EatingPhaseName =
  | 'reach'
  | 'pickup'
  | 'bring'
  | 'bite'
  | 'lower'
  | 'chew'
  | 'swallow'
  | 'finished';

export interface EatingTimelineState {
  phase: EatingPhaseName;
  cycleProgress: number;
  currentBite: number;
  bitesTotal: number;
  eatenParts: number;
  remainingRatio: number;
  finished: boolean;
  hasFoodInHand: boolean;
  showFoodOnPlate: boolean;
  handPortionScale: number;
  platePortionScale: number;
  /** 1.0 = full glass of liquid, draining down to 0.0 as sips finish */
  liquidFill: number;
}

/**
 * Deterministic timestamp-driven eating & consumption timeline shared across local
 * animation, plated meshes, progress UI, and multiplayer peers.
 */
export function evaluateEatingState(food: string | undefined, elapsedMs: number): EatingTimelineState {
  const cfg = resolveFoodConfig(food);
  const safeElapsed = Math.max(0, elapsedMs);
  const totalMs = cfg.bitesTotal * cfg.biteDurationMs;

  if (safeElapsed >= totalMs) {
    return {
      phase: 'finished',
      cycleProgress: 1,
      currentBite: cfg.bitesTotal,
      bitesTotal: cfg.bitesTotal,
      eatenParts: cfg.bitesTotal,
      remainingRatio: 0,
      finished: true,
      hasFoodInHand: false,
      showFoodOnPlate: false,
      handPortionScale: 0,
      platePortionScale: 1,
      liquidFill: 0,
    };
  }

  const rawIndex = Math.floor(safeElapsed / cfg.biteDurationMs);
  const currentBite = Math.min(cfg.bitesTotal, rawIndex + 1);
  const cycleProgress = (safeElapsed % cfg.biteDurationMs) / cfg.biteDurationMs;
  const remainingBeforeBite = (cfg.bitesTotal - rawIndex) / cfg.bitesTotal;
  const remainingAfterBite = Math.max(0, (cfg.bitesTotal - rawIndex - 1) / cfg.bitesTotal);
  const hasMoreAfterThis = rawIndex + 1 < cfg.bitesTotal;

  if (cfg.eatingStyle === 'sip') {
    let phase: EatingPhaseName = 'reach';
    let hasFoodInHand = false;
    let showFoodOnPlate = true;
    let liquidFill = remainingBeforeBite;

    if (cycleProgress < 0.15) {
      phase = 'reach';
      hasFoodInHand = false;
      showFoodOnPlate = true;
    } else if (cycleProgress < 0.24) {
      phase = 'pickup';
      hasFoodInHand = true;
      showFoodOnPlate = false;
    } else if (cycleProgress < 0.44) {
      phase = 'bring';
      hasFoodInHand = true;
      showFoodOnPlate = false;
    } else if (cycleProgress < 0.62) {
      phase = 'bite';
      hasFoodInHand = true;
      showFoodOnPlate = false;
      const sipBlend = (cycleProgress - 0.44) / 0.18;
      liquidFill = Math.max(
        0,
        remainingBeforeBite - (remainingBeforeBite - remainingAfterBite) * sipBlend,
      );
    } else if (cycleProgress < 0.76) {
      phase = 'lower';
      hasFoodInHand = true;
      showFoodOnPlate = false;
      liquidFill = remainingAfterBite;
    } else if (cycleProgress < 0.9) {
      phase = 'chew';
      hasFoodInHand = false;
      showFoodOnPlate = hasMoreAfterThis;
      liquidFill = remainingAfterBite;
    } else {
      phase = 'swallow';
      hasFoodInHand = false;
      showFoodOnPlate = hasMoreAfterThis;
      liquidFill = remainingAfterBite;
    }

    return {
      phase,
      cycleProgress,
      currentBite,
      bitesTotal: cfg.bitesTotal,
      eatenParts: cycleProgress >= 0.44 ? rawIndex + 1 : rawIndex,
      remainingRatio: Math.max(0, 1 - safeElapsed / totalMs),
      finished: false,
      hasFoodInHand,
      showFoodOnPlate,
      handPortionScale: 1,
      platePortionScale: 1,
      liquidFill,
    };
  }

  let phase: EatingPhaseName = 'reach';
  let hasFoodInHand = false;
  let showFoodOnPlate = true;
  let handPortionScale = 0;
  // Once picked up at cycleProgress >= 0.16, this part leaves the plate cleanly without shrinking whole food
  const eatenParts = cycleProgress >= 0.16 ? rawIndex + 1 : rawIndex;

  if (cycleProgress < 0.16) {
    phase = 'reach';
    hasFoodInHand = false;
    showFoodOnPlate = true;
  } else if (cycleProgress < 0.24) {
    phase = 'pickup';
    hasFoodInHand = true;
    handPortionScale = 1;
    showFoodOnPlate = hasMoreAfterThis;
  } else if (cycleProgress < 0.44) {
    phase = 'bring';
    // Turn food in hand invisible as soon as it reaches near the mouth (top end of bring)
    hasFoodInHand = cycleProgress < 0.415;
    handPortionScale = hasFoodInHand ? 1 : 0;
    showFoodOnPlate = hasMoreAfterThis;
  } else if (cycleProgress < 0.56) {
    phase = 'bite';
    hasFoodInHand = false;
    handPortionScale = 0;
    showFoodOnPlate = hasMoreAfterThis;
  } else if (cycleProgress < 0.68) {
    phase = 'lower';
    hasFoodInHand = false;
    handPortionScale = 0;
    showFoodOnPlate = hasMoreAfterThis;
  } else if (cycleProgress < 0.88) {
    phase = 'chew';
    hasFoodInHand = false;
    handPortionScale = 0;
    showFoodOnPlate = hasMoreAfterThis;
  } else {
    phase = 'swallow';
    hasFoodInHand = false;
    handPortionScale = 0;
    showFoodOnPlate = hasMoreAfterThis;
  }

  return {
    phase,
    cycleProgress,
    currentBite,
    bitesTotal: cfg.bitesTotal,
    eatenParts,
    remainingRatio: Math.max(0, 1 - safeElapsed / totalMs),
    finished: false,
    hasFoodInHand,
    showFoodOnPlate,
    handPortionScale,
    platePortionScale: 1,
    liquidFill: 1,
  };
}

export interface DrinkingPose {
  forwardLean: number;
  bringToMouth: number;
  sipTilt: number;
  swallow: number;
  shoulderX: number;
  shoulderY: number;
  shoulderZ: number;
  elbowX: number;
  elbowZ: number;
  wristX: number;
  headX: number;
}

const smoothstep01 = (v: number) => {
  const c = THREE.MathUtils.clamp(v, 0, 1);
  return c * c * (3 - 2 * c);
};

/**
 * Human-like drinking kinematics: reaches forward to pick up glass upright, keeps it level
 * while raising to chin, tilts glass rim into lips while tilting head slightly back to sip,
 * levels back down onto the coaster, and swallows cleanly.
 */
export function evaluateDrinkingPose(cycleProgress: number): DrinkingPose {
  const p = THREE.MathUtils.clamp(cycleProgress, 0, 1);
  let forwardLean = 0;
  let bringToMouth = 0;
  let sipTilt = 0;
  let swallow = 0;

  if (p < 0.15) {
    forwardLean = smoothstep01(p / 0.15);
  } else if (p < 0.24) {
    const u = smoothstep01((p - 0.15) / 0.09);
    forwardLean = 1 - u * 0.45;
    bringToMouth = u * 0.15;
  } else if (p < 0.44) {
    const u = smoothstep01((p - 0.24) / 0.2);
    forwardLean = 0.55 * (1 - u);
    bringToMouth = 0.15 + u * 0.85;
  } else if (p < 0.62) {
    const u = (p - 0.44) / 0.18;
    bringToMouth = 1;
    sipTilt = Math.sin(u * Math.PI);
  } else if (p < 0.76) {
    const u = smoothstep01((p - 0.62) / 0.14);
    bringToMouth = 1 - u;
    forwardLean = Math.sin(u * Math.PI) * 0.45;
  } else if (p < 0.9) {
    const u = (p - 0.76) / 0.14;
    swallow = Math.sin(u * Math.PI) * 0.6;
  } else {
    const u = (p - 0.9) / 0.1;
    swallow = Math.sin(u * Math.PI);
  }

  const shoulderX =
    THREE.MathUtils.lerp(-0.62, -1.28, bringToMouth) -
    forwardLean * 0.16 * (1 - bringToMouth) -
    sipTilt * 0.04;
  const shoulderY = THREE.MathUtils.lerp(-0.14, -0.34, bringToMouth);
  const shoulderZ = THREE.MathUtils.lerp(-0.08, -0.28, bringToMouth);
  const elbowX = THREE.MathUtils.lerp(-0.52, -1.44, bringToMouth) - sipTilt * 0.08;
  const elbowZ = THREE.MathUtils.lerp(-0.04, -0.14, bringToMouth);
  // Keep hand world pitch at -PI/2 (glass strictly upright) until tipping smoothly during sipTilt
  const wristX = -Math.PI / 2 - (shoulderX + elbowX) + sipTilt * 0.58;
  const headX = 0.06 + forwardLean * 0.18 - sipTilt * 0.28 + swallow * 0.08;

  return {
    forwardLean,
    bringToMouth,
    sipTilt,
    swallow,
    shoulderX,
    shoulderY,
    shoulderZ,
    elbowX,
    elbowZ,
    wristX,
    headX,
  };
}

let sharedGeos: {
  sphere: THREE.SphereGeometry;
  hemi: THREE.SphereGeometry;
  box: THREE.BoxGeometry;
  cyl: THREE.CylinderGeometry;
  tri: THREE.CylinderGeometry;
  cone: THREE.ConeGeometry;
  torus: THREE.TorusGeometry;
} | null = null;

function geos() {
  if (!sharedGeos) {
    sharedGeos = {
      sphere: new THREE.SphereGeometry(0.5, 14, 10),
      hemi: new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65),
      box: new THREE.BoxGeometry(1, 1, 1),
      cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
      tri: new THREE.CylinderGeometry(0.18, 0.5, 1, 3),
      cone: new THREE.ConeGeometry(0.5, 1, 12),
      torus: new THREE.TorusGeometry(0.5, 0.16, 8, 16),
    };
  }
  return sharedGeos;
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, roughness = 0.52, transparent = false, opacity = 1): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${transparent ? opacity : 1}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, transparent, opacity });
    matCache.set(key, m);
  }
  return m;
}

function StemLeaf({ y, leaf = '#22c55e' }: { y: number; leaf?: string }) {
  const g = geos();
  return (
    <group position={[0, y, 0]}>
      <mesh geometry={g.cyl} material={mat('#78350f', 0.85)} position={[0, 0.012, 0]} scale={[0.012, 0.028, 0.012]} />
      <mesh
        geometry={g.sphere}
        material={mat(leaf, 0.6)}
        position={[0.017, 0.017, 0]}
        rotation={[0.25, 0, -0.55]}
        scale={[0.042, 0.012, 0.022]}
      />
    </group>
  );
}

/**
 * Crisp inline SVG artwork preview for every food and fruit card in the selection UI.
 */
export function FoodIllustration({ config }: { config: FoodConfig }) {
  const { id, color, accentColor, leafColor } = config;
  return (
    <svg viewBox="0 0 64 64" width="44" height="44" aria-hidden="true">
      <circle cx="32" cy="34" r="25" fill="#fffaf1" stroke="#e2d5bf" strokeWidth="2" />
      {config.servingSetup === 'glass' ? (
        <>
          <polygon points="21,15 43,15 40,51 24,51" fill={accentColor} stroke="#cbd5e1" strokeWidth="2" />
          <polygon points="22.5,24 41.5,24 39,49 25,49" fill={color} />
          <line x1="36" y1="8" x2="32" y2="29" stroke="#f43f5e" strokeWidth="3" strokeLinecap="round" />
        </>
      ) : config.servingSetup === 'bowl' ? (
        <>
          <path d="M14,32 C14,47 50,47 50,32 Z" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="2" />
          <ellipse cx="32" cy="31" rx="16" ry="7" fill={color} />
          <circle cx="27" cy="30" r="3" fill={accentColor} />
          <circle cx="37" cy="31" r="2.5" fill="#22c55e" />
        </>
      ) : id === 'Banana' ? (
        <path d="M18,41 C28,48 45,38 46,19 C40,31 28,37 18,41 Z" fill={color} stroke={accentColor} strokeWidth="2" />
      ) : id === 'Grapes' ? (
        <>
          <path d="M32,14 L32,20" stroke="#78350f" strokeWidth="2.5" />
          {[
            [26, 25],
            [38, 25],
            [32, 27],
            [24, 33],
            [32, 34],
            [40, 33],
            [28, 41],
            [36, 41],
            [32, 47],
          ].map(([cx, cy], idx) => (
            <circle key={idx} cx={cx} cy={cy} r="5.2" fill={idx % 2 ? color : accentColor} />
          ))}
        </>
      ) : id === 'Watermelon' || id === 'Pizza' || id === 'Samosa' || id === 'Cake' ? (
        <>
          <polygon points="32,16 50,46 14,46" fill={color} stroke={accentColor} strokeWidth="3" strokeLinejoin="round" />
          <circle cx="30" cy="32" r="2.2" fill={accentColor} />
          <circle cx="36" cy="38" r="2.2" fill={accentColor} />
        </>
      ) : id === 'Donut' ? (
        <>
          <circle cx="32" cy="34" r="15" fill={color} />
          <circle cx="32" cy="34" r="13" fill="none" stroke={accentColor} strokeWidth="7" />
          <circle cx="32" cy="34" r="5" fill="#fffaf1" />
        </>
      ) : id === 'Sandwich' || id === 'Burger' ? (
        <>
          <rect x="16" y="21" width="32" height="9" rx="5" fill={color} />
          <rect x="15" y="30" width="34" height="4" rx="2" fill="#4ade80" />
          <rect x="16" y="34" width="32" height="5" rx="2" fill="#ef4444" />
          <rect x="16" y="39" width="32" height="8" rx="4" fill={color} />
        </>
      ) : (
        <>
          <ellipse cx="32" cy="36" rx="13" ry="14" fill={color} />
          <ellipse cx="28" cy="32" rx="5" ry="6" fill={accentColor} opacity="0.65" />
          <path d="M32,16 L32,23" stroke="#78350f" strokeWidth="2.5" strokeLinecap="round" />
          {leafColor && <ellipse cx="38" cy="19" rx="6" ry="3" transform="rotate(-25 38 19)" fill={leafColor} />}
        </>
      )}
    </svg>
  );
}

/**
 * Lightweight reusable 3D food model renderer with shared GPU buffers and
 * continuous consumption scaling via `portion` (1.0 down to 0.0).
 */
export const FoodMesh = memo(function FoodMesh({
  food,
  scale = 1,
  portion = 1,
  includeUtensil = false,
  liquidFill = 1,
  foodAt,
  animateLiquid = false,
  partMode = 'full',
}: {
  food?: string;
  scale?: number;
  portion?: number;
  includeUtensil?: boolean;
  liquidFill?: number;
  foodAt?: number;
  animateLiquid?: boolean;
  partMode?: 'full' | 'plate' | 'bite';
}) {
  const cfg = resolveFoodConfig(food);
  const g = geos();
  const liquidRef = useRef<THREE.Group>(null);
  const partRefs = useRef<Array<THREE.Group | null>>([]);
  partRefs.current.length = cfg.bitesTotal;
  const setPart = (idx: number) => (el: THREE.Group | null) => {
    partRefs.current[idx] = el;
  };
  const isSipDrink = cfg.eatingStyle === 'sip';
  const animateParts = partMode === 'plate' && !isSipDrink;
  const s = scale * (partMode === 'plate' || isSipDrink ? 1 : Math.max(0.001, Math.min(1.1, portion)));

  useFrame(({ clock }) => {
    if (!animateParts && !animateLiquid) return;
    const elapsed = foodAt ? Math.max(0, Date.now() - foodAt) : clock.elapsedTime * 1000;
    const state = evaluateEatingState(food, elapsed);
    if (animateLiquid && isSipDrink && liquidRef.current) {
      const visible = state.liquidFill > 0.015;
      liquidRef.current.visible = visible;
      if (visible) liquidRef.current.scale.y = state.liquidFill;
    }
    if (animateParts) {
      for (let i = 0; i < cfg.bitesTotal; i++) {
        const group = partRefs.current[i];
        if (group) group.visible = i >= state.eatenParts;
      }
    }
  });

  if (partMode === 'bite' && !isSipDrink) {
    return (
      <group scale={s}>
        {cfg.id === 'Sandwich' || cfg.id === 'Bread' || cfg.id === 'Cake' ? (
          <group>
            <mesh geometry={g.box} material={mat(cfg.color, 0.72)} scale={[0.048, 0.028, 0.046]} />
            <mesh geometry={g.box} material={mat(cfg.accentColor, 0.55)} position={[0, 0.01, 0]} scale={[0.046, 0.01, 0.044]} />
          </group>
        ) : cfg.id === 'Burger' ? (
          <group>
            <mesh geometry={g.cyl} material={mat('#d97706', 0.75)} position={[0, -0.008, 0]} scale={[0.044, 0.014, 0.044]} />
            <mesh geometry={g.cyl} material={mat('#7c2d12', 0.72)} scale={[0.046, 0.014, 0.046]} />
            <mesh geometry={g.hemi} material={mat('#d97706', 0.72)} position={[0, 0.006, 0]} scale={[0.044, 0.026, 0.044]} />
          </group>
        ) : cfg.id === 'Pizza' || cfg.id === 'Watermelon' || cfg.id === 'Samosa' ? (
          <mesh geometry={g.tri} material={mat(cfg.color, 0.55)} rotation={[Math.PI / 2, 0, 0]} scale={[0.052, 0.056, 0.018]} />
        ) : cfg.id === 'Donut' ? (
          <mesh geometry={g.cyl} material={mat(cfg.accentColor, 0.42)} rotation={[0, 0, 0.35]} scale={[0.042, 0.026, 0.042]} />
        ) : cfg.id === 'Rice bowl' || cfg.id === 'Rice ball' ? (
          <group>
            <mesh geometry={g.sphere} material={mat('#ffffff', 0.86)} scale={[0.042, 0.034, 0.042]} />
            <mesh geometry={g.sphere} material={mat(cfg.accentColor, 0.6)} position={[0.01, 0.012, 0.006]} scale={[0.014, 0.014, 0.014]} />
          </group>
        ) : cfg.id === 'Noodles' || cfg.id === 'Pasta' ? (
          <mesh geometry={g.torus} material={mat(cfg.color, 0.68)} rotation={[0.4, 0.3, 0]} scale={[0.036, 0.036, 0.03]} />
        ) : (
          <mesh geometry={g.sphere} material={mat(cfg.color, 0.45)} scale={[0.044, 0.038, 0.04]} />
        )}
      </group>
    );
  }

  const radialOffsets = (count: number, radius: number) =>
    Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2;
      return [Math.cos(a) * radius, Math.sin(a) * radius, a] as const;
    });

  return (
    <group scale={s}>
      {cfg.id === 'Rice bowl' && (
        <group>
          <mesh geometry={g.cyl} material={mat('#f8fafc', 0.3)} position={[0, 0.022, 0]} scale={[0.135, 0.044, 0.135]} />
          {radialOffsets(cfg.bitesTotal, 0.026).map(([ox, oz], idx) => (
            <group key={idx} ref={setPart(idx)}>
              <mesh
                geometry={g.sphere}
                material={mat('#ffffff', 0.85)}
                position={[ox, 0.048 + (idx % 2) * 0.006, oz]}
                scale={[0.056, 0.044, 0.056]}
              />
              {idx % 2 === 0 && (
                <mesh
                  geometry={g.sphere}
                  material={mat(idx === 0 ? '#22c55e' : '#f97316', 0.6)}
                  position={[ox * 1.1, 0.068, oz * 1.1]}
                  scale={[0.02, 0.02, 0.02]}
                />
              )}
            </group>
          ))}
          {includeUtensil && (
            <mesh geometry={g.cyl} material={mat('#92400e', 0.6)} position={[0.04, 0.052, 0.02]} rotation={[0.4, 0.2, 1.3]} scale={[0.006, 0.16, 0.006]} />
          )}
        </group>
      )}

      {cfg.id === 'Noodles' && (
        <group>
          <mesh geometry={g.cyl} material={mat('#1e293b', 0.35)} position={[0, 0.022, 0]} scale={[0.138, 0.046, 0.138]} />
          <mesh geometry={g.cyl} material={mat('#f59e0b', 0.45)} position={[0, 0.034, 0]} scale={[0.118, 0.008, 0.118]} />
          {radialOffsets(cfg.bitesTotal, 0.026).map(([ox, oz, a], idx) => (
            <group key={idx} ref={setPart(idx)}>
              <mesh
                geometry={g.torus}
                material={mat('#fde047', 0.7)}
                position={[ox, 0.048, oz]}
                rotation={[Math.PI / 2, 0, a]}
                scale={[0.036, 0.036, 0.032]}
              />
              {idx < 2 && (
                <mesh
                  geometry={g.sphere}
                  material={mat(idx === 0 ? '#ef4444' : '#22c55e', 0.5)}
                  position={[ox * 1.1, 0.06, oz * 1.1]}
                  scale={[0.02, 0.02, 0.02]}
                />
              )}
            </group>
          ))}
        </group>
      )}

      {cfg.id === 'Pasta' && (
        <group>
          {radialOffsets(cfg.bitesTotal, 0.032).map(([ox, oz, a], idx) => (
            <group key={idx} ref={setPart(idx)}>
              <mesh
                geometry={g.torus}
                material={mat('#fef08a', 0.72)}
                position={[ox, 0.022, oz]}
                rotation={[Math.PI / 2, 0, a]}
                scale={[0.036, 0.036, 0.036]}
              />
              <mesh
                geometry={g.sphere}
                material={mat('#dc2626', 0.42)}
                position={[ox * 0.9, 0.032, oz * 0.9]}
                scale={[0.032, 0.02, 0.032]}
              />
              {idx === cfg.bitesTotal - 1 && (
                <mesh geometry={g.sphere} material={mat('#15803d', 0.6)} position={[ox, 0.044, oz]} scale={[0.02, 0.008, 0.014]} />
              )}
            </group>
          ))}
        </group>
      )}

      {cfg.id === 'Salad' && (
        <group>
          <mesh geometry={g.cyl} material={mat('#92400e', 0.6)} position={[0, 0.022, 0]} scale={[0.135, 0.044, 0.135]} />
          {radialOffsets(cfg.bitesTotal, 0.03).map(([ox, oz], idx) => (
            <group key={idx} ref={setPart(idx)}>
              <mesh
                geometry={g.sphere}
                material={mat(idx % 2 ? '#22c55e' : '#4ade80', 0.7)}
                position={[ox, 0.048, oz]}
                scale={[0.048, 0.028, 0.048]}
              />
              {idx % 2 === 0 && (
                <mesh
                  geometry={g.sphere}
                  material={mat('#ef4444', 0.4)}
                  position={[ox * 1.15, 0.062, oz * 1.15]}
                  scale={[0.02, 0.02, 0.02]}
                />
              )}
            </group>
          ))}
        </group>
      )}

      {cfg.id === 'Rice ball' && (
        <group position={[0, 0.038, 0]}>
          {(
            [
              [0, 0.024, 0, [0.055, 0.042, 0.048]],
              [-0.026, -0.008, 0, [0.056, 0.042, 0.054]],
              [0.026, -0.008, 0, [0.056, 0.042, 0.054]],
              [0, -0.016, 0, [0.068, 0.034, 0.056]],
            ] as const
          ).map(([px, py, pz, sc], idx) => (
            <group key={idx} ref={setPart(idx)}>
              <mesh geometry={g.sphere} material={mat('#f8fafc', 0.88)} position={[px, py, pz]} scale={sc as [number, number, number]} />
              {idx === cfg.bitesTotal - 1 && (
                <mesh geometry={g.box} material={mat('#14532d', 0.85)} position={[0, -0.018, 0]} scale={[0.072, 0.028, 0.058]} />
              )}
            </group>
          ))}
        </group>
      )}

      {cfg.id === 'Sandwich' && (
        <group position={[0, 0.028, 0]} rotation={[0, 0.2, 0]}>
          {(
            [
              [-0.026, -0.024],
              [0.026, -0.024],
              [-0.026, 0.024],
              [0.026, 0.024],
              [0, 0],
            ] as const
          ).map(([qx, qz], idx) => (
            <group key={idx} ref={setPart(idx)} position={[qx, 0, qz]}>
              <mesh geometry={g.box} material={mat('#d97706', 0.82)} position={[0, -0.016, 0]} scale={[0.054, 0.016, 0.05]} />
              <mesh geometry={g.box} material={mat('#4ade80', 0.65)} position={[0, -0.004, 0]} scale={[0.056, 0.008, 0.052]} />
              <mesh geometry={g.box} material={mat('#ef4444', 0.45)} position={[0, 0.004, 0]} scale={[0.048, 0.009, 0.046]} />
              <mesh geometry={g.box} material={mat('#facc15', 0.5)} position={[0, 0.012, 0]} scale={[0.052, 0.008, 0.048]} />
              <mesh geometry={g.box} material={mat('#d97706', 0.82)} position={[0, 0.024, 0]} scale={[0.054, 0.016, 0.05]} />
            </group>
          ))}
        </group>
      )}

      {cfg.id === 'Burger' && (
        <group position={[0, 0.035, 0]}>
          {radialOffsets(cfg.bitesTotal, 0.024).map(([ox, oz], idx) => (
            <group key={idx} ref={setPart(idx)} position={[ox, 0, oz]}>
              <mesh geometry={g.cyl} material={mat('#d97706', 0.78)} position={[0, -0.02, 0]} scale={[0.058, 0.018, 0.058]} />
              <mesh geometry={g.cyl} material={mat('#7c2d12', 0.75)} position={[0, -0.004, 0]} scale={[0.056, 0.018, 0.056]} />
              <mesh geometry={g.box} material={mat('#facc15', 0.5)} position={[0, 0.007, 0]} scale={[0.05, 0.006, 0.05]} />
              <mesh geometry={g.cyl} material={mat('#4ade80', 0.65)} position={[0, 0.013, 0]} scale={[0.06, 0.006, 0.06]} />
              <mesh geometry={g.hemi} material={mat('#d97706', 0.72)} position={[0, 0.016, 0]} scale={[0.058, 0.044, 0.058]} />
            </group>
          ))}
        </group>
      )}

      {cfg.id === 'Pizza' && (
        <group position={[0, 0.014, 0]} rotation={[0, 0.2, 0]}>
          {(
            [
              [0, -0.038, [0.042, 0.032], false],
              [-0.018, -0.01, [0.046, 0.032], false],
              [0.018, -0.01, [0.046, 0.032], false],
              [-0.026, 0.022, [0.052, 0.036], true],
              [0.026, 0.022, [0.052, 0.036], true],
            ] as const
          ).map(([px, pz, [sw, sd], hasCrust], idx) => (
            <group key={idx} ref={setPart(idx)} position={[px, 0, pz]}>
              <mesh geometry={g.box} material={mat('#facc15', 0.55)} scale={[sw, 0.014, sd]} />
              <mesh geometry={g.cyl} material={mat('#dc2626', 0.48)} position={[0, 0.009, 0]} scale={[0.02, 0.004, 0.02]} />
              {hasCrust && (
                <mesh geometry={g.box} material={mat('#b45309', 0.75)} position={[0, 0.003, sd * 0.48]} scale={[sw + 0.004, 0.02, 0.018]} />
              )}
            </group>
          ))}
        </group>
      )}

      {(cfg.id === 'Bread' || cfg.id === 'Cookies' || cfg.id === 'Donut' || cfg.id === 'Cake' || cfg.id === 'Chips' || cfg.id === 'Samosa') && (
        <group position={[0, 0.025, 0]}>
          {cfg.id === 'Bread' &&
            [-0.036, -0.018, 0, 0.018, 0.036].map((bz, idx) => (
              <group key={idx} ref={setPart(idx)} position={[0, 0, bz]}>
                <mesh geometry={g.box} material={mat('#b45309', 0.78)} scale={[0.118, 0.05, 0.016]} />
                <mesh geometry={g.box} material={mat('#fde68a', 0.72)} scale={[0.104, 0.042, 0.018]} />
                {idx === cfg.bitesTotal - 1 && (
                  <mesh geometry={g.box} material={mat('#facc15', 0.42)} position={[0, 0.027, 0]} scale={[0.03, 0.01, 0.014]} />
                )}
              </group>
            ))}
          {cfg.id === 'Cookies' &&
            (
              [
                [-0.028, 0.01, 0.022, 0.12],
                [0.028, 0.008, 0.02, -0.14],
                [-0.022, -0.01, -0.022, 0.05],
                [0.022, -0.008, -0.02, -0.08],
              ] as const
            ).map(([cx, cy, cz, rz], idx) => (
              <group key={idx} ref={setPart(idx)} position={[cx, cy, cz]} rotation={[0.08, 0, rz]}>
                <mesh geometry={g.cyl} material={mat(idx % 2 ? '#d97706' : '#b45309', 0.76)} scale={[0.056, 0.014, 0.056]} />
                <mesh geometry={g.sphere} material={mat('#451a03', 0.6)} position={[0.01, 0.008, 0.008]} scale={[0.011, 0.007, 0.011]} />
              </group>
            ))}
          {cfg.id === 'Cake' &&
            (
              [
                [-0.024, -0.022, false],
                [0.024, -0.022, false],
                [-0.024, 0.022, false],
                [0.024, 0.022, false],
                [0, 0, true],
              ] as const
            ).map(([cx, cz, topper], idx) => (
              <group key={idx} ref={setPart(idx)} position={[cx, 0, cz]}>
                <mesh geometry={g.box} material={mat('#fde68a', 0.72)} scale={[0.048, 0.05, 0.046]} />
                <mesh geometry={g.box} material={mat('#fffaf1', 0.55)} position={[0, 0.026, 0]} scale={[0.05, 0.014, 0.048]} />
                {topper && (
                  <mesh geometry={g.cone} material={mat('#ef4444', 0.45)} position={[0, 0.048, 0]} rotation={[Math.PI, 0, 0]} scale={[0.026, 0.032, 0.026]} />
                )}
              </group>
            ))}
          {cfg.id === 'Donut' &&
            radialOffsets(cfg.bitesTotal, 0.032).map(([ox, oz], idx) => (
              <group key={idx} ref={setPart(idx)} position={[ox, 0, oz]}>
                <mesh geometry={g.cyl} material={mat('#d97706', 0.72)} scale={[0.052, 0.028, 0.052]} />
                <mesh geometry={g.cyl} material={mat('#f472b6', 0.38)} position={[0, 0.008, 0]} scale={[0.05, 0.016, 0.05]} />
              </group>
            ))}
          {cfg.id === 'Chips' && (
            <>
              <mesh geometry={g.cyl} material={mat('#dc2626', 0.55)} scale={[0.105, 0.044, 0.105]} />
              {radialOffsets(cfg.bitesTotal, 0.028).map(([ox, oz, a], idx) => (
                <group key={idx} ref={setPart(idx)}>
                  <mesh
                    geometry={g.cyl}
                    material={mat('#facc15', 0.65)}
                    position={[ox, 0.028, oz]}
                    rotation={[0.42, a, 0.28]}
                    scale={[0.042, 0.007, 0.036]}
                  />
                </group>
              ))}
            </>
          )}
          {cfg.id === 'Samosa' &&
            (
              [
                [-0.024, 0.014],
                [0.026, 0.016],
                [-0.022, -0.02],
                [0.024, -0.018],
              ] as const
            ).map(([sx, sz], idx) => (
              <group key={idx} ref={setPart(idx)} position={[sx, 0.008, sz]} rotation={[0.15, idx * 0.7, 0]}>
                <mesh geometry={g.cone} material={mat(idx % 2 ? '#b45309' : '#d97706', 0.73)} scale={[0.054, 0.048, 0.048]} />
              </group>
            ))}
        </group>
      )}

      {cfg.category === 'drinks' && (
        <group position={[0, 0.064, 0]}>
          {cfg.id === 'Green tea' ? (
            <>
              <mesh geometry={g.cyl} material={mat('#f8fafc', 0.28)} scale={[0.08, 0.068, 0.08]} />
              <mesh geometry={g.torus} material={mat('#f8fafc', 0.3)} position={[0.044, 0, 0]} rotation={[0, Math.PI / 2, 0]} scale={[0.024, 0.024, 0.014]} />
              <group ref={liquidRef} position={[0, -0.026, 0]} scale={[1, Math.max(0.01, liquidFill), 1]} visible={liquidFill > 0.015}>
                <mesh geometry={g.cyl} material={mat('#4ade80', 0.25)} position={[0, 0.028, 0]} scale={[0.068, 0.052, 0.068]} />
              </group>
            </>
          ) : (
            <>
              {/* Solid glass base & transparent tumbler shell stay full size; only liquid inside drains */}
              <mesh geometry={g.cyl} material={mat('#e2e8f0', 0.14, true, 0.34)} scale={[0.072, 0.132, 0.072]} />
              <mesh geometry={g.cyl} material={mat('#cbd5e1', 0.18, true, 0.55)} position={[0, -0.06, 0]} scale={[0.068, 0.014, 0.068]} />
              <mesh geometry={g.torus} material={mat('#f8fafc', 0.15, true, 0.52)} position={[0, 0.065, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[0.068, 0.068, 0.016]} />
              <group ref={liquidRef} position={[0, -0.052, 0]} scale={[1, Math.max(0.01, liquidFill), 1]} visible={liquidFill > 0.015}>
                <mesh geometry={g.cyl} material={mat(cfg.color, 0.22)} position={[0, 0.05, 0]} scale={[0.061, 0.1, 0.061]} />
                <mesh geometry={g.cyl} material={mat(cfg.accentColor, 0.18)} position={[0, 0.1, 0]} scale={[0.06, 0.005, 0.06]} />
              </group>
            </>
          )}
        </group>
      )}

      {cfg.category === 'fruits' && (
        <group position={[0, 0.044, 0]}>
          {cfg.id === 'Grapes' && (
            <>
              {(
                [
                  [-0.02, 0.018, 0.012],
                  [0.02, 0.018, 0.012],
                  [-0.014, -0.004, 0.008],
                  [0.014, -0.004, 0.008],
                  [0, 0.016, -0.016],
                  [0, -0.022, 0],
                ] as const
              ).map(([x, y, z], i) => (
                <group key={i} ref={setPart(i)}>
                  <mesh geometry={g.sphere} material={mat(i % 2 ? '#7e22ce' : '#9333ea', 0.32)} position={[x, y, z]} scale={[0.036, 0.036, 0.036]} />
                  {i === cfg.bitesTotal - 1 && (
                    <>
                      <mesh geometry={g.sphere} material={mat('#7e22ce', 0.32)} position={[0, 0.032, 0]} scale={[0.034, 0.034, 0.034]} />
                      <StemLeaf y={0.045} leaf="#4ade80" />
                    </>
                  )}
                </group>
              ))}
            </>
          )}

          {cfg.id === 'Banana' &&
            [-0.038, -0.013, 0.013, 0.038].map((bx, idx) => (
              <group key={idx} ref={setPart(idx)} position={[bx, Math.cos(bx * 24) * 0.01, 0]} rotation={[0, 0, -bx * 8]}>
                <mesh geometry={g.cyl} material={mat('#facc15', 0.45)} rotation={[0, 0, Math.PI / 2]} scale={[0.032, 0.03, 0.032]} />
              </group>
            ))}

          {cfg.id === 'Watermelon' &&
            (
              [
                [0, 0.022, 0.046],
                [-0.018, 0.004, 0.062],
                [0.018, 0.004, 0.062],
                [-0.026, -0.014, 0.064],
                [0.026, -0.014, 0.064],
              ] as const
            ).map(([wx, wy, ww], idx) => (
              <group key={idx} ref={setPart(idx)} position={[wx, wy - 0.008, 0]} rotation={[0.25, 0, 0]}>
                <mesh geometry={g.box} material={mat('#e11d48', 0.45)} scale={[ww, 0.022, 0.042]} />
                {idx >= 3 && (
                  <mesh geometry={g.box} material={mat('#15803d', 0.55)} position={[0, -0.014, 0]} scale={[ww + 0.006, 0.012, 0.044]} />
                )}
              </group>
            ))}

          {cfg.id === 'Coconut' && (
            <>
              <mesh geometry={g.sphere} material={mat('#78350f', 0.88)} scale={[0.095, 0.095, 0.095]} />
              <group ref={liquidRef} position={[0, -0.01, 0]} scale={[1, Math.max(0.01, liquidFill), 1]} visible={liquidFill > 0.015}>
                <mesh geometry={g.cyl} material={mat('#f8fafc', 0.35)} position={[0, 0.026, 0]} scale={[0.066, 0.048, 0.066]} />
              </group>
            </>
          )}

          {cfg.id === 'Cherry' &&
            (
              [
                [-0.022, -0.01, 0.008, false],
                [0.022, -0.008, 0.008, false],
                [-0.014, -0.008, -0.018, false],
                [0.014, -0.006, -0.018, true],
              ] as const
            ).map(([cx, cy, cz, hasStem], idx) => (
              <group key={idx} ref={setPart(idx)}>
                <mesh geometry={g.sphere} material={mat(idx % 2 ? '#e11d48' : '#be123c', 0.24)} position={[cx, cy, cz]} scale={[0.04, 0.04, 0.04]} />
                {hasStem && <StemLeaf y={0.045} />}
              </group>
            ))}

          {cfg.id !== 'Grapes' &&
            cfg.id !== 'Banana' &&
            cfg.id !== 'Watermelon' &&
            cfg.id !== 'Coconut' &&
            cfg.id !== 'Cherry' &&
            radialOffsets(cfg.bitesTotal, 0.018).map(([ox, oz], idx) => {
              const heightScale =
                cfg.id === 'Pineapple' || cfg.id === 'Mango' || cfg.id === 'Papaya' ? 0.092 : 0.074;
              return (
                <group key={idx} ref={setPart(idx)}>
                  <mesh
                    geometry={g.sphere}
                    material={mat(idx === 0 ? cfg.accentColor : cfg.color, 0.48)}
                    position={[ox, 0, oz]}
                    scale={[0.056, heightScale, 0.056]}
                  />
                  {idx === cfg.bitesTotal - 1 && cfg.leafColor && (
                    <StemLeaf y={heightScale * 0.56} leaf={cfg.leafColor} />
                  )}
                </group>
              );
            })}
        </group>
      )}
    </group>
  );
});
