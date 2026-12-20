import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as T from 'three';
import { DoorOpen, MapPin, Moon, RotateCcw, SlidersHorizontal, Sun, X } from 'lucide-react';
import Library3D, { createSharedAssets, StudentCharacter } from '../components/Library3D';
import VirtualJoystick from '../components/VirtualJoystick';
import { useAuthStore } from '../stores/useAuthStore';
import { combineMovementInputs, shortestAngleDelta } from '../utils/mobileControls';
import {
  SharedThirdPersonCamera,
  computeCameraRelativeMovement,
  createCampusCameraBoxes,
  loadCameraSensitivity,
  resolveCampusCameraFocus,
  saveCameraSensitivity,
  useThirdPersonCameraControls,
  type CameraViewState,
} from '../utils/thirdPersonCamera';
import {
  CAMPUS_BENCHES,
  CAMPUS_DOOR_EXIT_COURTYARD_Z,
  CAMPUS_DOOR_EXIT_SPAWN_Z,
  CAMPUS_FOYER_TRIGGER_Z,
  DOOR_AUTO_CLOSE_MS,
  DOOR_PASS_CLOSE_MS,
  benchToItem,
  distance,
  doors,
  findCampusBench,
  getCampusElevation,
  getInteriorDoorElevation,
  isClearOfPlayers,
  plaza,
  walk,
  type PlayerCollider,
  type World,
} from './world';
import { Scenery } from './Scenery';
import { useNetwork, type Peer } from './useNetwork';
import { PEER_STALE_MS, Peers, type SmoothedPeerState } from './Peers';
import { Activities } from './ActivityPanel';
import {
  benchPose,
  nearby,
  nearbyBench,
  poseFor,
  prompts,
  transform,
  type Pose,
} from './activities';
import { SeatPicker } from './SeatPicker';
import {
  defaultSeatFor,
  hasOtherSeatOccupant,
  seatChoices,
  seatKindForItem,
  seatToken,
  type SeatSlot,
} from './seating';
import { Builder } from './Builder';
import { Directory, RoomInfo } from './Directory';
import { admit, loungeId, rpc, type Room, type TV, type Visit } from './rooms';
import { catalog, initialLayout, bounds, type Item, type Layout } from './catalog';
import { Interior, Screen, ServedDish, SleepBlanket } from './Interior';
import { SLEEP_BODY_TRANSFORM, stepSleepTransition } from './sleepPose';
import './campus.css';

const DEFAULT_OUTDOOR_CAMERA: CameraViewState = { yaw: 0, pitch: 0.36, distance: 5.8 };
const DEFAULT_INDOOR_CAMERA: CameraViewState = { yaw: 0, pitch: 0.34, distance: 4.1 };

function controls(x: number, z: number) {
  return {
    x,
    z,
    yaw: Math.PI,
    moving: false,
    keys: new Set<string>(),
    stick: { x: 0, y: 0 },
    touch: new Set<'up' | 'down' | 'left' | 'right'>(),
  };
}
type Input = ReturnType<typeof controls>;
type AutoWalk = {
  targetX: number;
  targetZ: number;
  doorIdx: 0 | 1;
  mode: 'enter' | 'exit' | 'room-exit';
};

function collectActivePlayerColliders(
  peers: ReadonlyMap<string, Peer>,
  smoothedPeers: ReadonlyMap<string, SmoothedPeerState>,
  layout: Layout | null,
  roomId?: string,
  rosterIds?: ReadonlySet<string>,
  now = Date.now(),
): PlayerCollider[] | undefined {
  if (peers.size === 0) return undefined;
  let colliders: PlayerCollider[] | undefined;
  for (const peer of peers.values()) {
    if (!Number.isFinite(peer.x) || !Number.isFinite(peer.z)) continue;
    if (!Number.isFinite(peer.seen) || now - peer.seen >= PEER_STALE_MS) continue;
    if (roomId !== undefined && peer.room !== roomId) continue;
    if (rosterIds !== undefined && !rosterIds.has(peer.id)) continue;

    const smoothed = smoothedPeers.get(peer.id);
    if (smoothed && (roomId === undefined || smoothed.room === roomId)) {
      if (smoothed.sleeping) continue;
      if (!colliders) colliders = [];
      colliders.push({
        prevX: smoothed.prevX,
        prevZ: smoothed.prevZ,
        x: smoothed.x,
        z: smoothed.z,
      });
      continue;
    }

    const item = layout ? layout.items.find((i) => i.id === peer.item) : findCampusBench(peer.item);
    const body = transform(peer, peer.activity ? { action: peer.activity, item, seat: peer.seat } : null);
    if (body.sleeping) continue;
    if (!colliders) colliders = [];
    colliders.push({
      prevX: body.x,
      prevZ: body.z,
      x: body.x,
      z: body.z,
    });
  }
  return colliders;
}

