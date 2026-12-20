import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import { SpriteLabel, StudentCharacter, type createSharedAssets } from '../components/Library3D';
import { shortestAngleDelta } from '../utils/mobileControls';
import { transform } from './activities';
import type { Layout } from './catalog';
import { ServedDish, SleepBlanket } from './Interior';
import { SEATED_RELAX_POSE } from './relaxPose';
import { SLEEP_BODY_TRANSFORM, SLEEP_JOINT_ANGLES, stepSleepTransition } from './sleepPose';
import type { Peer } from './useNetwork';
import { findCampusBench, getCampusElevation, type Point } from './world';

export const PEER_STALE_MS = 65_000;
export const PEER_FULL_DETAIL_DISTANCE = 12;
export const PEER_MOBILE_BUDGET = 16;
export const PEER_DESKTOP_BUDGET = 32;
export const PEER_MOBILE_FULL_BUDGET = 3;
export const PEER_DESKTOP_FULL_BUDGET = 6;

export type SmoothedPeerState = {
  prevX: number;
  prevZ: number;
  x: number;
  z: number;
  seen: number;
  room: string;
  seated: boolean;
  sleeping: boolean;
};

export type SelectedPeer = {
  peer: Peer;
  full: boolean;
  distance: number;
};

export function selectVisiblePeers(
  peers: Iterable<Peer>,
  p: Point,
  options: {
    isMobile: boolean;
    roomId?: string;
    rosterIds?: ReadonlySet<string>;
    now?: number;
  },
): SelectedPeer[] {
  const now = options.now ?? Date.now();
  const budget = options.isMobile ? PEER_MOBILE_BUDGET : PEER_DESKTOP_BUDGET;
  const fullBudget = options.isMobile ? PEER_MOBILE_FULL_BUDGET : PEER_DESKTOP_FULL_BUDGET;
  const visible: Array<{ peer: Peer; distance: number }> = [];
  for (const peer of peers) {
    if (!Number.isFinite(peer.x) || !Number.isFinite(peer.z)) continue;
    if (!Number.isFinite(peer.seen) || now - peer.seen >= PEER_STALE_MS) continue;
    if (options.roomId !== undefined && peer.room !== options.roomId) continue;
    if (options.rosterIds !== undefined && !options.rosterIds.has(peer.id)) continue;
    visible.push({ peer, distance: Math.hypot(p.x - peer.x, p.z - peer.z) });
  }
  visible.sort((a, b) => a.distance - b.distance);
  return visible.slice(0, budget).map(({ peer, distance }, index) => ({
    peer,
    distance,
    full: index < fullBudget && distance < PEER_FULL_DETAIL_DISTANCE,
  }));
}

type DistantAvatarAssets = {
  torsoGeo: T.CapsuleGeometry;
  headGeo: T.SphereGeometry;
  hairCapGeo: T.SphereGeometry;
  upperArmGeo: T.CapsuleGeometry;
  forearmGeo: T.CapsuleGeometry;
  palmGeo: T.BoxGeometry;
  thighGeo: T.CapsuleGeometry;
  shinStandingGeo: T.CapsuleGeometry;
  shinSeatedGeo: T.CapsuleGeometry;
  shoeGeo: T.BoxGeometry;
  bookGeo: T.BoxGeometry;
  phoneGeo: T.BoxGeometry;
  bookMat: T.MeshStandardMaterial;
  phoneMat: T.MeshStandardMaterial;
};

