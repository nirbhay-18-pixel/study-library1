import * as THREE from 'three';

/**
 * Shared dimensional anchors for the Relax Room bed mesh and bedding overlay.
 * Mattress top sits at y = 0.68 in bed-local space (x in [-0.76, 0.76], z in [-1.08, 1.08]).
 */
export const BED_METRICS = {
  mattressWidth: 1.52,
  mattressDepth: 2.16,
  mattressTopY: 0.68,
  headboardInnerZ: -1.015,
  footboardInnerZ: 1.07,
  pillowCenterZ: -0.76,
  pillowWidth: 1.04,
  pillowHeight: 0.115,
  pillowDepth: 0.46,
  duvetStartZ: -0.44,
  duvetEndZ: 1.04,
  duvetHalfWidth: 0.775,
} as const;

/**
 * Side-sleeping root alignment applied inside the bed-local <group>.
 * Character tilts backward (-PI/2 on X) so head aims toward -Z headboard, then turns
 * comfortably on its right side (+sideYaw around upright Y) so the face opens toward +X/+Y.
 */
export const SLEEP_BODY_TRANSFORM = {
  offsetX: -0.04,
  offsetY: 0.855,
  offsetZ: 0.8,
  tiltX: -Math.PI / 2,
  sideYaw: 1.02,
} as const;

/**
 * Cozy curled side-sleep joint configuration for StudentCharacter.
 * Right arm (lower/mattress side) rests softly curled forward onto the pillow beside the cheek;
 * left arm (upper side) tucks comfortably inside along the side under the raised duvet (never intersecting the cuff);
 * both knees curl lightly forward while resting close to the mattress well inside blanket loft.
 */