function Walker({
  p,
  world,
  near,
  paused,
  layout,
  pose,
  food,
  foodAt,
  peers,
  roomId,
  rosterIds,
  smoothedPeersRef,
  cameraTargetRef,
  cameraYawRef,
  doorMaskRef,
  roomDoorOpenRef,
  autoWalkRef,
  exitWalkLockUntilRef,
  onDoorAutoClose,
  onAutoEnterDoor,
  onAutoOpenPlazaDoor,
  onAutoOpenRoomDoor,
  onAutoExitRoom,
  onAutoWalkDone,
}: {
  peers: ReturnType<typeof useNetwork>['peers'];
  roomId?: string;
  rosterIds?: ReadonlySet<string>;
  smoothedPeersRef: MutableRefObject<Map<string, SmoothedPeerState>>;
  layout: Layout | null;
  pose: Pose | null;
  food: string;
  foodAt: number;
  p: Input;
  world: World;
  near: (value: number) => void;
  paused: boolean;
  cameraTargetRef: MutableRefObject<CameraViewState>;
  cameraYawRef: MutableRefObject<number>;
  doorMaskRef: MutableRefObject<number>;
  roomDoorOpenRef: MutableRefObject<boolean>;
  autoWalkRef: MutableRefObject<AutoWalk | null>;
  exitWalkLockUntilRef: MutableRefObject<number>;
  onDoorAutoClose: (nextMask: number) => void;
  onAutoEnterDoor?: (idx: 0 | 1) => void;
  onAutoOpenPlazaDoor?: (idx: 0 | 1) => void;
  onAutoOpenRoomDoor?: () => void;
  onAutoExitRoom?: () => void;
  onAutoWalkDone?: (done: AutoWalk) => void;
}) {
  const profile = useAuthStore((s) => s.profile);
  const group = useRef<T.Group>(null!);
  const sleepTiltRef = useRef<T.Group>(null);
  const sleepSpinRef = useRef<T.Group>(null);
  const sleepBlendRef = useRef(0);
  const sleepRevealRef = useRef(0);
  const wakingGlideRef = useRef(false);
  const moving = useRef(false);
  const last = useRef(-1);
  const autoEnteredRef = useRef(false);
  const autoRoomExitedRef = useRef(false);
  const autoOpenedPlazaRef = useRef<[boolean, boolean]>([false, false]);
  const autoOpenedRoomRef = useRef(false);
  const body = transform(p, pose);
  const wasSleepingRef = useRef(body.sleeping);
  const focusPointRef = useRef(
    resolveCampusCameraFocus({
      x: body.x,
      z: body.z,
      yaw: body.yaw,
      seated: body.seated,
      sleeping: body.sleeping,
      action: pose?.action,
    }),
  );
  const assets = useMemo(() => createSharedAssets(2), []);
  useEffect(() => () => assets.dispose(), [assets]);
  const cameraColliders = useMemo(
    () => createCampusCameraBoxes({ world, layout, catalogSizes: catalog }),
    [world, layout],
  );
  const getFocusPoint = useCallback(() => focusPointRef.current, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const out = world === plaza;
    let combinedDoorMask = out ? doorMaskRef.current : 0;
    let combinedRoomDoor = !out && roomDoorOpenRef.current;
    {
      const now = Date.now();
      for (const peer of peers.current.values()) {
        if (now - peer.seen < 65_000 && peer.doorOpen) {
          if (out) combinedDoorMask |= peer.doorOpen;
          else if ((peer.doorOpen & 1) !== 0) combinedRoomDoor = true;
        }
      }
    }

    const { strafe, forward, intensity } = combineMovementInputs({
      keys: p.keys,
      joystickX: p.stick.x,
      joystickY: p.stick.y,
      touchDirections: p.touch,
    });
    const exitWalkLocked =
      !paused &&
      autoWalkRef.current?.mode === 'exit' &&
      Date.now() < exitWalkLockUntilRef.current;
    const manualInput = !paused && !exitWalkLocked && intensity > 0.02;
    if (manualInput && autoWalkRef.current) {
      // Cancel automatic entrance/exit walkout immediately if the user takes manual control
      autoWalkRef.current = null;
    }

    let walkMask = out ? combinedDoorMask : combinedRoomDoor ? 1 : 0;
    let autoMoving = false;
    if (manualInput) {
      const step = (p.keys.has('ShiftLeft') || p.keys.has('ShiftRight') ? 6 : 4) * dt;
      const { worldX, worldZ, characterYaw } = computeCameraRelativeMovement({
        strafe,
        forward,
        cameraYaw: cameraYawRef.current,
      });
      const candX = p.x + worldX * step;
      const candZ = p.z + worldZ * step;
      if (out && worldZ < -0.05) {
        doors.forEach((d, idx) => {
          if (Math.abs(candX - d.x) <= 1.65 && candZ <= -6.35) {
            if (!autoOpenedPlazaRef.current[idx]) {
              autoOpenedPlazaRef.current[idx] = true;
              if ((doorMaskRef.current & (1 << idx)) === 0) {
                onAutoOpenPlazaDoor?.(idx as 0 | 1);
              }
              walkMask |= 1 << idx;
            }
          }
        });
      } else if (!out && worldZ > 0.05) {
        if (Math.abs(candX) <= 1.25 && candZ >= world.length / 2 - 1.15) {
          if (!autoOpenedRoomRef.current) {
            autoOpenedRoomRef.current = true;
            if (!roomDoorOpenRef.current) {
              onAutoOpenRoomDoor?.();
            }
            walkMask = 1;
          }
        }
      }
      if (out) {
        doors.forEach((d, idx) => {
          if (p.z > -5.5 || Math.abs(p.x - d.x) > 2.4) autoOpenedPlazaRef.current[idx] = false;
        });
      } else if (p.z < world.length / 2 - 1.65) {
        autoOpenedRoomRef.current = false;
      }
      const playerColliders = collectActivePlayerColliders(
        peers.current,
        smoothedPeersRef.current,
        layout,
        roomId,
        rosterIds,
      );
      walk(p, worldX * step, worldZ * step, world, walkMask, playerColliders);
      p.yaw += shortestAngleDelta(p.yaw, characterYaw) * Math.min(1, dt * 16);
    } else if (!paused && autoWalkRef.current) {
      const aw = autoWalkRef.current;
      const dx = aw.targetX - p.x;
      const dz = aw.targetZ - p.z;
      const dist = Math.hypot(dx, dz);
      const reached =
        dist < 0.25 ||
        (aw.mode === 'enter' && Math.abs(p.x - aw.targetX) < 1.65 && p.z <= CAMPUS_FOYER_TRIGGER_Z) ||
        (aw.mode === 'room-exit' && p.z >= world.length / 2 + 0.68);
      if (reached) {
        autoWalkRef.current = null;
        if (aw.mode === 'enter') autoEnteredRef.current = true;
        if (aw.mode === 'room-exit') autoRoomExitedRef.current = true;
        onAutoWalkDone?.(aw);
      } else {
        autoMoving = true;
        const speed = 3.6 * dt;
        const dirX = dx / dist;
        const dirZ = dz / dist;
        const stepLen = Math.min(speed, dist);
        const mask =
          aw.mode === 'room-exit'
            ? 1
            : out
              ? combinedDoorMask | (1 << aw.doorIdx)
              : walkMask;
        walk(p, dirX * stepLen, dirZ * stepLen, world, mask);
        p.yaw += shortestAngleDelta(p.yaw, Math.atan2(dirX, dirZ)) * Math.min(1, dt * 16);
      }
    }
    moving.current = p.moving = manualInput || autoMoving;

    const nextBody = transform(p, pose);
    const prevSleeping = wasSleepingRef.current;
    wasSleepingRef.current = nextBody.sleeping;
    if (prevSleeping && !nextBody.sleeping) {
      wakingGlideRef.current = true;
    }

    sleepBlendRef.current = stepSleepTransition(sleepBlendRef.current, nextBody.sleeping, dt);
    const rawSleep = sleepBlendRef.current;
    const easedSleep = rawSleep * rawSleep * (3 - 2 * rawSleep);
    sleepRevealRef.current = T.MathUtils.clamp((easedSleep - 0.15) / 0.85, 0, 1);

    if (sleepTiltRef.current) {
      sleepTiltRef.current.position.set(
        SLEEP_BODY_TRANSFORM.offsetX * easedSleep,
        SLEEP_BODY_TRANSFORM.offsetY * easedSleep,
        SLEEP_BODY_TRANSFORM.offsetZ * easedSleep,
      );
      sleepTiltRef.current.rotation.x = SLEEP_BODY_TRANSFORM.tiltX * easedSleep;
    }
    if (sleepSpinRef.current) {
      sleepSpinRef.current.rotation.y = SLEEP_BODY_TRANSFORM.sideYaw * easedSleep;
    }

    const elevation = out
      ? getCampusElevation(nextBody.x, nextBody.z)
      : getInteriorDoorElevation(nextBody.x, nextBody.z, world.length);
    const prevPos = group.current.position;
    const smoothY = prevPos.y + (elevation - prevPos.y) * Math.min(1, dt * 18);
    const nextY = Math.abs(elevation - smoothY) < 0.004 ? elevation : smoothY;

    if (nextBody.sleeping || (wakingGlideRef.current && !manualInput)) {
      const distXZ = Math.hypot(nextBody.x - prevPos.x, nextBody.z - prevPos.z);
      if (!nextBody.sleeping && distXZ < 0.025 && rawSleep < 0.02) {
        wakingGlideRef.current = false;
        group.current.position.set(nextBody.x, nextY, nextBody.z);
        group.current.rotation.y = nextBody.yaw;
      } else {
        const glideBlend = distXZ > 3 ? 1 : 1 - Math.exp(-dt * 12);
        group.current.position.set(
          prevPos.x + (nextBody.x - prevPos.x) * glideBlend,
          nextY,
          prevPos.z + (nextBody.z - prevPos.z) * glideBlend,
        );
        group.current.rotation.y += shortestAngleDelta(group.current.rotation.y, nextBody.yaw) * glideBlend;
      }
    } else {
      wakingGlideRef.current = false;
      group.current.position.set(nextBody.x, nextY, nextBody.z);
      group.current.rotation.y = nextBody.yaw;
    }

    const nextFocus = resolveCampusCameraFocus({
      x: nextBody.x,
      z: nextBody.z,
      yaw: nextBody.yaw,
      seated: nextBody.seated,
      sleeping: nextBody.sleeping,
      action: pose?.action,
    });
    focusPointRef.current.x = nextFocus.x;
    focusPointRef.current.y = nextFocus.y + elevation;
    focusPointRef.current.z = nextFocus.z;

    if (out) {
      autoRoomExitedRef.current = false;
      const mask = doorMaskRef.current;
      if (mask && !autoWalkRef.current) {
        let nextMask = mask;
        doors.forEach((d, idx) => {
          if ((mask & (1 << idx)) !== 0 && Math.hypot(p.x - d.x, p.z - d.z) > 8.5) {
            nextMask &= ~(1 << idx);
          }
        });
        if (nextMask !== mask) onDoorAutoClose(nextMask);
      }

      if (!paused) {
        const enterIdx = doors.findIndex(
          (d, idx) =>
            (combinedDoorMask & (1 << idx)) !== 0 &&
            Math.abs(p.x - d.x) < 1.65 &&
            p.z <= CAMPUS_FOYER_TRIGGER_Z,
        );
        if (enterIdx >= 0) {
          if (!autoEnteredRef.current) {
            autoEnteredRef.current = true;
            autoWalkRef.current = null;
            onAutoEnterDoor?.(enterIdx as 0 | 1);
          }
        } else if (p.z > CAMPUS_FOYER_TRIGGER_Z + 0.5) {
          autoEnteredRef.current = false;
        }
      } else if (p.z > CAMPUS_FOYER_TRIGGER_Z + 0.5) {
        autoEnteredRef.current = false;
      }
    } else {
      autoEnteredRef.current = false;
      if (!paused && combinedRoomDoor && Math.abs(p.x) < 1.25 && p.z >= world.length / 2 + 0.68) {
        if (!autoRoomExitedRef.current) {
          autoRoomExitedRef.current = true;
          autoWalkRef.current = null;
          onAutoExitRoom?.();
        }
      } else if (p.z < world.length / 2 + 0.35) {
        autoRoomExitedRef.current = false;
      }
    }

    const doorIdx = out ? doors.findIndex((d) => Math.hypot(p.x - d.x, p.z - d.z) < 3.8) : -1;
    const target = out
      ? doorIdx >= 0
        ? doorIdx
        : nearbyBench(p)
      : Math.abs(p.x) < 1.8 && p.z > world.length / 2 - 2.2
        ? 2
        : layout
          ? nearby(p, layout)
          : -1;
    if (last.current !== target) near((last.current = target));
  });
  return (
    <>
      <SharedThirdPersonCamera
        focusPoint={getFocusPoint}
        targetRef={cameraTargetRef}
        currentYawRef={cameraYawRef}
        bounds={cameraColliders.bounds}
        obstacles={cameraColliders.obstacles}
        minPitch={layout ? 0.02 : -0.14}
        maxPitch={1.15}
        minDistance={0.85}
        maxDistance={layout ? 7.2 : 11.5}
      />
      <Peers
        p={p}
        assets={assets}
        layout={layout}
        peers={peers}
        roomId={roomId}
        rosterIds={rosterIds}
        smoothedPeersRef={smoothedPeersRef}
      />
      {pose?.action === 'eat' && pose.item && (
        <ServedDish item={pose.item} food={food || 'Rice bowl'} foodAt={foodAt} />
      )}
      <group ref={group}>
        <group ref={sleepTiltRef}>
          <group ref={sleepSpinRef}>
            <StudentCharacter
              activity={pose?.action}
              food={food}
              foodAt={foodAt}
              seated={body.seated}
              isStudying={pose?.action === 'study'}
              assets={assets}
              walking={!body.sleeping}
              remoteMovingRef={moving}
              color={profile?.avatarColor || '#10b981'}
              appearance={profile?.avatarAppearance}
            />
          </group>
        </group>
        {body.sleeping && <SleepBlanket revealRef={sleepRevealRef} />}
      </group>
    </>
  );
}