let cachedDistantAssets: DistantAvatarAssets | null = null;
function getDistantAvatarAssets(): DistantAvatarAssets {
  if (!cachedDistantAssets) {
    cachedDistantAssets = {
      torsoGeo: new T.CapsuleGeometry(0.175, 0.4, 2, 6),
      headGeo: new T.SphereGeometry(0.16, 8, 6),
      hairCapGeo: new T.SphereGeometry(0.162, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.56),
      upperArmGeo: new T.CapsuleGeometry(0.056, 0.2, 2, 5),
      forearmGeo: new T.CapsuleGeometry(0.046, 0.19, 2, 5),
      palmGeo: new T.BoxGeometry(0.082, 0.024, 0.074),
      thighGeo: new T.CapsuleGeometry(0.066, 0.24, 2, 5),
      shinStandingGeo: new T.CapsuleGeometry(0.056, 0.21, 2, 5),
      shinSeatedGeo: new T.CapsuleGeometry(0.056, 0.37, 2, 5),
      shoeGeo: new T.BoxGeometry(0.14, 0.09, 0.23),
      bookGeo: new T.BoxGeometry(0.3, 0.03, 0.2),
      phoneGeo: new T.BoxGeometry(0.13, 0.21, 0.025),
      bookMat: new T.MeshStandardMaterial({ color: '#0f766e', roughness: 0.72 }),
      phoneMat: new T.MeshStandardMaterial({ color: '#293950', emissive: '#193e53' }),
    };
  }
  return cachedDistantAssets;
}

