import { useFrame, useThree } from '@react-three/fiber';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import * as THREE from 'three';
import type { Item, Layout } from '../campus/catalog';
import type { World } from '../campus/world';
import { shortestAngleDelta } from './mobileControls';

export interface CameraViewState {
  yaw: number;
  pitch: number;
  distance: number;
}

export interface CameraBounds3D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface CameraBox3D {
  minX: number;
  maxX: number;
  minY?: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface CameraRelativeMovement {
  worldX: number;
  worldZ: number;
  characterYaw: number;
}

export interface ResolveCameraOptions {
  focus: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  distance: number;
  bounds: CameraBounds3D;
  obstacles?: readonly CameraBox3D[];
  minPitch?: number;
  maxPitch?: number;
  minDistance?: number;
  maxDistance?: number;
  obstaclePadding?: number;
  steps?: number;
  minScale?: number;
}

export const CAMERA_SENSITIVITY_STORAGE_KEY = 'studyhub_cam_sens';

const UI_OVERLAY_SELECTOR =
  'button, a, input, select, textarea, label, [role="button"], [role="slider"], [role="dialog"], .campus-pad, .campus-bar, .campus-action, .campus-food-dock, .campus-panel, .library-action-pill';

export function clampCameraSensitivity(value: number): number {
  if (!Number.isFinite(value)) return 1.0;
  return Math.max(0.4, Math.min(2.0, value));
}

export function loadCameraSensitivity(): number {
  if (typeof window === 'undefined') return 1.0;
  try {
    const raw = window.localStorage.getItem(CAMERA_SENSITIVITY_STORAGE_KEY);
    if (raw == null || raw === '') return 1.0;
    return clampCameraSensitivity(Number(raw));
  } catch {
    return 1.0;
  }
}

export function saveCameraSensitivity(value: number): number {
  const clamped = clampCameraSensitivity(value);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CAMERA_SENSITIVITY_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage quota / private mode failures
    }
  }
  return clamped;
}

/**
 * Converts camera-relative input (W = forward, D = strafe right) into world XZ velocity
 * direction and the matching character heading angle (`Math.atan2(worldX, worldZ)`).
 */
export function computeCameraRelativeMovement({
  strafe,
  forward,
  cameraYaw,
}: {
  strafe: number;
  forward: number;
  cameraYaw: number;
}): CameraRelativeMovement {
  const sinYaw = Math.sin(cameraYaw);
  const cosYaw = Math.cos(cameraYaw);
  const worldX = strafe * cosYaw - forward * sinYaw;
  const worldZ = -strafe * sinYaw - forward * cosYaw;
  return {
    worldX,
    worldZ,
    characterYaw: Math.atan2(worldX, worldZ),
  };
}

/**
 * Resolves a third-person orbit camera position around `focus` while clamping inside
 * room/world `bounds` (walls, floor, ceiling) and pulling inward smoothly ahead of any
 * obstructing 3D AABB `obstacles` (furniture, beds, buildings, trees).
 */
