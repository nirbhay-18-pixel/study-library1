/**
 * Seated Relax joint configuration for StudentCharacter (bench and sofa "Relax" poses).
 *
 * Character-local space: +Y up, +Z forward, +X character right.
 * Both palms rest flat on their matching thighs: the left palm on the left
 * thigh and the right palm on the right thigh, with fingers relaxed forward
 * along the thighs and the shoulders kept at their natural seated height.
 */
export const SEATED_RELAX_POSE = {
  leftArmRot: [-0.192, 0.717, 0.062] as const,
  leftForearmRot: [-0.403, 0, 0] as const,
  leftHandRot: [0.604, -0.277, 0.094] as const,
  rightArmRot: [-0.192, -0.717, -0.062] as const,
  rightForearmRot: [-0.403, 0, 0] as const,
  rightHandRot: [0.604, 0.277, -0.094] as const,
} as const;

export type EulerTriple = readonly [number, number, number];

export type RelaxTransitionContext = {
  activity?: string;
  seated: boolean;
};

/** Duration of the read/rest/standing Relax arm blend in seconds. */
export const RELAX_TRANSITION_DURATION_SECONDS = 0.32;

const TAU = Math.PI * 2;

function clampProgress(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Steps transition progress safely with clamped progress.
 * Invalid/non-positive delta times leave progress unchanged; large finite steps finish at 1.
 */
export function stepRelaxTransition(currentProgress: number, dt: number): number {
  const current = clampProgress(currentProgress);
  if (!Number.isFinite(dt) || dt <= 0) return current;
  return Math.min(1, current + dt / RELAX_TRANSITION_DURATION_SECONDS);
}

/** Smoothstep easing for progress in [0, 1]. */
export function easeRelaxTransition(progress: number): number {
  const t = clampProgress(progress);
  return t * t * (3 - 2 * t);
}

/** Shortest signed angular delta from `from` to `to`, in [-PI, PI]. */
export function shortestAngleDelta(from: number, to: number): number {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  const delta = (to - from) % TAU;
  if (delta > Math.PI) return delta - TAU;
  if (delta < -Math.PI) return delta + TAU;
  return delta;
}

/** Eased scalar interpolation between two Relax joint offsets (e.g. world shoulder height). */
export function blendRelaxScalar(from: number, to: number, progress: number): number {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return to;
  return from + (to - from) * easeRelaxTransition(progress);
}

// Relax, Read and standing share an upright character root and an X-tilted torso.
// Measure height above that root so moving the whole avatar carries both endpoints.
export function shoulderHeight(pivotY: number, tilt: number, localY: number, localZ: number) {
  return pivotY + Math.cos(tilt) * localY - Math.sin(tilt) * localZ;
}

export function shoulderLocalY(height: number, pivotY: number, tilt: number, localZ: number) {
  return (height - pivotY + Math.sin(tilt) * localZ) / Math.cos(tilt);
}

/** Eased shortest-angle Euler interpolation between two joint rotations. */
export function blendRelaxEuler(
  from: EulerTriple,
  to: EulerTriple,
  progress: number,
): [number, number, number] {
  const t = easeRelaxTransition(progress);
  return [
    from[0] + shortestAngleDelta(from[0], to[0]) * t,
    from[1] + shortestAngleDelta(from[1], to[1]) * t,
    from[2] + shortestAngleDelta(from[2], to[2]) * t,
  ];
}

/**
 * Limits limb-pose blending to Relax-related transitions:
 * read <-> rest and read/rest <-> unseated standing.
 * Sleep, eat, sit, study, watch, phone and play never activate it.
 */
export function shouldBlendRelaxTransition(
  previous: RelaxTransitionContext,
  next: RelaxTransitionContext,
): boolean {
  const previousRelax = previous.activity === 'read' || previous.activity === 'rest';
  const nextRelax = next.activity === 'read' || next.activity === 'rest';
  const previousStanding = previous.activity === undefined && !previous.seated;
  const nextStanding = next.activity === undefined && !next.seated;

  if (!(previousRelax || previousStanding) || !(nextRelax || nextStanding)) return false;
  return previous.activity !== next.activity || previous.seated !== next.seated;
}