function DistantStudentCharacter({
  assets,
  color,
  activity,
  seated,
  walking,
  remoteMovingRef,
}: {
  assets: ReturnType<typeof createSharedAssets>;
  color: string;
  activity?: string;
  seated: boolean;
  walking: boolean;
  remoteMovingRef: MutableRefObject<boolean>;
}) {
  const lod = useMemo(() => getDistantAvatarAssets(), []);
  const shirtMat = useMemo(() => new T.MeshStandardMaterial({ color, roughness: 0.78 }), [color]);
  useEffect(() => () => shirtMat.dispose(), [shirtMat]);

  const torsoRef = useRef<T.Group>(null);
  const headRef = useRef<T.Group>(null);
  const leftArmRef = useRef<T.Group>(null);
  const rightArmRef = useRef<T.Group>(null);
  const leftForearmRef = useRef<T.Group>(null);
  const rightForearmRef = useRef<T.Group>(null);
  const leftHandRef = useRef<T.Group>(null);
  const rightHandRef = useRef<T.Group>(null);
  const leftLegRef = useRef<T.Group>(null);
  const rightLegRef = useRef<T.Group>(null);
  const leftKneeRef = useRef<T.Group>(null);
  const rightKneeRef = useRef<T.Group>(null);

  const hipY = seated ? 0.56 : 0.72;
  const seatedOffsetY = seated ? hipY : 0;
  const seatedOffsetZ = seated ? 0.08 : 0;
  const localBodyY = (seated ? 0.92 : 1.01) - seatedOffsetY;
  const localHeadY = (seated ? 1.44 : 1.54) - seatedOffsetY;
  const shoulderY = seated
    ? activity === 'rest'
      ? 1.06
      : activity === 'watch'
        ? 0.99
        : 1.13
    : 1.26;
  const localShoulderY = shoulderY - seatedOffsetY;
  const seatedLeanX = seated
    ? activity === 'read'
      ? 0.05
      : activity === 'rest'
        ? -0.04
        : 0.18
    : 0;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const isMoving = walking && remoteMovingRef.current;
    const step = t * 8.5;
    const walkAmount = isMoving ? 1 : 0;

    if (torsoRef.current) {
      torsoRef.current.rotation.set(seatedLeanX, 0, 0);
    }
    if (headRef.current) {
      headRef.current.rotation.set(
        seated ? (activity === 'rest' ? -0.08 : activity === 'read' ? 0.2 : 0.06) : 0,
        0,
        0,
      );
    }

    if (activity === 'sleep') {
      torsoRef.current?.rotation.set(...SLEEP_JOINT_ANGLES.torsoRot);
      headRef.current?.rotation.set(...SLEEP_JOINT_ANGLES.headRot);
      leftArmRef.current?.rotation.set(...SLEEP_JOINT_ANGLES.leftArmRot);
      rightArmRef.current?.rotation.set(...SLEEP_JOINT_ANGLES.rightArmRot);
      leftForearmRef.current?.rotation.set(...SLEEP_JOINT_ANGLES.leftForearmRot);
      rightForearmRef.current?.rotation.set(...SLEEP_JOINT_ANGLES.rightForearmRot);
      leftHandRef.current?.rotation.set(...SLEEP_JOINT_ANGLES.leftHandRot);
      rightHandRef.current?.rotation.set(...SLEEP_JOINT_ANGLES.rightHandRot);
      leftLegRef.current?.rotation.set(...SLEEP_JOINT_ANGLES.leftLegRot);
      rightLegRef.current?.rotation.set(...SLEEP_JOINT_ANGLES.rightLegRot);
      leftKneeRef.current?.rotation.set(...SLEEP_JOINT_ANGLES.leftKneeRot);
      rightKneeRef.current?.rotation.set(...SLEEP_JOINT_ANGLES.rightKneeRot);
      return;
    }

    if (seated && (!activity || activity === 'study')) {
      leftArmRef.current?.rotation.set(-0.71, 0, 0.21);
      rightArmRef.current?.rotation.set(-0.71, 0, -0.21);
      leftForearmRef.current?.rotation.set(-0.57, 0.02, 0);
      rightForearmRef.current?.rotation.set(-0.57, -0.02, 0);
      leftHandRef.current?.rotation.set(1.1, 0, 0);
      rightHandRef.current?.rotation.set(1.1, 0, 0);
    } else if (seated && activity === 'sit') {
      leftArmRef.current?.rotation.set(-0.68, 0.08, 0.16);
      rightArmRef.current?.rotation.set(-0.68, -0.08, -0.16);
      leftForearmRef.current?.rotation.set(-1.16, -0.04, 0);
      rightForearmRef.current?.rotation.set(-1.16, 0.04, 0);
      leftHandRef.current?.rotation.set(1.62, 0, 0);
      rightHandRef.current?.rotation.set(1.62, 0, 0);
    } else if (seated && activity === 'rest') {
      leftArmRef.current?.rotation.set(...SEATED_RELAX_POSE.leftArmRot);
      rightArmRef.current?.rotation.set(...SEATED_RELAX_POSE.rightArmRot);
      leftForearmRef.current?.rotation.set(...SEATED_RELAX_POSE.leftForearmRot);
      rightForearmRef.current?.rotation.set(...SEATED_RELAX_POSE.rightForearmRot);
      leftHandRef.current?.rotation.set(...SEATED_RELAX_POSE.leftHandRot);
      rightHandRef.current?.rotation.set(...SEATED_RELAX_POSE.rightHandRot);
    } else if (seated) {
      leftArmRef.current?.rotation.set(0.06, 0, -0.25);
      rightArmRef.current?.rotation.set(0.06, 0, 0.25);
      leftForearmRef.current?.rotation.set(-0.16, 0, 0.21);
      rightForearmRef.current?.rotation.set(-0.16, 0, -0.21);
      leftHandRef.current?.rotation.set(0.36, 0, 0);
      rightHandRef.current?.rotation.set(0.36, 0, 0);
    } else {
      leftArmRef.current?.rotation.set(0.03 + Math.sin(step) * 0.48 * walkAmount, 0, 0.05);
      rightArmRef.current?.rotation.set(0.03 - Math.sin(step) * 0.48 * walkAmount, 0, -0.05);
      leftForearmRef.current?.rotation.set(isMoving ? -0.25 : -0.06, 0, 0);
      rightForearmRef.current?.rotation.set(isMoving ? -0.25 : -0.06, 0, 0);
      leftHandRef.current?.rotation.set(0, 0, 0);
      rightHandRef.current?.rotation.set(0, 0, 0);
    }

    if (activity === 'read') {
      leftArmRef.current?.rotation.set(-0.46, 0.16, 0.14);
      rightArmRef.current?.rotation.set(-0.46, -0.16, -0.14);
      leftForearmRef.current?.rotation.set(-0.78, -0.1, 0);
      rightForearmRef.current?.rotation.set(-0.78, 0.1, 0);
      leftHandRef.current?.rotation.set(0.4, 0, -0.2);
      rightHandRef.current?.rotation.set(0.4, 0, 0.2);
    } else if (activity === 'phone' || activity === 'play') {
      rightArmRef.current?.rotation.set(-0.84, 0.24, -0.32);
      rightForearmRef.current?.rotation.set(-1.42, 0, 0);
      rightHandRef.current?.rotation.set(1.05, 0, 0);
      if (headRef.current) headRef.current.rotation.x = 0.24;
    } else if (activity === 'eat') {
      leftArmRef.current?.rotation.set(-0.42, 0, 0.14);
      leftForearmRef.current?.rotation.set(-0.36, 0, 0);
      rightArmRef.current?.rotation.set(-0.86, -0.24, -0.24);
      rightForearmRef.current?.rotation.set(-0.92, 0, -0.1);
      rightHandRef.current?.rotation.set(0.46, 0, 0);
    }

    leftLegRef.current?.rotation.set(seated ? -Math.PI / 2 : Math.sin(step) * 0.52 * walkAmount, 0, 0);
    rightLegRef.current?.rotation.set(seated ? -Math.PI / 2 : -Math.sin(step) * 0.52 * walkAmount, 0, 0);
    leftKneeRef.current?.rotation.set(seated ? Math.PI / 2 : 0, 0, 0);
    rightKneeRef.current?.rotation.set(seated ? Math.PI / 2 : 0, 0, 0);
  });

  const renderArm = (side: 'left' | 'right') => {
    const isLeft = side === 'left';
    return (
      <group
        ref={isLeft ? leftArmRef : rightArmRef}
        position={[isLeft ? -0.205 : 0.205, localShoulderY, 0.02]}
      >
        <mesh geometry={lod.upperArmGeo} material={shirtMat} position={[0, -0.125, 0]} />
        <group ref={isLeft ? leftForearmRef : rightForearmRef} position={[0, -0.24, 0]}>
          <mesh geometry={lod.forearmGeo} material={shirtMat} position={[0, -0.115, 0]} />
          <group ref={isLeft ? leftHandRef : rightHandRef} position={[0, -0.23, 0.01]}>
            <mesh geometry={lod.palmGeo} material={assets.skinMat} position={[0, 0, 0.03]} />
            {!isLeft && activity === 'read' && (
              <mesh
                geometry={lod.bookGeo}
                material={lod.bookMat}
                position={[-0.085, 0.045, 0.075]}
                rotation={[-0.36, 0, 0]}
              />
            )}
            {!isLeft && (activity === 'phone' || activity === 'play') && (
              <mesh geometry={lod.phoneGeo} material={lod.phoneMat} position={[0, 0, 0.08]} />
            )}
          </group>
        </group>
      </group>
    );
  };

  const renderLeg = (side: 'left' | 'right') => (
    <group
      ref={side === 'left' ? leftLegRef : rightLegRef}
      position={[side === 'left' ? -0.105 : 0.105, hipY, seatedOffsetZ]}
    >
      <mesh geometry={lod.thighGeo} material={assets.trouserMat} position={[0, -0.17, 0]} />
      <group
        ref={side === 'left' ? leftKneeRef : rightKneeRef}
        position={[0, -0.35, 0]}
        rotation={seated ? [Math.PI / 2, 0, 0] : [0, 0, 0]}
      >
        <mesh
          geometry={seated ? lod.shinSeatedGeo : lod.shinStandingGeo}
          material={assets.trouserMat}
          position={[0, seated ? -0.25 : -0.16, 0]}
        />
        <mesh
          geometry={lod.shoeGeo}
          material={assets.shoeMat}
          position={[0, seated ? -0.515 : -0.325, 0.09]}
        />
      </group>
    </group>
  );

  return (
    <group>
      <group ref={torsoRef} position={[0, seatedOffsetY, seatedOffsetZ]} rotation={[seatedLeanX, 0, 0]}>
        <mesh geometry={lod.torsoGeo} material={shirtMat} position={[0, localBodyY, 0]} />
        <group ref={headRef} position={[0, localHeadY, 0]}>
          <mesh geometry={lod.headGeo} material={assets.skinMat} />
          <mesh geometry={lod.hairCapGeo} material={assets.hairMat} position={[0, 0.018, -0.008]} />
        </group>
        {renderArm('left')}
        {renderArm('right')}
      </group>
      {renderLeg('left')}
      {renderLeg('right')}
    </group>
  );
}