export default function Campus({
  isActive,
  onExitToApp,
}: {
  isActive: boolean;
  onExitToApp: () => void;
}) {
  const [p] = useState(() => controls(0, 11));
  const [target, near] = useState(-1);
  const [library, openLibrary] = useState(false);
  const user = useAuthStore((s) => s.user);
  const [visit, update] = useState<Visit | null>(null);
  const [pose, poseAs] = useState<Pose | null>(null);
  const [seatPicker, setSeatPicker] = useState<Item | null>(null);
  const plazaVisitRef = useRef<Visit | null>(null);
  const smoothedPeersRef = useRef(new Map<string, SmoothedPeerState>());
  const [food, order] = useState('');
  const [foodAt, setFoodAt] = useState(0);
  const [lightsOff, setLightsOff] = useState(false);
  const [soloTV, tune] = useState<TV>({ time: 0, at: 0, playing: false });
  const [local, preview] = useState(false);
  const [code, setCode] = useState(() => location.hash.match(/^#room=([0-9a-f]{32})$/i)?.[1] || '');
  const [directory, show] = useState(Boolean(code));
  const [message, notify] = useState('');
  const [editing, edit] = useState(false);
  const [busy, wait] = useState(false);
  const [doorMask, setDoorMask] = useState(0);
  const doorMaskRef = useRef(0);
  doorMaskRef.current = doorMask;
  const [roomDoorOpen, setRoomDoorOpen] = useState(false);
  const roomDoorOpenRef = useRef(false);
  roomDoorOpenRef.current = roomDoorOpen;
  const autoWalkRef = useRef<AutoWalk | null>(null);
  const exitWalkLockUntilRef = useRef(0);
  const plazaDoorTimersRef = useRef<[number | null, number | null]>([null, null]);
  const roomDoorTimerRef = useRef<number | null>(null);

  function clearPlazaTimer(idx: 0 | 1) {
    const t = plazaDoorTimersRef.current[idx];
    if (t !== null) {
      window.clearTimeout(t);
      plazaDoorTimersRef.current[idx] = null;
    }
  }
  function setPlazaDoorState(idx: 0 | 1, open: boolean, autoCloseMs = DOOR_AUTO_CLOSE_MS) {
    clearPlazaTimer(idx);
    const bit = 1 << idx;
    const next = open ? doorMaskRef.current | bit : doorMaskRef.current & ~bit;
    doorMaskRef.current = next;
    setDoorMask(next);
    if (open) {
      plazaDoorTimersRef.current[idx] = window.setTimeout(() => {
        plazaDoorTimersRef.current[idx] = null;
        const closed = doorMaskRef.current & ~bit;
        doorMaskRef.current = closed;
        setDoorMask(closed);
      }, autoCloseMs);
    }
  }
  function syncPlazaDoorMask(nextMask: number) {
    for (const idx of [0, 1] as const) {
      const bit = 1 << idx;
      const isOpen = (nextMask & bit) !== 0;
      if (!isOpen) clearPlazaTimer(idx);
      else if (plazaDoorTimersRef.current[idx] === null) {
        plazaDoorTimersRef.current[idx] = window.setTimeout(() => {
          plazaDoorTimersRef.current[idx] = null;
          const closed = doorMaskRef.current & ~bit;
          doorMaskRef.current = closed;
          setDoorMask(closed);
        }, DOOR_AUTO_CLOSE_MS);
      }
    }
    doorMaskRef.current = nextMask;
    setDoorMask(nextMask);
  }
  function setRoomDoorState(open: boolean, autoCloseMs = DOOR_AUTO_CLOSE_MS) {
    if (roomDoorTimerRef.current !== null) {
      window.clearTimeout(roomDoorTimerRef.current);
      roomDoorTimerRef.current = null;
    }
    roomDoorOpenRef.current = open;
    setRoomDoorOpen(open);
    if (open) {
      roomDoorTimerRef.current = window.setTimeout(() => {
        roomDoorTimerRef.current = null;
        roomDoorOpenRef.current = false;
        setRoomDoorOpen(false);
      }, autoCloseMs);
    }
  }
  const stageRef = useRef<HTMLDivElement>(null);
  const cameraYawRef = useRef(DEFAULT_OUTDOOR_CAMERA.yaw);
  const cameraTargetRef = useRef<CameraViewState>({ ...DEFAULT_OUTDOOR_CAMERA });
  const [cameraSensitivity, setCameraSensitivity] = useState(() => loadCameraSensitivity());
  const [showCameraMenu, setShowCameraMenu] = useState(false);
  useEffect(() => {
    saveCameraSensitivity(cameraSensitivity);
  }, [cameraSensitivity]);
  // A roster or playback heartbeat must not rebuild the entire room.
  const layout = useMemo<Layout | null>(
    () =>
      visit
        ? { items: visit.room.items, width: visit.room.width, length: visit.room.length }
        : local
          ? initialLayout()
          : null,
    [visit?.room.id, visit?.room.version, local],
  );
  const world = useMemo(
    () => (layout ? { ...layout, obstacles: layout.items.map(bounds) } : plaza),
    [layout],
  );
  const offset = useMemo(() => (visit ? visit.room.server_time - Date.now() : 0), [visit]);
  const item = layout?.items[target - 3];
  function rosterForSeatItem(targetItem: Pick<Item, 'id' | 'kind'>) {
    return seatKindForItem(targetItem) === 'bench'
      ? (plazaVisitRef.current?.room.roster ?? [])
      : (visit?.room.roster ?? []);
  }
  function seatPoseFor(targetItem: Item, seat: SeatSlot): Pose {
    const bench = CAMPUS_BENCHES.find((b) => b.id === targetItem.id);
    return bench
      ? benchPose(bench, true, seat)
      : poseFor(targetItem, visit?.room.kind === 'study', seat);
  }
  async function claimSeat(targetItem: Item, seat: SeatSlot) {
    if (!seatKindForItem(targetItem)) return act('sit');
    return act('sit', 0, seatToken(targetItem.id, seat));
  }
  async function pickSeat(seat: SeatSlot) {
    if (!seatPicker || busy) return;
    const targetItem = seatPicker;
    if (!(await claimSeat(targetItem, seat))) return;
    setSeatPicker(null);
    if (seatKindForItem(targetItem) === 'bench') {
      const next = seatPoseFor(targetItem, seat);
      if (cameraTargetRef.current.distance > 4.2) cameraTargetRef.current.distance = 3.2;
      poseAs(next);
    } else {
      const next = seatPoseFor(targetItem, seat);
      setRoomDoorState(false);
      if (
        ['sit', 'rest', 'eat', 'study'].includes(next.action) &&
        cameraTargetRef.current.distance > 4.2
      ) {
        cameraTargetRef.current.distance = 3.2;
      }
      poseAs(next);
    }
  }
  async function switchSeat(seat: SeatSlot) {
    const targetItem = pose?.item;
    if (!targetItem || busy || !seatKindForItem(targetItem) || pose?.seat === seat) return;
    if (!(await claimSeat(targetItem, seat))) return;
    setSeatPicker(null);
    poseAs((prev) =>
      prev && prev.item?.id === targetItem.id ? { ...prev, seat } : prev,
    );
  }
  async function act(action: string, value = 0, itemToken?: string) {
    if (busy) return false;
    notify('');
    const visitForAct =
      visit ??
      (action === 'sit' || action === 'stand' ? plazaVisitRef.current : null);
    if (!visitForAct) {
      if (action === 'play' || action === 'pause')
        tune({ at: value, time: Date.now(), playing: action === 'play' });
      return true;
    }
    wait(true);
    try {
      const room = await rpc<Room>('act', {
        p_room: visitForAct.room.id,
        p_lease: visitForAct.ticket.lease,
        p_version: visitForAct.room.version,
        p_item: itemToken ?? (pose?.item || item)?.id ?? null,
        p_action: action,
        p_value: value,
        p_x: p.x,
        p_z: p.z,
      });
      if (visit) {
        update((v) =>
          v?.ticket === visit.ticket && v.room.server_time <= room.server_time
            ? { room, ticket: v.ticket }
            : v,
        );
      } else {
        network.accept(room);
      }
      network.signal();
      return true;
    } catch (e) {
      const err = e as Error & { code?: string };
      notify(err.message);
      if (err.code === '42501') {
        if (visit) expiredVisitRef.current?.();
        else await network.refresh();
      } else {
        await network.refresh();
      }
      return false;
    } finally {
      wait(false);
    }
  }
  function ensureStandSpotClear() {
    const colliders = collectActivePlayerColliders(
      network.peers.current,
      smoothedPeersRef.current,
      layout,
      activeRoomId,
      activeRosterIds,
    );
    const isBlocked = (x: number, z: number) =>
      Math.abs(x) > world.width / 2 - 0.35 ||
      Math.abs(z) > world.length / 2 - 0.35 ||
      world.obstacles.some((b) => distance({ x, z }, b) <= 0.3) ||
      !isClearOfPlayers({ x, z }, colliders);
    if (!isBlocked(p.x, p.z)) return;
    for (const r of [0.45, 0.75, 1.1]) {
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const cx = p.x + Math.cos(a) * r;
        const cz = p.z + Math.sin(a) * r;
        if (!isBlocked(cx, cz)) {
          p.x = cx;
          p.z = cz;
          return;
        }
      }
    }
  }
  async function stop() {
    if (busy || !pose) return;
    const activePose = pose;
    // Always stand the character up immediately outdoors & clear controls so UI never locks seated.
    poseAs(null);
    setSeatPicker(null);
    order('');
    setFoodAt(0);
    setLightsOff(false);
    notify('');
    ensureStandSpotClear();
    if (activePose.action === 'sleep' && activePose.item) {
      p.yaw = Math.atan2(p.x - activePose.item.x, p.z - activePose.item.z);
    }
    const releaseVisit = visit ?? plazaVisitRef.current;
    if (activePose.item && releaseVisit && activePose.action !== 'watch') {
      const shouldQuitConsole = activePose.action === 'play' && !visit?.room.game?.winner;
      if (activePose.action !== 'play' || shouldQuitConsole) {
        await act(activePose.action === 'play' ? 'quit' : 'stand');
      }
    }
  }
  function close() {
    show(false);
    if (code) {
      history.replaceState(null, '', location.pathname + location.search);
      setCode('');
    }
  }
  function arrive(v: Visit | null) {
    if (!v) tune({ time: 0, at: 0, playing: false });
    autoWalkRef.current = null;
    syncPlazaDoorMask(0);
    Object.assign(p, controls(0, (v?.room.length || 12) / 2 - 2.2));
    p.yaw = Math.PI;
    cameraTargetRef.current = { ...DEFAULT_INDOOR_CAMERA };
    cameraYawRef.current = DEFAULT_INDOOR_CAMERA.yaw;
    setRoomDoorState(true, 2_400);
    setSeatPicker(null);
    poseAs(null);
    order('');
    setFoodAt(0);
    setLightsOff(false);
    close();
    notify('');
    near(-1);
    update(v);
    preview(!v);
  }
  async function join(id: string | null, token?: string) {
    arrive(await admit(id, token));
  }
  function leave() {
    autoWalkRef.current = null;
    setRoomDoorState(false);
    const exitDoorIdx: 0 | 1 = visit?.room.kind === 'study' ? 0 : 1;
    const exitX = exitDoorIdx === 0 ? -9 : 9;
    setPlazaDoorState(exitDoorIdx, true, DOOR_AUTO_CLOSE_MS);
    Object.assign(p, controls(exitX, CAMPUS_DOOR_EXIT_SPAWN_Z));
    p.yaw = 0;
    cameraTargetRef.current = { ...DEFAULT_OUTDOOR_CAMERA };
    cameraYawRef.current = DEFAULT_OUTDOOR_CAMERA.yaw;
    exitWalkLockUntilRef.current = Date.now() + 950;
    autoWalkRef.current = {
      targetX: exitX,
      targetZ: CAMPUS_DOOR_EXIT_COURTYARD_Z,
      doorIdx: exitDoorIdx,
      mode: 'exit',
    };
    poseAs(null);
    setSeatPicker(null);
    order('');
    setFoodAt(0);
    setLightsOff(false);
    edit(false);
    update(null);
    preview(false);
    near(-1);
    notify('');
  }
  function original() {
    autoWalkRef.current = null;
    setRoomDoorState(false);
    syncPlazaDoorMask(0);
    // Study Library Blackboards sit along +Z while Plaza buildings face -Z, so rotate 180 deg to look forward into the hall
    cameraTargetRef.current = { yaw: Math.PI, pitch: 0.24, distance: 3.1 };
    cameraYawRef.current = Math.PI;
    setSeatPicker(null);
    close();
    openLibrary(true);
  }
  function toggleDoor(idx: 0 | 1) {
    const bit = 1 << idx;
    const isOpen = (doorMaskRef.current & bit) !== 0;
    setPlazaDoorState(idx, !isOpen, DOOR_AUTO_CLOSE_MS);
  }
  function enterRelaxRoom() {
    autoWalkRef.current = null;
    syncPlazaDoorMask(0);
    if (!user) arrive(null);
    else {
      wait(true);
      join(loungeId)
        .catch((e) => {
          notify(e.message);
          show(true);
        })
        .finally(() => wait(false));
    }
  }
  async function enter() {
    if (busy || pose || seatPicker) return;
    if (layout && target < 2) return;
    if (!layout && target >= 3) {
      const bench = CAMPUS_BENCHES[target - 3];
      if (bench) {
        const benchItem = benchToItem(bench);
        const roster = rosterForSeatItem(benchItem);
        const selfId = user?.id;
        if (!hasOtherSeatOccupant(benchItem, roster, selfId)) {
          const seat = defaultSeatFor(benchItem);
          if (await claimSeat(benchItem, seat)) {
            if (cameraTargetRef.current.distance > 4.2) {
              cameraTargetRef.current.distance = 3.2;
            }
            poseAs(benchPose(bench, true, seat));
          } else {
            setSeatPicker(benchItem);
          }
        } else if (
          seatChoices(benchItem, roster, selfId).some((c) => !c.occupied && !c.current)
        ) {
          setSeatPicker(benchItem);
        } else {
          notify('All seats occupied');
        }
      }
      return;
    }
    if (
      !layout &&
      target >= 0 &&
      (!doors[target] || Math.hypot(p.x - doors[target].x, p.z - doors[target].z) >= 3.8)
    )
      return;
    if (item && layout && nearby(p, layout) === target) {
      if (seatKindForItem(item) === 'sofa') {
        const roster = rosterForSeatItem(item);
        const selfId = user?.id;
        if (!hasOtherSeatOccupant(item, roster, selfId)) {
          const seat = defaultSeatFor(item);
          if (await claimSeat(item, seat)) {
            setRoomDoorState(false);
            if (cameraTargetRef.current.distance > 4.2) {
              cameraTargetRef.current.distance = 3.2;
            }
            poseAs(poseFor(item, visit?.room.kind === 'study', seat));
          } else {
            setSeatPicker(item);
          }
        } else if (
          seatChoices(item, roster, selfId).some((c) => !c.occupied && !c.current)
        ) {
          setSeatPicker(item);
        } else {
          notify('All seats occupied');
        }
        return;
      }
      const next = poseFor(item, visit?.room.kind === 'study');
      if (['watch', 'play'].includes(next.action) || (await act('sit'))) {
        setRoomDoorState(false);
        if (['sit', 'rest', 'eat', 'study'].includes(next.action) && cameraTargetRef.current.distance > 4.2) {
          cameraTargetRef.current.distance = 3.2;
        }
        poseAs(next);
      }
      return;
    }
    if (target === 0 || target === 1) {
      const idx = target;
      setPlazaDoorState(idx, true, DOOR_AUTO_CLOSE_MS);
      network.signal();
      if (Math.abs(p.x - doors[idx].x) < 1.65 && p.z <= CAMPUS_FOYER_TRIGGER_Z) {
        if (idx === 0) original();
        else enterRelaxRoom();
      } else {
        autoWalkRef.current = {
          targetX: doors[idx].x,
          targetZ: CAMPUS_FOYER_TRIGGER_Z - 0.15,
          doorIdx: idx,
          mode: 'enter',
        };
      }
    }
    if (target === 2 && layout) {
      setRoomDoorState(true, DOOR_AUTO_CLOSE_MS);
      network.signal();
      if (Math.abs(p.x) < 1.25 && p.z >= layout.length / 2 + 0.92) {
        leave();
      } else {
        autoWalkRef.current = {
          targetX: 0,
          targetZ: layout.length / 2 + 1.05,
          doorIdx: visit?.room.kind === 'study' ? 0 : 1,
          mode: 'room-exit',
        };
      }
    }
  }
  const expiredVisitRef = useRef<(() => void) | null>(null);
  const disabled = useAuthStore((s) => s.profile?.disable3D);
  const [hasGL] = useState(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  });
  const fallback = disabled || !hasGL;
  const [isPageVisible, setIsPageVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden',
  );
  const [isContextLost, setIsContextLost] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const cameraControls = useThirdPersonCameraControls({
    stageRef,
    targetRef: cameraTargetRef,
    sensitivity: cameraSensitivity,
    minPitch: layout ? 0.02 : -0.14,
    maxPitch: 1.15,
    minDistance: 0.85,
    maxDistance: layout ? 7.2 : 11.5,
    enabled: isActive && !library && !fallback && !directory && !editing && !isContextLost,
  });
  const resetCameraView = useCallback(() => {
    cameraTargetRef.current = layout ? { ...DEFAULT_INDOOR_CAMERA } : { ...DEFAULT_OUTDOOR_CAMERA };
  }, [layout]);
  const handleLibraryCameraChange = useCallback((state: CameraViewState) => {
    cameraTargetRef.current = state;
    cameraYawRef.current = state.yaw;
  }, []);
  const network = useNetwork({
    visit,
    p,
    pose,
    food,
    foodAt,
    doorOpen: library ? 0 : layout ? (roomDoorOpen ? 1 : 0) : !fallback ? doorMask : 0,
    outdoor: !library && !layout && !fallback,
    changed: (room) => {
      if (!visit) return;
      if (room.version !== visit.room.version) {
        setSeatPicker(null);
        poseAs(null);
        order('');
        setFoodAt(0);
        edit(false);
        setRoomDoorState(false);
        Object.assign(p, controls(0, room.length / 2 - 2.2));
        near(-1);
      }
      update({ ...visit, room });
    },
    expired: () => {
      leave();
      notify('Room lease expired. Join again from Rooms.');
    },
  });
  plazaVisitRef.current = network.active?.room.kind === 'plaza' ? network.active : null;
  const activeRoomId = network.active?.room.id;
  const activeRosterIds = useMemo(
    () =>
      network.active
        ? new Set(network.active.room.roster.map((member) => member.id))
        : undefined,
    [network.active],
  );
  const activeSeatChoices =
    pose?.item && seatKindForItem(pose.item)
      ? seatChoices(pose.item, rosterForSeatItem(pose.item), user?.id, pose.seat)
      : undefined;
  const pickerChoices = seatPicker
    ? seatChoices(seatPicker, rosterForSeatItem(seatPicker), user?.id)
    : [];
  useEffect(() => {
    if (!seatPicker) return;
    if (pose) {
      setSeatPicker(null);
      return;
    }
    const nearId =
      !layout && target >= 3
        ? CAMPUS_BENCHES[target - 3]?.id
        : layout && target >= 3
          ? layout.items[target - 3]?.id
          : undefined;
    if (nearId !== seatPicker.id) setSeatPicker(null);
  }, [seatPicker, pose, target, layout]);
  useEffect(() => {
    if (!library && !fallback) {
      network.signal();
    }
    // Emit updated plaza/room door and activity state immediately to peers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doorMask, roomDoorOpen, pose]);
  useEffect(
    () => () => {
      clearPlazaTimer(0);
      clearPlazaTimer(1);
      if (roomDoorTimerRef.current !== null) {
        window.clearTimeout(roomDoorTimerRef.current);
        roomDoorTimerRef.current = null;
      }
    },
    [],
  );
  expiredVisitRef.current = () => {
    leave();
    notify('Room lease expired. Join again from Rooms.');
  };
  const clearCameraPointers = cameraControls.clearPointers;
  useEffect(() => {
    const syncVisibility = () => {
      setIsPageVisible(document.visibilityState !== 'hidden');
      p.keys.clear();
      p.touch.clear();
      p.stick = { x: 0, y: 0 };
      p.moving = false;
      clearCameraPointers();
    };
    document.addEventListener('visibilitychange', syncVisibility);
    document.addEventListener('resume', syncVisibility);
    window.addEventListener('pageshow', syncVisibility);
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
      document.removeEventListener('resume', syncVisibility);
      window.removeEventListener('pageshow', syncVisibility);
    };
  }, [clearCameraPointers, p]);
  useEffect(() => {
    if (!isActive || library || directory || editing) {
      clearCameraPointers();
    }
  }, [clearCameraPointers, directory, editing, isActive, library]);
  useEffect(() => {
    if (!isContextLost || !isPageVisible || !isActive || fallback) return;
    const t = globalThis.setTimeout(() => {
      setIsContextLost(false);
      setCanvasKey((k) => k + 1);
    }, 900);
    return () => globalThis.clearTimeout(t);
  }, [isContextLost, isPageVisible, isActive, fallback]);
  const reduced = useAuthStore((s) => s.profile?.reducedGraphics);
  const interact = useRef(enter);
  interact.current = enter;
  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => {
    if (!isActive || library || directory || editing || !pose || busy) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.code !== 'KeyR' || e.repeat) return;
      if ((e.target as HTMLElement).closest('input,textarea,select,[contenteditable="true"]')) return;
      e.preventDefault();
      void stopRef.current();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, library, directory, editing, pose, busy]);
  useEffect(() => {
    if (!isActive || library || fallback || directory || editing || pose || busy || seatPicker)
      return;
    function down(e: KeyboardEvent) {
      if ((e.target as HTMLElement).closest('input,textarea,select,[role="dialog"]')) return;
      if (e.code === 'KeyE' && !e.repeat) interact.current();
      if (e.code.startsWith('Arrow')) e.preventDefault();
      p.keys.add(e.code);
    }
    const up = (e: KeyboardEvent) => p.keys.delete(e.code);
    const reset = () => {
      p.keys.clear();
      p.touch.clear();
      p.stick = { x: 0, y: 0 };
      clearCameraPointers();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', reset);
    return () => {
      reset();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', reset);
    };
  }, [isActive, p, library, fallback, directory, editing, pose, busy, seatPicker, clearCameraPointers]);
  if (library)
    return (
      <Library3D
        isActive={isActive}
        onExitToApp={onExitToApp}
        initialCameraState={cameraTargetRef.current}
        onCameraStateChange={handleLibraryCameraChange}
        onCampus={() => {
          autoWalkRef.current = null;
          setPlazaDoorState(0, true, DOOR_AUTO_CLOSE_MS);
          Object.assign(p, controls(-9, CAMPUS_DOOR_EXIT_SPAWN_Z));
          p.yaw = 0;
          cameraTargetRef.current = { ...DEFAULT_OUTDOOR_CAMERA };
          cameraYawRef.current = DEFAULT_OUTDOOR_CAMERA.yaw;
          exitWalkLockUntilRef.current = Date.now() + 950;
          autoWalkRef.current = {
            targetX: -9,
            targetZ: CAMPUS_DOOR_EXIT_COURTYARD_Z,
            doorIdx: 0,
            mode: 'exit',
          };
          near(-1);
          openLibrary(false);
        }}
      />
    );
  const overlays = (
    <>
      {message && (
        <div role="alert" className="campus-message">
          {message}
        </div>
      )}
      {seatPicker && !pose && (
        <div className="campus-seat-layer">
          <SeatPicker
            title={
              seatKindForItem(seatPicker) === 'bench' ? 'Choose a bench seat' : 'Choose a sofa seat'
            }
            choices={pickerChoices}
            onPick={(seat) => void pickSeat(seat)}
            onClose={() => setSeatPicker(null)}
            busy={busy}
          />
        </div>
      )}
      {editing && visit && visit.room.owner_id === user?.id && (
        <Builder
          room={visit.room}
          close={() => edit(false)}
          saved={(room) => {
            network.signal();
            arrive({ ...visit, room });
            edit(false);
          }}
        />
      )}
      {directory && visit && (
        <RoomInfo
          room={visit.room}
          userId={user?.id}
          onUpdate={(room) => update({ ...visit, room })}
          close={close}
        />
      )}
      {directory && !visit && (
        <Directory
          initial={code}
          guest={!user}
          library={original}
          close={close}
          join={join}
          preview={() => arrive(null)}
        />
      )}
      {pose && (
        <Activities
          pose={pose}
          close={stop}
          eat={(f) => {
            order(f);
            setFoodAt(Date.now());
            poseAs({ ...pose, action: 'eat' });
            network.signal();
          }}
          lightsOff={lightsOff}
          onToggleLights={() => setLightsOff((prev) => !prev)}
          onToggleBenchMode={
            pose.item?.id.startsWith('bench-')
              ? () => {
                  poseAs((prev) =>
                    prev ? { ...prev, action: prev.action === 'read' ? 'rest' : 'read' } : prev,
                  );
                }
              : undefined
          }
          seatChoices={activeSeatChoices}
          onSwitchSeat={(seat) => void switchSeat(seat)}
          tv={visit?.room.tv || soloTV}
          game={visit?.room.game || {}}
          user={visit ? user!.id : ''}
          act={act}
          busy={busy}
          offset={offset}
          error={message}
          food={food}
          foodAt={foodAt}
        />
      )}
    </>
  );
  const topBar = (
    <div className="campus-bar">
      <strong>
        <MapPin size={16} />{' '}
        {visit
          ? visit.room.name + ' · ' + visit.room.occupancy + '/' + visit.room.capacity
          : local
            ? 'Relax · Solo'
            : fallback
              ? 'Central Plaza · 2D'
              : 'Central Plaza'}
        {network.status && <small>{network.status}</small>}
      </strong>
      {layout && (
        <button
          disabled={busy}
          aria-pressed={lightsOff}
          title={lightsOff ? 'Turn room lights on' : 'Switch room lights off'}
          onClick={() => setLightsOff((prev) => !prev)}
        >
          {lightsOff ? <Sun size={16} /> : <Moon size={16} />}
          {lightsOff ? 'Lights on' : 'Lights off'}
        </button>
      )}
      {layout ? (
        <button disabled={busy} onClick={leave}>
          Campus
        </button>
      ) : (
        <button disabled={busy} onClick={() => show(true)}>
          Rooms
        </button>
      )}
      {layout && !pose && (
        <button disabled={busy} onClick={() => poseAs({ action: 'phone' })}>
          Phone
        </button>
      )}
      {!pose && visit && visit.room.owner_id === user?.id && (
        <button disabled={busy} onClick={() => edit(true)}>
          Build
        </button>
      )}
      {visit && <button onClick={() => show(true)}>Info</button>}
      {!fallback && (
        <>
          <button
            type="button"
            onClick={resetCameraView}
            aria-label="Reset camera"
            title="Reset camera angle"
          >
            <RotateCcw size={15} /> Reset Camera
          </button>
          <button
            type="button"
            aria-pressed={showCameraMenu}
            aria-label="Camera controls"
            title="Camera sensitivity and controls"
            onClick={() => setShowCameraMenu((prev) => !prev)}
          >
            <SlidersHorizontal size={15} /> Camera
          </button>
        </>
      )}
      <button onClick={onExitToApp}>
        <DoorOpen size={16} /> Timer
      </button>
    </div>
  );
  if (fallback)
    return (
      <section className="campus" aria-label="StudyHub Campus 2D View">
        {topBar}
        <div
          style={{
            height: '100%',
            display: 'grid',
            placeItems: 'center',
            padding: '76px 16px 24px',
          }}
        >
          <div className="campus-panel" style={{ textAlign: 'center' }}>
            <h2 style={{ marginBottom: 8 }}>
              {visit ? visit.room.name : local ? 'Relax Room · 2D' : 'StudyHub Campus (2D Mode)'}
            </h2>
            <p style={{ marginBottom: 14 }}>
              {visit
                ? `${visit.room.visibility} ${visit.room.kind} room · ${visit.room.occupancy}/${visit.room.capacity} present`
                : '3D view is disabled on this device. You can enter the 2D Study Library or open Rooms & invitations below.'}
            </p>
            <nav style={{ justifyContent: 'center' }}>
              <button className="primary" onClick={() => openLibrary(true)}>
                Study Library · 2D
              </button>
              <button onClick={() => show(true)}>{visit ? 'Room Info' : 'Rooms'}</button>
              {visit && !pose && (
                <button onClick={() => poseAs({ action: 'phone' })}>Phone Game</button>
              )}
              {layout && (
                <button onClick={leave}>Leave Room</button>
              )}
            </nav>
          </div>
        </div>
        {overlays}
      </section>
    );
  return (
    <section className="campus">
      <div
        ref={stageRef}
        className="campus-stage"
        onPointerDown={cameraControls.onPointerDown}
        onPointerMove={cameraControls.onPointerMove}
        onPointerUp={cameraControls.onPointerUp}
        onPointerCancel={cameraControls.onPointerUp}
        onLostPointerCapture={cameraControls.onPointerUp}
        onContextMenu={cameraControls.onContextMenu}
      >
        <Canvas
          key={canvasKey}
          frameloop={isActive && isPageVisible && !isContextLost ? 'always' : 'never'}
          dpr={[1, reduced ? 1 : 1.5]}
          shadows={!reduced}
          camera={{ fov: 54, near: 0.1, far: 240 }}
          onCreated={({ gl }) => {
            const canvasEl = gl.domElement;
            const onLost = (event: Event) => {
              event.preventDefault();
              setIsContextLost(true);
            };
            const onRestored = () => {
              setIsContextLost(false);
            };
            canvasEl.addEventListener('webglcontextlost', onLost);
            canvasEl.addEventListener('webglcontextrestored', onRestored);
            return () => {
              canvasEl.removeEventListener('webglcontextlost', onLost);
              canvasEl.removeEventListener('webglcontextrestored', onRestored);
            };
          }}
        >
          <hemisphereLight
            args={
              layout && lightsOff
                ? ['#1e293b', '#0f172a', 0.28]
                : ['#fff6e8', '#ffd6b4', 1.68]
            }
          />
          <directionalLight
            position={[-12, 19, 9]}
            castShadow
            intensity={layout && lightsOff ? 0.16 : 2.15}
            color={layout && lightsOff ? '#64748b' : '#ffe3bf'}
            shadow-mapSize={[1024, 1024]}
            shadow-camera-left={-44}
            shadow-camera-right={44}
            shadow-camera-top={44}
            shadow-camera-bottom={-44}
            shadow-bias={-0.0006}
          />
          {layout ? (
            <>
              <Interior
                layout={layout}
                lightsOff={lightsOff}
                localSleepItemId={pose?.action === 'sleep' ? pose.item?.id : undefined}
                doorOpenRef={roomDoorOpenRef}
                peersRef={network.peers}
              />
              <Screen layout={layout} tv={visit?.room.tv || soloTV} offset={offset} />
            </>
          ) : (
            <Scenery doorMaskRef={doorMaskRef} peersRef={network.peers} />
          )}
          <Walker
            peers={network.peers}
            roomId={activeRoomId}
            rosterIds={activeRosterIds}
            smoothedPeersRef={smoothedPeersRef}
            pose={pose}
            food={food}
            foodAt={foodAt}
            layout={layout}
            p={p}
            world={world}
            near={near}
            paused={!isActive || !isPageVisible || directory || busy || editing || !!pose || !!seatPicker}
            cameraTargetRef={cameraTargetRef}
            cameraYawRef={cameraYawRef}
            doorMaskRef={doorMaskRef}
            roomDoorOpenRef={roomDoorOpenRef}
            autoWalkRef={autoWalkRef}
            exitWalkLockUntilRef={exitWalkLockUntilRef}
            onDoorAutoClose={syncPlazaDoorMask}
            onAutoEnterDoor={(idx) => {
              if (idx === 0) original();
              else enterRelaxRoom();
            }}
            onAutoOpenPlazaDoor={(idx) => setPlazaDoorState(idx, true, DOOR_AUTO_CLOSE_MS)}
            onAutoOpenRoomDoor={() => setRoomDoorState(true, DOOR_AUTO_CLOSE_MS)}
            onAutoExitRoom={leave}
            onAutoWalkDone={(done) => {
              if (done.mode === 'enter') {
                if (done.doorIdx === 0) original();
                else enterRelaxRoom();
              } else if (done.mode === 'exit') {
                exitWalkLockUntilRef.current = 0;
                p.keys.clear();
                p.touch.clear();
                p.stick = { x: 0, y: 0 };
                setPlazaDoorState(done.doorIdx, true, DOOR_PASS_CLOSE_MS);
              } else if (done.mode === 'room-exit') {
                leave();
              }
            }}
          />
        </Canvas>
      </div>
      {topBar}
      {showCameraMenu && (
        <div className="campus-cam-popover" role="dialog" aria-label="Camera settings">
          <div className="campus-cam-popover-head">
            <span>Third-Person Camera</span>
            <button type="button" aria-label="Close camera settings" onClick={() => setShowCameraMenu(false)}>
              <X size={14} />
            </button>
          </div>
          <label>
            <span>Rotation &amp; Zoom Sensitivity ({cameraSensitivity.toFixed(1)}×)</span>
            <input
              type="range"
              min={0.4}
              max={2.0}
              step={0.1}
              value={cameraSensitivity}
              onChange={(e) => setCameraSensitivity(Number(e.target.value))}
            />
          </label>
          <p>
            Desktop: Right-click or left-drag to rotate 360° • Wheel to zoom • WASD moves relative to view.
          </p>
          <p>Mobile: Drag outside joystick/buttons to rotate • Pinch with two fingers to zoom.</p>
          <button
            type="button"
            className="campus-cam-reset"
            onClick={() => {
              resetCameraView();
              setShowCameraMenu(false);
            }}
          >
            <RotateCcw size={14} /> Reset Camera Angle
          </button>
        </div>
      )}
      {overlays}
      {!pose && (
        <>
          <div className="campus-pad">
            <VirtualJoystick size={104} onChange={(v) => (p.stick = v)} />
          </div>
          <div className="campus-action">
            {target >= 0 ? (
              !layout && (target === 0 || target === 1) ? (
                <>
                  <button type="button" onClick={() => toggleDoor(target as 0 | 1)}>
                    {(doorMask & (1 << target)) !== 0 ? 'Close Door' : 'Open Door'}
                  </button>
                  <button type="button" onClick={enter}>
                    Enter {doors[target]?.label} · E
                  </button>
                </>
              ) : !layout && target >= 3 ? (
                <button type="button" onClick={enter}>
                  Sit on bench · E
                </button>
              ) : layout && target === 2 ? (
                <>
                  <button type="button" onClick={() => setRoomDoorState(!roomDoorOpen)}>
                    {roomDoorOpen ? 'Close Door' : 'Open Door'}
                  </button>
                  <button type="button" onClick={enter}>
                    Exit to campus · E
                  </button>
                </>
              ) : (
                <button type="button" onClick={enter}>
                  {item
                    ? prompts[item.kind as keyof typeof prompts]
                    : target === 2
                      ? 'Exit to campus'
                      : 'Enter ' + doors[target]?.label}{' '}
                  · E
                </button>
              )
            ) : (
              'WASD or joystick to walk · Shift to run'
            )}
          </div>
        </>
      )}
    </section>
  );
}