export function resolveObstructedCameraPosition({
  focus,
  yaw,
  pitch,
  distance,
  bounds,
  obstacles = [],
  minPitch = -0.16,
  maxPitch = 1.18,
  minDistance = 0.55,
  maxDistance = 11.5,
  obstaclePadding = 0.22,
  steps = 16,
  minScale = 0.08,
}: ResolveCameraOptions): { x: number; y: number; z: number; distance: number; obstructed: boolean } {
  const safeDist = Math.max(minDistance, Math.min(maxDistance, distance));
  const safePitch = Math.max(minPitch, Math.min(maxPitch, pitch));

  const horizontal = Math.cos(safePitch) * safeDist;
  const vertical = Math.sin(safePitch) * safeDist;

  const dirX = Math.sin(yaw) * horizontal;
  const dirZ = Math.cos(yaw) * horizontal;
  const dirY = vertical;

  let scale = 1.0;
  if (dirX > 1e-6) scale = Math.min(scale, (bounds.maxX - focus.x) / dirX);
  else if (dirX < -1e-6) scale = Math.min(scale, (bounds.minX - focus.x) / dirX);

  if (dirZ > 1e-6) scale = Math.min(scale, (bounds.maxZ - focus.z) / dirZ);
  else if (dirZ < -1e-6) scale = Math.min(scale, (bounds.minZ - focus.z) / dirZ);

  if (dirY > 1e-6) scale = Math.min(scale, (bounds.maxY - focus.y) / dirY);
  else if (dirY < -1e-6) scale = Math.min(scale, (bounds.minY - focus.y) / dirY);

  scale = Math.max(minScale, Math.min(1.0, scale));
  let obstructed = scale < 0.999;

  if (obstacles.length > 0 && steps > 0) {
    const activeObstacles = obstacles.filter((box) => {
      if (box.maxY > 1.35) return true;
      const enclosesFocus =
        focus.x >= box.minX - obstaclePadding - 0.15 &&
        focus.x <= box.maxX + obstaclePadding + 0.15 &&
        focus.z >= box.minZ - obstaclePadding - 0.15 &&
        focus.z <= box.maxZ + obstaclePadding + 0.15;
      return !enclosesFocus;
    });

    const pointBlocked = (t: number) => {
      const px = focus.x + dirX * t;
      const py = focus.y + dirY * t;
      const pz = focus.z + dirZ * t;
      return activeObstacles.some((box) => {
        const minY = box.minY ?? -0.5;
        const topPad = box.maxY > 1.35 ? 0.15 : 0.04;
        return (
          px >= box.minX - obstaclePadding &&
          px <= box.maxX + obstaclePadding &&
          pz >= box.minZ - obstaclePadding &&
          pz <= box.maxZ + obstaclePadding &&
          py >= minY - 0.12 &&
          py <= box.maxY + topPad
        );
      });
    };

    for (let i = 1; i <= steps; i++) {
      const t = (i / steps) * scale;
      if (pointBlocked(t)) {
        // Binary refine between previous clear sample and this blocked sample
        let lo = ((i - 1) / steps) * scale;
        let hi = t;
        for (let iter = 0; iter < 5; iter++) {
          const mid = (lo + hi) * 0.5;
          if (pointBlocked(mid)) hi = mid;
          else lo = mid;
        }
        scale = Math.max(minScale, lo);
        obstructed = true;
        break;
      }
    }
  }

  const finalX = Math.max(bounds.minX, Math.min(bounds.maxX, focus.x + dirX * scale));
  const finalY = Math.max(bounds.minY, Math.min(bounds.maxY, focus.y + dirY * scale));
  const finalZ = Math.max(bounds.minZ, Math.min(bounds.maxZ, focus.z + dirZ * scale));
  const finalDist = Math.hypot(finalX - focus.x, finalY - focus.y, finalZ - focus.z);

  return {
    x: finalX,
    y: finalY,
    z: finalZ,
    distance: finalDist,
    obstructed,
  };
}

function rotatedItemSize(kind: Item['kind'], turn: number, baseW: number, baseD: number): [number, number] {
  const oddTurn = ((turn % 2) + 2) % 2 === 1;
  void kind;
  return oddTurn ? [baseD, baseW] : [baseW, baseD];
}

function furnitureCameraBoxesForItem(
  item: Item,
  catalogSizes: Record<Item['kind'], readonly [number, number, ...unknown[]]>,
): CameraBox3D[] {
  const [bw, bd] = catalogSizes[item.kind];
  const [w, d] = rotatedItemSize(item.kind, item.turn, bw, bd);
  const hw = w * 0.5;
  const hd = d * 0.5;

  if (item.kind === 'bed') {
    // Low mattress keeps elevated views open over the bed, while tall headboard blocks behind-head clipping
    const yaw = (item.turn * Math.PI) / 2;
    const headLocalZ = -bd * 0.5 + 0.1;
    const headCx = item.x + headLocalZ * Math.sin(yaw);
    const headCz = item.z + headLocalZ * Math.cos(yaw);
    const oddTurn = ((item.turn % 2) + 2) % 2 === 1;
    const headHw = oddTurn ? 0.14 : bw * 0.5;
    const headHd = oddTurn ? bw * 0.5 : 0.14;
    return [
      {
        minX: item.x - hw,
        maxX: item.x + hw,
        minY: 0,
        maxY: 0.62,
        minZ: item.z - hd,
        maxZ: item.z + hd,
      },
      {
        minX: headCx - headHw,
        maxX: headCx + headHw,
        minY: 0,
        maxY: 1.24,
        minZ: headCz - headHd,
        maxZ: headCz + headHd,
      },
    ];
  }

  const maxYMap: Record<Item['kind'], number> = {
    tv: 2.12,
    shelf: 2.08,
    lamp: 2.08,
    plant: 1.38,
    sofa: 0.98,
    chair: 0.94,
    dining: 0.82,
    table: 0.82,
    console: 0.92,
    bed: 0.62,
  };

  return [
    {
      minX: item.x - hw,
      maxX: item.x + hw,
      minY: 0,
      maxY: maxYMap[item.kind],
      minZ: item.z - hd,
      maxZ: item.z + hd,
    },
  ];
}

