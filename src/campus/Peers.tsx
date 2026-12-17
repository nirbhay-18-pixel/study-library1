import { useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import { SpriteLabel, StudentCharacter, type createSharedAssets } from '../components/Library3D';
import { shortestAngleDelta } from '../utils/mobileControls';
import { transform } from './activities';
import type { Layout } from './catalog';
import { ServedDish, SleepBlanket } from './Interior';
import { SLEEP_BODY_TRANSFORM, stepSleepTransition } from './sleepPose';
import type { Peer } from './useNetwork';
import { findCampusBench, getCampusElevation, type Point } from './world';
type Props = {
  peers: MutableRefObject<Map<string, Peer>>;
  assets: ReturnType<typeof createSharedAssets>;
  layout: Layout | null;
};
function Student({ peers, assets, layout, id, full }: { id: string; full: boolean } & Props) {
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
    const { x, z, yaw } = transform(f, f.activity ? { action: f.activity, item } : null);
    const y = layout ? 0 : getCampusElevation(x, z);
    group.current.position.set(x, y, z);
    group.current.rotation.y = yaw;
    if (f.activity === 'sleep') {
      sleepBlendRef.current = 1;
      sleepRevealRef.current = 1;
    }
    // Seed initial position only when a peer entity first mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useFrame((_, dt) => {
    const f = peers.current.get(id);
    if (!f) return;
    if (
      !view ||
      f.activity !== view.activity ||
      f.name !== view.name ||
      f.color !== view.color ||
      f.item !== view.item ||
      f.food !== view.food ||
      f.foodAt !== view.foodAt
    )
      set(f);
    const item = layout ? layout.items.find((i) => i.id === f.item) : findCampusBench(f.item);
    const next = transform(f, f.activity ? { action: f.activity, item } : null);
    const targetY = layout ? 0 : getCampusElevation(next.x, next.z);
    const g = group.current;
    const d = Math.hypot(g.position.x - next.x, g.position.z - next.z);
    const blend = d > 3 ? 1 : 1 - Math.exp(-Math.min(dt, 0.25) * 12);
    g.position.x += (next.x - g.position.x) * blend;
    g.position.y += (targetY - g.position.y) * blend;
    g.position.z += (next.z - g.position.z) * blend;
    g.rotation.y += shortestAngleDelta(g.rotation.y, next.yaw) * blend;
    moving.current = f.moving && Date.now() - f.seen < 600;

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
                  <mesh position-y={seated ? 0.85 : 1}>
                    <capsuleGeometry args={[0.26, seated ? 0.44 : 0.92, 3, 6]} />
                    <meshStandardMaterial color={view.color} />
                  </mesh>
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
  useFrame(({ clock, size }) => {
    if (clock.elapsedTime - last.current < 0.32) return;
    last.current = clock.elapsedTime;
    const dist = (f: Peer) => Math.hypot(p.x - f.x, p.z - f.z);
    const now = Date.now(),
      small = size.width < 700;
    const maxDist = props.layout ? 28 : 60;
    const next = [...props.peers.current.values()]
      .filter((f) => now - f.seen < 65000 && dist(f) < maxDist)
      .sort((a, b) => dist(a) - dist(b))
      .slice(0, small ? 16 : 32)
      .map((f, i) => (i < (small ? 3 : 6) && dist(f) < 12 ? '!' : '.') + f.id);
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
