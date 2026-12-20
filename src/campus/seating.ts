import type { Activity } from './activities';
import type { Item } from './catalog';

export type SeatSlot = 'left' | 'middle' | 'right';
export type SeatKind = 'bench' | 'sofa';
export type SeatMember = { id: string; seat: string | null };
export type SeatChoice = { seat: SeatSlot; occupied: boolean; current: boolean };

export const BENCH_SEAT_OFFSETS = {
  left: -0.78,
  middle: 0,
  right: 0.78,
} as const satisfies Record<SeatSlot, number>;

export const SOFA_SEAT_OFFSETS = {
  left: -0.54,
  right: 0.54,
} as const satisfies Record<Exclude<SeatSlot, 'middle'>, number>;

export const SOFA_SEAT_X = 0.54;
/**
 * Sofa-only local Z anchor for the seated rig. The shared seated rig places hips
 * 0.08m forward of its root, so a -0.04m anchor centres them over the deeper
 * cushion while keeping shins clear of the cushion/base front.
 */
export const SOFA_SEAT_ANCHOR_Z = -0.04;
export const SOFA_CUSHION_WIDTH = 1;
export const SOFA_CUSHION_DEPTH = 0.68;
export const SOFA_CUSHION_CENTER_Z = 0;
export const SOFA_CUSHION_TOP_Y = 0.494;
export const SOFA_CUSHION_HEIGHT = 0.114;
export const SOFA_BASE_BOTTOM_Y = 0.14;
export const SOFA_BASE_TOP_Y = 0.38;
export const SOFA_BASE_DEPTH = 0.68;
export const SOFA_LUMBAR_FRONT_Z = -0.13;
export const SOFA_LUMBAR_CENTER_Z = -0.215;
export const SOFA_LUMBAR_DEPTH = 0.17;
export const SOFA_LUMBAR_CENTER_Y = 0.73;
export const SOFA_LUMBAR_HEIGHT = 0.48;
export const SOFA_LUMBAR_WIDTH = 2;
/** Sofa-only prompt margin; the renderer/server stay inside the shared 2.5m centre guard. */
export const SOFA_INTERACTION_REACH = 1.75;
export const DEFAULT_INTERACTION_REACH = 1.22;
export const INTERACTION_MAX_CENTER_DISTANCE = 2.5;

const ANCHORED_ACTIVITIES: readonly Activity[] = [
  'sleep',
  'sit',
  'eat',
  'study',
  'rest',
  'read',
];

export function isBenchId(id: string | undefined): boolean {
  return !!id && /^bench-\d+$/.test(id);
}

export function seatKindForItem(item: Pick<Item, 'id' | 'kind'> | undefined): SeatKind | undefined {
  if (!item) return undefined;
  if (item.kind === 'sofa') return 'sofa';
  if (isBenchId(item.id)) return 'bench';
  return undefined;
}

export function seatSlotsForKind(kind: SeatKind): readonly SeatSlot[] {
  return kind === 'bench' ? ['left', 'middle', 'right'] : ['left', 'right'];
}

export function seatOffsetFor(item: Pick<Item, 'id' | 'kind'>, seat: SeatSlot): number | undefined {
  const kind = seatKindForItem(item);
  if (kind === 'bench') return BENCH_SEAT_OFFSETS[seat];
  if (kind === 'sofa' && seat !== 'middle') return SOFA_SEAT_OFFSETS[seat];
  return undefined;
}

export function seatToken(itemId: string, seat: SeatSlot): string {
  return itemId + ':' + seat;
}

/**
 * Reads a canonical server seat token for one furniture item.
 * Plain bench/sofa IDs are legacy aliases for MIDDLE/LEFT respectively.
 */
export function seatFromRoster(
  item: Pick<Item, 'id' | 'kind'>,
  rosterSeat: string | null | undefined,
): SeatSlot | undefined {
  if (!rosterSeat) return undefined;
  const kind = seatKindForItem(item);
  if (!kind) return undefined;
  if (rosterSeat === item.id) return kind === 'bench' ? 'middle' : 'left';
  const prefix = item.id + ':';
  if (!rosterSeat.startsWith(prefix)) return undefined;
  const slot = rosterSeat.slice(prefix.length);
  if (!seatSlotsForKind(kind).includes(slot as SeatSlot)) return undefined;
  return slot as SeatSlot;
}

export function seatOccupants(
  item: Pick<Item, 'id' | 'kind'>,
  roster: readonly SeatMember[],
): Map<SeatSlot, string> {
  const occupants = new Map<SeatSlot, string>();
  for (const member of roster) {
    const seat = seatFromRoster(item, member.seat);
    if (seat) occupants.set(seat, member.id);
  }
  return occupants;
}

export function seatChoices(
  item: Pick<Item, 'id' | 'kind'>,
  roster: readonly SeatMember[],
  selfId?: string,
  currentSeat?: SeatSlot,
): SeatChoice[] {
  const kind = seatKindForItem(item);
  if (!kind) return [];
  const occupants = seatOccupants(item, roster);
  return seatSlotsForKind(kind).map((seat) => {
    const occupant = occupants.get(seat);
    const current = currentSeat ? currentSeat === seat : occupant !== undefined && occupant === selfId;
    return { seat, occupied: occupant !== undefined && occupant !== selfId, current };
  });
}

export function hasOtherSeatOccupant(
  item: Pick<Item, 'id' | 'kind'>,
  roster: readonly SeatMember[],
  selfId?: string,
): boolean {
  return seatChoices(item, roster, selfId).some((choice) => choice.occupied);
}

export function defaultSeatFor(item: Pick<Item, 'id' | 'kind'>): SeatSlot {
  return seatKindForItem(item) === 'bench' ? 'middle' : 'left';
}

export function seatWorldTransform(item: Item, seat: SeatSlot) {
  const offset = seatOffsetFor(item, seat) ?? 0;
  const forwardOffset = seatKindForItem(item) === 'sofa' ? SOFA_SEAT_ANCHOR_Z : 0;
  const yaw = (item.turn * Math.PI) / 2;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return {
    x: item.x + offset * cos + forwardOffset * sin,
    z: item.z - offset * sin + forwardOffset * cos,
    yaw,
  };
}

/**
 * A seated frame may only be rendered at a seat the server roster confirms.
 * Bench/sofa frames require a slot; chair/bed frames keep their plain item ID.
 */
export function frameSeatMatchesRoster(
  itemId: string | undefined,
  seat: SeatSlot | undefined,
  activity: Activity | undefined,
  items: readonly Item[],
  rosterSeat: string | null | undefined,
): boolean {
  if (!itemId || !activity || !ANCHORED_ACTIVITIES.includes(activity)) return true;
  const bench = isBenchId(itemId);
  const kind = bench ? 'bench' : items.find((item) => item.id === itemId)?.kind;
  if (kind === 'bench') {
    if (!seat) return false;
    return rosterSeat === seatToken(itemId, seat) || (rosterSeat === itemId && seat === 'middle');
  }
  if (kind === 'sofa') {
    if (!seat || seat === 'middle') return false;
    return rosterSeat === seatToken(itemId, seat) || (rosterSeat === itemId && seat === 'left');
  }
  return rosterSeat === itemId;
}