/**
 * Builds camera collision `bounds` (walls/floor/ceiling) and `obstacles` (furniture, beds,
 * outdoor buildings, fountain, trees, pillars) for either the outdoor Plaza or an indoor Room.
 */
export function createCampusCameraBoxes({
  world,
  layout,
  catalogSizes,
}: {
  world: World;
  layout: Layout | null;
  catalogSizes: Record<Item['kind'], readonly [number, number, ...unknown[]]>;
}): { bounds: CameraBounds3D; obstacles: CameraBox3D[] } {
  const isOutdoor = !layout;
  const bounds: CameraBounds3D = {
    minX: -world.width * 0.5 + (isOutdoor ? 0.55 : 0.42),
    maxX: world.width * 0.5 - (isOutdoor ? 0.55 : 0.42),
    minY: 0.42,
    maxY: isOutdoor ? 22.0 : 3.15,
    minZ: -world.length * 0.5 + (isOutdoor ? 0.55 : 0.42),
    maxZ: world.length * 0.5 - (isOutdoor ? 0.55 : 0.42),
  };

  if (layout) {
    const obstacles: CameraBox3D[] = [];
    for (const item of layout.items) {
      obstacles.push(...furnitureCameraBoxesForItem(item, catalogSizes));
    }
    return { bounds, obstacles };
  }

  // Outdoor campus world.obstacles: infer realistic heights from dimensions/positions
  const obstacles: CameraBox3D[] = world.obstacles.map((box) => {
    const x = (box.minX + box.maxX) * 0.5;
    const z = (box.minZ + box.maxZ) * 0.5;
    const w = box.maxX - box.minX;
    const d = box.maxZ - box.minZ;
    let maxY = 2.0;
    if (w >= 10 && d >= 6) {
      // Main Study Library & Relax Room buildings + pitched roof clearance
      maxY = 6.8;
    } else if (Math.abs(x) < 3 && Math.abs(z - 2) < 1) {
      // Central fountain basin + statue spire
      maxY = 2.05;
    } else if (w <= 0.8 && d <= 0.8) {
      // Porch pillars / lamp posts
      maxY = z < -5 ? 3.8 : 4.1;
    } else if (w >= 1.5 && d >= 1.5) {
      // Decorative campus trees
      maxY = 4.6;
    } else if (Math.abs(z + 6.4) < 1) {
      // Building entrance name signs
      maxY = 2.35;
    } else if (w >= 1.7 && d <= 1.2) {
      // Courtyard benches / planters
      maxY = 1.05;
    }
    return {
      minX: box.minX,
      maxX: box.maxX,
      minY: 0,
      maxY: box.maxY ?? maxY,
      minZ: box.minZ,
      maxZ: box.maxZ,
    };
  });

  return { bounds, obstacles };
}

/**
 * Computes the character-centered camera look target adjusted for posture/activity:
 * standing (upper body), sitting/resting (seated torso), eating (face + hand + dish),
 * or sleeping (lowered to frame bed, blanket, and sleeping character clearly).
 */
export function resolveCampusCameraFocus({
  x,
  z,
  yaw,
  seated,
  sleeping,
  action,
}: {
  x: number;
  z: number;
  yaw: number;
  seated: boolean;
  sleeping: boolean;
  action?: string;
}): { x: number; y: number; z: number } {
  if (sleeping) {
    return { x, y: 0.82, z };
  }
  if (action === 'eat') {
    return {
      x: x + Math.sin(yaw) * 0.22,
      y: 1.12,
      z: z + Math.cos(yaw) * 0.22,
    };
  }
  if (seated || Boolean(action)) {
    return {
      x: x + Math.sin(yaw) * 0.1,
      y: 1.08,
      z: z + Math.cos(yaw) * 0.1,
    };
  }
  return { x, y: 1.24, z };
}