export const SLEEP_JOINT_ANGLES = {
  torsoRot: [-0.035, 0, 0.02] as readonly [number, number, number],
  headRot: [0.06, -0.16, -0.03] as readonly [number, number, number],
  leftArmRot: [-0.24, 0.06, 0.1] as readonly [number, number, number],
  leftForearmRot: [-0.36, 0.04, 0.2] as readonly [number, number, number],
  leftHandRot: [0.08, 0, 0] as readonly [number, number, number],
  rightArmRot: [-1.42, -0.32, -0.14] as readonly [number, number, number],
  rightForearmRot: [-1.05, 0.12, 0.26] as readonly [number, number, number],
  rightHandRot: [0.16, 0, 0] as readonly [number, number, number],
  leftLegRot: [-0.34, 0, 0.24] as readonly [number, number, number],
  leftKneeRot: [0.54, 0, 0] as readonly [number, number, number],
  rightLegRot: [-0.24, 0, 0.06] as readonly [number, number, number],
  rightKneeRot: [0.42, 0, 0] as readonly [number, number, number],
} as const;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep01(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

/**
 * Smoothly steps the sleep entrance / wake-up blend factor in [0, 1].
 */
export function stepSleepTransition(currentBlend: number, sleeping: boolean, dt: number): number {
  const step = Math.min(0.25, Math.max(0, dt)) * (sleeping ? 2.7 : 3.2);
  if (sleeping) return Math.min(1, currentBlend + step);
  return Math.max(0, currentBlend - step);
}

/**
 * Evaluates the surface Y (relative to mattressTopY = 0.68) for the main plush pillow
 * centered at local [0, z = pillowCenterZ]. Includes a subtle center cradle hollow for the head.
 */
export function evaluatePillowHeight(lx: number, lz: number): number {
  const halfW = BED_METRICS.pillowWidth / 2;
  const halfD = BED_METRICS.pillowDepth / 2;
  const ux = clamp01(Math.abs(lx) / halfW);
  const uz = clamp01(Math.abs(lz) / halfD);
  const puffX = Math.pow(Math.max(0, 1 - Math.pow(ux, 2.3)), 0.52);
  const puffZ = Math.pow(Math.max(0, 1 - Math.pow(uz, 2.1)), 0.5);
  const arch = puffX * puffZ;

  // Soft center cradle under the sleeper's skull so the head nestles warmly on the pillow.
  const cradleDistSq = (lx / 0.17) ** 2 + (lz / 0.15) ** 2;
  const cradleDip = Math.exp(-cradleDistSq) * 0.042;
  const centerCrease = Math.exp(-((lx / 0.11) ** 2)) * 0.008;
  return Math.max(0.004, BED_METRICS.pillowHeight * arch - cradleDip * arch - centerCrease * arch);
}

/**
 * Evaluates the outer surface Y in bed world-space for the curved duvet.
 * When `occupied` is true, creates a soft raised contour over the side-sleeping body
 * (torso, hips, slightly bent knees, and feet) with draped mattress sides and subtle fabric folds.
 */
export function evaluateDuvetTopY(x: number, z: number, occupied = true): number {
  const { duvetHalfWidth, duvetStartZ, duvetEndZ, mattressTopY } = BED_METRICS;
  const ux = clamp01(Math.abs(x) / duvetHalfWidth);
  const length = duvetEndZ - duvetStartZ;
  const vz = clamp01((z - duvetStartZ) / length);

  const neckDip = Math.exp(-(((x + 0.04) / 0.24) ** 2)) * 0.03;
  const effectiveVz = clamp01((z - (duvetStartZ + neckDip)) / Math.max(0.2, length - neckDip));

  const sideEnvelope = Math.pow(Math.max(0, 1 - Math.pow(ux, 2.8)), 0.56);
  const headRoll = smoothstep01(effectiveVz / 0.065);
  const footRoll = smoothstep01((1 - vz) / 0.1);

  // Subtle overhanging side drop onto mattress flanks (stays cleanly above bed frame y=0.46)
  const overhangDrop = ux > 0.84 ? smoothstep01((ux - 0.84) / 0.16) * 0.045 : 0;

  if (!occupied) {
    const baseLoft = 0.095 * sideEnvelope * (0.28 + 0.72 * headRoll) * footRoll;
    const ripple =
      (Math.sin(x * 7.2 + z * 2.4) * 0.006 + Math.cos(z * 5.2) * 0.005) *
      sideEnvelope *
      headRoll *
      footRoll;
    return mattressTopY - overhangDrop + Math.max(0.012, baseLoft + ripple);
  }

  // Occupied body dome: spans collar/ribs (-0.34) -> hip/bent knees (0.30) -> ankles/shoe toes (+0.84)
  const chestLoft =
    Math.exp(-(((x - 0.0) / 0.45) ** 2) - (((z + 0.14) / 0.38) ** 2)) * 0.41;
  const hipKneeLoft =
    Math.exp(-(((x - 0.1) / 0.45) ** 2) - (((z - 0.32) / 0.46) ** 2)) * 0.42;
  const shinFootLoft =
    Math.exp(-(((x - 0.05) / 0.42) ** 2) - (((z - 0.66) / 0.36) ** 2)) * 0.38;

  const bodyRise = Math.max(chestLoft, hipKneeLoft, shinFootLoft);
  const quiltThickness = 0.095 * sideEnvelope * (0.32 + 0.68 * headRoll) * footRoll;
  const fabricFolds =
    (Math.sin(x * 6.8 + z * 3.1) * 0.009 + Math.cos(z * 5.4 - x * 2.2) * 0.007) *
    sideEnvelope *
    headRoll *
    footRoll;

  const occupiedRise =
    (quiltThickness + bodyRise * (0.45 + 0.55 * headRoll) * footRoll + fabricFolds) * sideEnvelope;
  return mattressTopY - overhangDrop + Math.max(0.014, occupiedRise);
}

function buildClosedSurfaceGrid(
  nx: number,
  nz: number,
  xAt: (ix: number) => number,
  zAt: (ix: number, iz: number) => number,
  topAt: (x: number, z: number) => number,
  botAt: (x: number, z: number) => number
): THREE.BufferGeometry {
  const cols = nx + 1;
  const rows = nz + 1;
  const layerSize = cols * rows;
  const positions = new Float32Array(layerSize * 2 * 3);

  for (let iz = 0; iz <= nz; iz++) {
    for (let ix = 0; ix <= nx; ix++) {
      const idx = iz * cols + ix;
      const x = xAt(ix);
      const z = zAt(ix, iz);
      const top = topAt(x, z);
      const bot = Math.min(top - 0.006, botAt(x, z));

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = top;
      positions[idx * 3 + 2] = z;

      const bIdx = layerSize + idx;
      positions[bIdx * 3] = x;
      positions[bIdx * 3 + 1] = bot;
      positions[bIdx * 3 + 2] = z;
    }
  }

  const indices: number[] = [];
  const pushQuad = (a: number, b: number, c: number, d: number) => {
    indices.push(a, b, c, a, c, d);
  };

  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      // Top sheet (+Y)
      pushQuad(a, c, d, b);
      // Bottom sheet (-Y)
      const ba = layerSize + a;
      const bb = layerSize + b;
      const bc = layerSize + c;
      const bd = layerSize + d;
      pushQuad(ba, bb, bd, bc);
    }
  }

  // Front & back hem walls
  for (let ix = 0; ix < nx; ix++) {
    const t0 = ix;
    const t1 = ix + 1;
    const b0 = layerSize + t0;
    const b1 = layerSize + t1;
    pushQuad(t0, t1, b1, b0);

    const ft0 = nz * cols + ix;
    const ft1 = ft0 + 1;
    const fb0 = layerSize + ft0;
    const fb1 = layerSize + ft1;
    pushQuad(ft0, fb0, fb1, ft1);
  }

  // Left & right side walls
  for (let iz = 0; iz < nz; iz++) {
    const lt0 = iz * cols;
    const lt1 = (iz + 1) * cols;
    const lb0 = layerSize + lt0;
    const lb1 = layerSize + lt1;
    pushQuad(lt0, lb0, lb1, lt1);

    const rt0 = iz * cols + nx;
    const rt1 = (iz + 1) * cols + nx;
    const rb0 = layerSize + rt0;
    const rb1 = layerSize + rt1;
    pushQuad(rt0, rt1, rb1, rb0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

let cachedPillowGeo: THREE.BufferGeometry | null = null;
let cachedThrowCushionGeo: THREE.BufferGeometry | null = null;
const cachedDuvetGeos = new Map<boolean, THREE.BufferGeometry>();
const cachedCuffGeos = new Map<boolean, THREE.BufferGeometry>();
const cachedThrowGeos = new Map<boolean, THREE.BufferGeometry>();

/** Returns cached soft plush main pillow geometry resting at mattress y=0 local. */
export function getPlushPillowGeometry(): THREE.BufferGeometry {
  if (cachedPillowGeo) return cachedPillowGeo;
  const nx = 18;
  const nz = 12;
  const halfW = BED_METRICS.pillowWidth / 2;
  const halfD = BED_METRICS.pillowDepth / 2;
  cachedPillowGeo = buildClosedSurfaceGrid(
    nx,
    nz,
    (ix) => -halfW + (ix / nx) * BED_METRICS.pillowWidth,
    (_, iz) => -halfD + (iz / nz) * BED_METRICS.pillowDepth,
    (x, z) => evaluatePillowHeight(x, z),
    () => 0
  );
  return cachedPillowGeo;
}

/** Returns cached cozy small accent cushion geometry. */
export function getThrowCushionGeometry(): THREE.BufferGeometry {
  if (cachedThrowCushionGeo) return cachedThrowCushionGeo;
  const nx = 12;
  const nz = 10;
  const w = 0.34;
  const d = 0.28;
  cachedThrowCushionGeo = buildClosedSurfaceGrid(
    nx,
    nz,
    (ix) => -w / 2 + (ix / nx) * w,
    (_, iz) => -d / 2 + (iz / nz) * d,
    (x, z) => {
      const ux = clamp01(Math.abs(x) / (w / 2));
      const uz = clamp01(Math.abs(z) / (d / 2));
      return Math.max(0.004, 0.11 * Math.pow(1 - ux * ux, 0.55) * Math.pow(1 - uz * uz, 0.55));
    },
    () => 0
  );
  return cachedThrowCushionGeo;
}

/**
 * Returns cached curved soft duvet geometry relative to mattressTopY (y = 0 -> 0.68 in bed space).
 */
export function getDuvetGeometry(occupied: boolean): THREE.BufferGeometry {
  const existing = cachedDuvetGeos.get(occupied);
  if (existing) return existing;
  const { duvetHalfWidth, duvetStartZ, duvetEndZ, mattressTopY } = BED_METRICS;
  const nx = 22;
  const nz = 20;
  const geo = buildClosedSurfaceGrid(
    nx,
    nz,
    (ix) => -duvetHalfWidth + (ix / nx) * (duvetHalfWidth * 2),
    (ix, iz) => {
      const x = -duvetHalfWidth + (ix / nx) * (duvetHalfWidth * 2);
      const neckCurve = Math.exp(-(((x + 0.04) / 0.24) ** 2)) * 0.03;
      const startZ = duvetStartZ + neckCurve * (1 - iz / nz);
      return startZ + (iz / nz) * (duvetEndZ - startZ);
    },
    (x, z) => evaluateDuvetTopY(x, z, occupied) - mattressTopY,
    (x, z) => {
      const ux = clamp01(Math.abs(x) / duvetHalfWidth);
      const overhang = ux > 0.85 ? smoothstep01((ux - 0.85) / 0.15) * 0.07 : 0;
      const vz = clamp01((z - duvetStartZ) / (duvetEndZ - duvetStartZ));
      const headCurve = 1 - smoothstep01(vz / 0.12);
      return -overhang - headCurve * 0.004;
    }
  );
  cachedDuvetGeos.set(occupied, geo);
  return geo;
}

/**
 * Returns cached turned-down cream sheet cuff hugging the chest opening of the duvet.
 */
export function getDuvetCuffGeometry(occupied: boolean): THREE.BufferGeometry {
  const existing = cachedCuffGeos.get(occupied);
  if (existing) return existing;
  const cuffHalfW = BED_METRICS.duvetHalfWidth - 0.015;
  const cuffDepth = 0.2;
  const { duvetStartZ, mattressTopY } = BED_METRICS;
  const nx = 22;
  const nz = 8;
  const geo = buildClosedSurfaceGrid(
    nx,
    nz,
    (ix) => -cuffHalfW + (ix / nx) * (cuffHalfW * 2),
    (ix, iz) => {
      const x = -cuffHalfW + (ix / nx) * (cuffHalfW * 2);
      const neckCurve = Math.exp(-(((x + 0.04) / 0.24) ** 2)) * 0.03;
      const z0 = duvetStartZ + neckCurve - 0.01;
      return z0 + (iz / nz) * cuffDepth;
    },
    (x, z) => {
      const ux = clamp01(Math.abs(x) / cuffHalfW);
      const neckCurve = Math.exp(-(((x + 0.04) / 0.24) ** 2)) * 0.03;
      const vz = clamp01((z - (duvetStartZ + neckCurve - 0.01)) / cuffDepth);
      const roll = Math.sin(vz * Math.PI) * 0.022 * Math.pow(Math.max(0, 1 - ux * ux), 0.35);
      return evaluateDuvetTopY(x, Math.max(duvetStartZ, z), occupied) - mattressTopY + 0.008 + roll;
    },
    (x, z) => evaluateDuvetTopY(x, Math.max(duvetStartZ, z), occupied) - mattressTopY - 0.025
  );
  cachedCuffGeos.set(occupied, geo);
  return geo;
}

/**
 * Returns cached warm coral foot-end knit throw conforming smoothly to the curved duvet.
 */
export function getDuvetThrowGeometry(occupied: boolean): THREE.BufferGeometry {
  const existing = cachedThrowGeos.get(occupied);
  if (existing) return existing;
  const throwHalfW = BED_METRICS.duvetHalfWidth - 0.02;
  const z0 = 0.56;
  const z1 = 0.92;
  const { mattressTopY } = BED_METRICS;
  const nx = 18;
  const nz = 8;
  const geo = buildClosedSurfaceGrid(
    nx,
    nz,
    (ix) => -throwHalfW + (ix / nx) * (throwHalfW * 2),
    (_, iz) => z0 + (iz / nz) * (z1 - z0),
    (x, z) => evaluateDuvetTopY(x, z, occupied) - mattressTopY + 0.011,
    (x, z) => evaluateDuvetTopY(x, z, occupied) - mattressTopY - 0.014
  );
  cachedThrowGeos.set(occupied, geo);
  return geo;
}
