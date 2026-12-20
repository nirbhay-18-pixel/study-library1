import { bounds, type Item, type Layout } from './catalog';
import {
  CAMPUS_BENCHES,
  benchBounds,
  benchToItem,
  distance,
  type CampusBench,
  type Point,
} from './world';
import type { TV } from './rooms';
import {
  DEFAULT_INTERACTION_REACH,
  INTERACTION_MAX_CENTER_DISTANCE,
  SOFA_INTERACTION_REACH,
  seatKindForItem,
  seatWorldTransform,
  type SeatSlot,
} from './seating';
export const prompts = {
  bed: 'Sleep',
  sofa: 'Relax',
  chair: 'Sit',
  tv: 'Watch TV',
  console: 'Play Star Pile',
};
export type Activity = 'sleep' | 'sit' | 'eat' | 'phone' | 'watch' | 'play' | 'rest' | 'study' | 'read';
export type Pose = { action: Activity; item?: Item; seat?: SeatSlot };
export function nearby(p: Point, layout: Layout) {
  let nearest = -1;
  let nearestDistance = Number.POSITIVE_INFINITY;
  layout.items.forEach((i, index) => {
    if (!Object.prototype.hasOwnProperty.call(prompts, i.kind)) return;
    const d = distance(p, bounds(i));
    const reach = seatKindForItem(i) === 'sofa' ? SOFA_INTERACTION_REACH : DEFAULT_INTERACTION_REACH;
    // Compare each item against its own reach; a closer-limit item must not suppress a valid sofa.
    if (
      d < reach &&
      Math.hypot(i.x - p.x, i.z - p.z) <= INTERACTION_MAX_CENTER_DISTANCE &&
      d < nearestDistance
    ) {
      nearest = index;
      nearestDistance = d;
    }
  });
  return nearest < 0 ? -1 : nearest + 3;
}
export function nearbyBench(p: Point): number {
  let nearest = -1,
    limit = 1.15;
  CAMPUS_BENCHES.forEach((b, index) => {
    const d = distance(p, benchBounds(b));
    if (d < limit) {
      nearest = index;
      limit = d;
    }
  });
  return nearest < 0 ? -1 : nearest + 3;
}
export function benchPose(bench: CampusBench, reading = true, seat: SeatSlot = 'middle'): Pose {
  return { action: reading ? 'read' : 'rest', item: benchToItem(bench), seat };
}
export function poseFor(item: Item, study: boolean, seat?: SeatSlot): Pose {
  const action: Activity =
    item.kind === 'bed'
      ? 'sleep'
      : item.kind === 'sofa'
        ? 'rest'
        : item.kind === 'tv'
          ? 'watch'
          : item.kind === 'console'
            ? 'play'
            : study
              ? 'study'
              : 'sit';
  return seat && seatKindForItem(item) ? { action, item, seat } : { action, item };
}
export const positionAt = (tv: TV, now: number) =>
  tv.playing ? (tv.at + Math.max(0, now - tv.time)) % 60000 : tv.at;
export function transform(p: Point & { yaw: number }, pose: Pose | null) {
  const item = pose?.item;
  const seated = !!item && ['sofa', 'chair'].includes(item.kind);
  const sleeping = item?.kind === 'bed';
  const anchored = !!item && (seated || sleeping);
  const seat = item && pose?.seat && seatKindForItem(item) ? seatWorldTransform(item, pose.seat) : null;
  const yaw = item
    ? anchored
      ? (item.turn * Math.PI) / 2
      : Math.atan2(item.x - p.x, item.z - p.z)
    : p.yaw;
  return {
    x: seat ? seat.x : anchored && item ? item.x : p.x,
    z: seat ? seat.z : anchored && item ? item.z : p.z,
    yaw,
    seated,
    sleeping,
  };
}