function isUiOverlayTarget(target: EventTarget | null, canvas: HTMLCanvasElement): boolean {
  if (!(target instanceof Node)) return true;
  if (!canvas.contains(target)) return true;
  if (target instanceof Element && target.closest(UI_OVERLAY_SELECTOR)) return true;
  return false;
}

export interface UseThirdPersonCameraControlsOptions {
  stageRef: RefObject<HTMLElement | null>;
  targetRef: MutableRefObject<CameraViewState>;
  sensitivity: number;
  minPitch?: number;
  maxPitch?: number;
  minDistance?: number;
  maxDistance?: number;
  enabled?: boolean;
  dragThresholdPx?: number;
}

/**
 * Shared desktop + mobile input controller for 360-degree third-person camera orbit & zoom:
 * - Desktop: left-click OR right-click drag on canvas rotates yaw & pitch, suppresses context menu,
 *   and mouse wheel zooms smoothly without moving the character.
 * - Mobile: touch drag on canvas rotates yaw & pitch, two-finger pinch zooms smoothly, and touches
 *   starting on UI buttons, dialogs, or movement joystick are strictly ignored.
 */
export function useThirdPersonCameraControls({
  stageRef,
  targetRef,
  sensitivity,
  minPitch = -0.14,
  maxPitch = 1.15,
  minDistance = 0.65,
  maxDistance = 10.0,
  enabled = true,
  dragThresholdPx = 6,
}: UseThirdPersonCameraControlsOptions) {
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchDistanceRef = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const didDragRef = useRef(false);

  const sensitivityRef = useRef(sensitivity);
  sensitivityRef.current = sensitivity;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const limitsRef = useRef({ minPitch, maxPitch, minDistance, maxDistance });
  limitsRef.current = { minPitch, maxPitch, minDistance, maxDistance };

  const [stageEl, setStageEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (stageRef.current !== stageEl) {
      setStageEl(stageRef.current);
    }
  });

  const clearPointers = useCallback(() => {
    pointersRef.current.clear();
    pinchDistanceRef.current = null;
    originRef.current = null;
    didDragRef.current = false;
  }, []);

  useEffect(() => {
    if (!stageEl) return;

    const handleWheel = (event: WheelEvent) => {
      if (!enabledRef.current) return;
      const canvas = stageEl.querySelector('canvas');
      if (!canvas || isUiOverlayTarget(event.target, canvas)) return;
      event.preventDefault();
      const { minDistance: minD, maxDistance: maxD } = limitsRef.current;
      const zoomScale = 0.0028 * (0.65 + sensitivityRef.current * 0.35);
      targetRef.current.distance = THREE.MathUtils.clamp(
        targetRef.current.distance + event.deltaY * zoomScale,
        minD,
        maxD,
      );
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (!enabledRef.current) return;
      const canvas = stageEl.querySelector('canvas');
      if (canvas && !isUiOverlayTarget(event.target, canvas) && event.cancelable) {
        event.preventDefault();
      }
    };

    stageEl.addEventListener('wheel', handleWheel, { passive: false });
    stageEl.addEventListener('touchmove', handleTouchMove, { passive: false });
    return () => {
      stageEl.removeEventListener('wheel', handleWheel);
      stageEl.removeEventListener('touchmove', handleTouchMove);
    };
  }, [stageEl, targetRef]);

  useEffect(() => {
    const handleVisibilityOrBlur = () => clearPointers();
    window.addEventListener('blur', handleVisibilityOrBlur);
    document.addEventListener('visibilitychange', handleVisibilityOrBlur);
    return () => {
      window.removeEventListener('blur', handleVisibilityOrBlur);
      document.removeEventListener('visibilitychange', handleVisibilityOrBlur);
    };
  }, [clearPointers]);

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!enabledRef.current) return;
      const canvas = event.currentTarget.querySelector('canvas');
      if (!canvas || isUiOverlayTarget(event.target, canvas)) return;
      if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 2) return;

      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      originRef.current = { x: event.clientX, y: event.clientY };
      didDragRef.current = false;

      try {
        if (!canvas.hasPointerCapture(event.pointerId)) {
          canvas.setPointerCapture(event.pointerId);
        }
      } catch {
        // Fallback if synthetic or embedded pointer cannot capture
      }

      if (pointersRef.current.size === 2) {
        const [a, b] = Array.from(pointersRef.current.values());
        pinchDistanceRef.current = Math.hypot(b.x - a.x, b.y - a.y);
      }
    },
    [],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!enabledRef.current) return;
      const prev = pointersRef.current.get(event.pointerId);
      if (!prev) return;

      const dx = event.clientX - prev.x;
      const dy = event.clientY - prev.y;
      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (originRef.current) {
        const total = Math.hypot(
          event.clientX - originRef.current.x,
          event.clientY - originRef.current.y,
        );
        if (total > dragThresholdPx) {
          didDragRef.current = true;
        }
      }

      const { minPitch: minP, maxPitch: maxP, minDistance: minD, maxDistance: maxD } =
        limitsRef.current;

      if (pointersRef.current.size === 1) {
        const baseScale = event.pointerType === 'mouse' ? 1.0 : 1.32;
        const factor = baseScale * sensitivityRef.current;
        targetRef.current.yaw -= dx * 0.0056 * factor;
        targetRef.current.pitch = THREE.MathUtils.clamp(
          targetRef.current.pitch + dy * 0.0042 * factor,
          minP,
          maxP,
        );
      } else if (pointersRef.current.size >= 2) {
        const [a, b] = Array.from(pointersRef.current.values());
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        if (pinchDistanceRef.current !== null) {
          const delta = pinchDistanceRef.current - dist;
          const pinchFactor = 0.014 * (0.7 + sensitivityRef.current * 0.3);
          targetRef.current.distance = THREE.MathUtils.clamp(
            targetRef.current.distance + delta * pinchFactor,
            minD,
            maxD,
          );
        }
        pinchDistanceRef.current = dist;
        didDragRef.current = true;
      }
    },
    [dragThresholdPx, targetRef],
  );

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) {
      pinchDistanceRef.current = null;
    }
    if (didDragRef.current && typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (pointersRef.current.size === 0) {
          didDragRef.current = false;
        }
      }, 0);
    }
    const canvas = event.currentTarget.querySelector('canvas');
    try {
      if (canvas && canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore synthetic / uncaptured release
    }
  }, []);

  const onContextMenu = useCallback((event: React.MouseEvent<HTMLElement>) => {
    const canvas = event.currentTarget.querySelector('canvas');
    if (canvas && !isUiOverlayTarget(event.target, canvas)) {
      event.preventDefault();
    }
  }, []);

  return useMemo(
    () => ({
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onContextMenu,
      didDragRef,
      clearPointers,
    }),
    [clearPointers, onContextMenu, onPointerDown, onPointerMove, onPointerUp],
  );
}