type Props = {
  peers: MutableRefObject<Map<string, Peer>>;
  assets: ReturnType<typeof createSharedAssets>;
  layout: Layout | null;
  roomId?: string;
  rosterIds?: ReadonlySet<string>;
  smoothedPeersRef?: MutableRefObject<Map<string, SmoothedPeerState>>;
};
function Student({
  peers,
  assets,
  layout,
  roomId,
  smoothedPeersRef,
  id,
  full,
}: { id: string; full: boolean } & Props) {
  const group = useRef<T.Group>(null!);
  const sleepTiltRef = useRef<T.Group>(null);
  const sleepSpinRef = useRef<T.Group>(null);
  const sleepBlendRef = useRef(0);
  const sleepRevealRef = useRef(0);
  const moving = useRef(false);
  const [view, set] = useState(peers.current.get(id));
  useLayoutEffect(() => {
    const f = peers.current.get(id);
    if (!f || !group.current) return;
    const item = layout ? layout.items.find((i) => i.id === f.item) : findCampusBench(f.item);
    const { x, z, yaw, seated, sleeping } = transform(
      f,
      f.activity ? { action: f.activity, item, seat: f.seat } : null,
    );
    const y = layout ? 0 : getCampusElevation(x, z);
    group.current.position.set(x, y, z);
    group.current.rotation.y = yaw;
    if (smoothedPeersRef) {
      smoothedPeersRef.current.set(id, {
        prevX: x,
        prevZ: z,
        x,
        z,
        seen: f.seen,
        room: f.room,
        seated,
        sleeping,
      });
    }
    if (f.activity === 'sleep') {
      sleepBlendRef.current = 1;
      sleepRevealRef.current = 1;
    }
    // Seed initial position only when a peer entity first mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    return () => {
      smoothedPeersRef?.current.delete(id);
    };
  }, [id, smoothedPeersRef]);
  useFrame((_, dt) => {
    const f = peers.current.get(id);
    if (!f || (roomId !== undefined && f.room !== roomId)) return;
    if (
      !view ||
      f.activity !== view.activity ||
      f.name !== view.name ||
      f.color !== view.color ||
      f.item !== view.item ||
      f.seat !== view.seat ||
      f.food !== view.food ||
      f.foodAt !== view.foodAt
    )
      set(f);
    const item = layout ? layout.items.find((i) => i.id === f.item) : findCampusBench(f.item);
    const next = transform(f, f.activity ? { action: f.activity, item, seat: f.seat } : null);
    const targetY = layout ? 0 : getCampusElevation(next.x, next.z);
    const g = group.current;
    const prevX = g.position.x;
    const prevZ = g.position.z;
    const d = Math.hypot(prevX - next.x, prevZ - next.z);
    const snapped = d > 3;
    const blend = snapped ? 1 : 1 - Math.exp(-Math.min(dt, 0.25) * 12);
    g.position.x += (next.x - g.position.x) * blend;
    g.position.y += (targetY - g.position.y) * blend;
    g.position.z += (next.z - g.position.z) * blend;
    g.rotation.y += shortestAngleDelta(g.rotation.y, next.yaw) * blend;
    moving.current = f.moving && Date.now() - f.seen < 600;

    if (smoothedPeersRef) {
      smoothedPeersRef.current.set(id, {
        prevX: snapped ? g.position.x : prevX,
        prevZ: snapped ? g.position.z : prevZ,
        x: g.position.x,
        z: g.position.z,
        seen: f.seen,
        room: f.room,
        seated: next.seated,
        sleeping: next.sleeping,
      });
    }

    sleepBlendRef.current = stepSleepTransition(sleepBlendRef.current, Boolean(next.sleeping), dt);
    const raw = sleepBlendRef.current;
    const eased = raw * raw * (3 - 2 * raw);
    sleepRevealRef.current = Math.max(0, Math.min(1, (eased - 0.15) / 0.85));
    if (sleepTiltRef.current) {
      sleepTiltRef.current.position.set(
        SLEEP_BODY_TRANSFORM.offsetX * eased,
        SLEEP_BODY_TRANSFORM.offsetY * eased,
        SLEEP_BODY_TRANSFORM.offsetZ * eased,
      );
      sleepTiltRef.current.rotation.x = SLEEP_BODY_TRANSFORM.tiltX * eased;
    }
    if (sleepSpinRef.current) {
      sleepSpinRef.current.rotation.y = SLEEP_BODY_TRANSFORM.sideYaw * eased;
    }
  });
  const sleeping = view?.activity === 'sleep';
  const eating = view?.activity === 'eat';
  const seated = ['eat', 'sit', 'study', 'rest', 'read'].includes(view?.activity || '');
  const activeItem = view?.item
    ? layout
      ? layout.items.find((i) => i.id === view.item)
      : findCampusBench(view.item)
    : undefined;
  return (
    <>
      {eating && activeItem && (
        <ServedDish item={activeItem} food={view?.food || 'Rice bowl'} foodAt={view?.foodAt} />
      )}
      <group ref={group}>
        {view && (
          <>
            <group ref={sleepTiltRef}>
              <group ref={sleepSpinRef}>
                {full ? (
                  <StudentCharacter
                    walking={!sleeping}
                    activity={view.activity}
                    food={view.food}
                    foodAt={view.foodAt}
                    assets={assets}
                    color={view.color}
                    remoteMovingRef={moving}
                    seated={seated}
                    isStudying={view.activity === 'study'}
                  />
                ) : (
                  <DistantStudentCharacter
                    assets={assets}
                    color={view.color}
                    activity={view.activity}
                    seated={seated}
                    walking={!sleeping}
                    remoteMovingRef={moving}
                  />
                )}
              </group>
            </group>
            {sleeping && <SleepBlanket revealRef={sleepRevealRef} />}
            {full && (
              <SpriteLabel
                text={view.name + (view.activity ? ' · ' + view.activity : '')}
                position={[0, sleeping ? 1.38 : 2, 0]}
                width={2.5}
                height={0.75}
              />
            )}
          </>
        )}
      </group>
    </>
  );
}
export function Peers({ p, ...props }: { p: Point } & Props) {
  const [ids, update] = useState<string[]>([]);
  const last = useRef(0);
  useEffect(() => {
    props.smoothedPeersRef?.current.clear();
  }, [props.roomId, props.smoothedPeersRef]);
  useFrame(({ clock, size }) => {
    if (clock.elapsedTime - last.current < 0.32) return;
    last.current = clock.elapsedTime;
    const next = selectVisiblePeers(props.peers.current.values(), p, {
      isMobile: size.width < 700,
      roomId: props.roomId,
      rosterIds: props.rosterIds,
    }).map(({ peer, full }) => (full ? '!' : '.') + peer.id);
    if (next.join() !== ids.join()) update(next);
  });
  return (
    <>
      {ids.map((k) => (
        <Student {...props} key={k.slice(1)} id={k.slice(1)} full={k[0] === '!'} />
      ))}
    </>
  );
}