export interface SharedThirdPersonCameraProps {
  focusPoint: { x: number; y: number; z: number } | (() => { x: number; y: number; z: number });
  targetRef: MutableRefObject<CameraViewState>;
  currentYawRef: MutableRefObject<number>;
  bounds: CameraBounds3D | ((focus: { x: number; y: number; z: number }) => CameraBounds3D);
  obstacles?: readonly CameraBox3D[];
  minPitch?: number;
  maxPitch?: number;
  minDistance?: number;
  maxDistance?: number;
  obstaclePadding?: number;
  steps?: number;
  onCameraStateChange?: (state: CameraViewState) => void;
}

/**
 * Reusable React Three Fiber third-person camera controller shared by Central Plaza,
 * Relax Room / Private Rooms, and Study Library. Smoothly orbits around the dynamic focus
 * target, pulls in quickly when obstructed by walls/furniture/buildings, eases gently back
 * out once clear, and never forces or locks the user's viewing angle.
 */
export function SharedThirdPersonCamera({
  focusPoint,
  targetRef,
  currentYawRef,
  bounds,
  obstacles = [],
  minPitch = -0.14,
  maxPitch = 1.15,
  minDistance = 0.65,
  maxDistance = 10.0,
  obstaclePadding = 0.22,
  steps = 16,
  onCameraStateChange,
}: SharedThirdPersonCameraProps) {
  const { camera } = useThree();
  const focusRef = useRef(new THREE.Vector3(0, 1.24, 0));
  const smoothPitchRef = useRef(targetRef.current.pitch);
  const smoothDistRef = useRef(targetRef.current.distance);
  const resolvedDistRef = useRef(THREE.MathUtils.clamp(targetRef.current.distance, minDistance, maxDistance));
  const desiredCameraRef = useRef(new THREE.Vector3(0, 2.2, 4.2));
  const hasPlacedCameraRef = useRef(false);
  const lastNotifyAtRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const firstFrame = !hasPlacedCameraRef.current;
    const orbitAlpha = firstFrame ? 1 : 1 - Math.exp(-18 * dt);
    const followAlpha = firstFrame ? 1 : 1 - Math.exp(-10 * dt);

    const target = targetRef.current;
    const clampedPitch = THREE.MathUtils.clamp(target.pitch, minPitch, maxPitch);
    const clampedDist = THREE.MathUtils.clamp(target.distance, minDistance, maxDistance);

    if (firstFrame) {
      currentYawRef.current = target.yaw;
      smoothPitchRef.current = clampedPitch;
      smoothDistRef.current = clampedDist;
    } else {
      currentYawRef.current += shortestAngleDelta(currentYawRef.current, target.yaw) * orbitAlpha;
      smoothPitchRef.current += (clampedPitch - smoothPitchRef.current) * orbitAlpha;
      smoothDistRef.current += (clampedDist - smoothDistRef.current) * orbitAlpha;
    }

    const nextFocus = typeof focusPoint === 'function' ? focusPoint() : focusPoint;
    if (firstFrame) {
      focusRef.current.set(nextFocus.x, nextFocus.y, nextFocus.z);
    } else {
      focusRef.current.lerp(
        desiredCameraRef.current.set(nextFocus.x, nextFocus.y, nextFocus.z),
        followAlpha,
      );
    }

    const activeBounds = typeof bounds === 'function' ? bounds(focusRef.current) : bounds;

    const resolved = resolveObstructedCameraPosition({
      focus: focusRef.current,
      yaw: currentYawRef.current,
      pitch: smoothPitchRef.current,
      distance: smoothDistRef.current,
      bounds: activeBounds,
      obstacles,
      minPitch,
      maxPitch,
      minDistance,
      maxDistance,
      obstaclePadding,
      steps,
    });

    if (firstFrame) {
      resolvedDistRef.current = resolved.distance;
    } else {
      // Asymmetric distance smoothing: pull in fast ahead of obstacles, ease back out smoothly
      const distDiff = resolved.distance - resolvedDistRef.current;
      const distRate = distDiff < -0.02 ? 22 : 8;
      const distAlpha = 1 - Math.exp(-distRate * dt);
      resolvedDistRef.current += distDiff * distAlpha;
    }

    const safePitch = Math.max(minPitch, Math.min(maxPitch, smoothPitchRef.current));
    const horizontal = Math.cos(safePitch) * resolvedDistRef.current;
    const targetCamX = THREE.MathUtils.clamp(
      focusRef.current.x + Math.sin(currentYawRef.current) * horizontal,
      activeBounds.minX,
      activeBounds.maxX,
    );
    const targetCamY = THREE.MathUtils.clamp(
      focusRef.current.y + Math.sin(safePitch) * resolvedDistRef.current,
      activeBounds.minY,
      activeBounds.maxY,
    );
    const targetCamZ = THREE.MathUtils.clamp(
      focusRef.current.z + Math.cos(currentYawRef.current) * horizontal,
      activeBounds.minZ,
      activeBounds.maxZ,
    );

    desiredCameraRef.current.set(targetCamX, targetCamY, targetCamZ);
    if (firstFrame) {
      camera.position.copy(desiredCameraRef.current);
      hasPlacedCameraRef.current = true;
    } else {
      camera.position.lerp(desiredCameraRef.current, Math.min(1, followAlpha * 1.35));
    }
    camera.lookAt(focusRef.current);

    if (onCameraStateChange) {
      const now = performance.now();
      if (now - lastNotifyAtRef.current > 240) {
        lastNotifyAtRef.current = now;
        onCameraStateChange({
          yaw: target.yaw,
          pitch: clampedPitch,
          distance: clampedDist,
        });
      }
    }
  });

  useEffect(() => {
    return () => {
      if (onCameraStateChange) {
        onCameraStateChange({
          yaw: targetRef.current.yaw,
          pitch: THREE.MathUtils.clamp(targetRef.current.pitch, minPitch, maxPitch),
          distance: THREE.MathUtils.clamp(targetRef.current.distance, minDistance, maxDistance),
        });
      }
    };
  }, [maxDistance, maxPitch, minDistance, minPitch, onCameraStateChange, targetRef]);

  return null;
}
