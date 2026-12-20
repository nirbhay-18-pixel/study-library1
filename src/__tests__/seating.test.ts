import { describe, expect, it } from 'vitest';
import { benchPose, poseFor, transform } from '../campus/activities';
import { initialLayout, type Item } from '../campus/catalog';
import {
  BENCH_SEAT_OFFSETS,
  SOFA_BASE_BOTTOM_Y,
  SOFA_BASE_DEPTH,
  SOFA_BASE_TOP_Y,
  SOFA_CUSHION_CENTER_Z,
  SOFA_CUSHION_DEPTH,
  SOFA_CUSHION_HEIGHT,
  SOFA_CUSHION_TOP_Y,
  SOFA_CUSHION_WIDTH,
  SOFA_LUMBAR_CENTER_Y,
  SOFA_LUMBAR_CENTER_Z,
  SOFA_LUMBAR_DEPTH,
  SOFA_LUMBAR_FRONT_Z,
  SOFA_LUMBAR_HEIGHT,
  SOFA_LUMBAR_WIDTH,
  SOFA_SEAT_OFFSETS,
  SOFA_SEAT_X,
  defaultSeatFor,
  frameSeatMatchesRoster,
  hasOtherSeatOccupant,
  isBenchId,
  seatChoices,
  seatFromRoster,
  seatKindForItem,
  seatOccupants,
  seatOffsetFor,
  seatSlotsForKind,
  seatToken,
  seatWorldTransform,
  type SeatMember,
  type SeatSlot,
} from '../campus/seating';
import { CAMPUS_BENCHES, benchToItem } from '../campus/world';

const TURNS = [0, 1, 2, 3] as const;

function benchItem(id = 'bench-0'): Item {
  return benchToItem(CAMPUS_BENCHES.find((b) => b.id === id) ?? CAMPUS_BENCHES[0]);
}

function sofaItem(): Item {
  const sofa = initialLayout().items.find((item) => item.kind === 'sofa');
  expect(sofa).toBeDefined();
  return sofa!;
}

function itemAt(turn: number, kind: 'chair' | 'sofa' = 'chair', id = 'bench-0'): Item {
  return { id, kind, x: 2, z: 3, turn };
}

describe('bench and sofa seat slots', () => {
  it('classifies only benches and sofas as multi-seat furniture', () => {
    expect(isBenchId('bench-0')).toBe(true);
    expect(isBenchId('bench-13')).toBe(true);
    expect(isBenchId('base6')).toBe(false);
    expect(seatKindForItem(benchItem())).toBe('bench');
    expect(seatKindForItem(sofaItem())).toBe('sofa');
    expect(seatKindForItem(initialLayout().items.find((item) => item.kind === 'chair'))).toBeUndefined();
    expect(seatKindForItem(undefined)).toBeUndefined();

    expect(seatSlotsForKind('bench')).toEqual(['left', 'middle', 'right']);
    expect(seatSlotsForKind('sofa')).toEqual(['left', 'right']);
    expect(defaultSeatFor(benchItem())).toBe('middle');
    expect(defaultSeatFor(sofaItem())).toBe('left');
  });

  it('orients LEFT, MIDDLE, and RIGHT correctly for all four bench rotations', () => {
    expect(new Set(CAMPUS_BENCHES.map((bench) => ((bench.turn % 4) + 4) % 4))).toEqual(
      new Set(TURNS),
    );
    const expected: Record<number, Record<SeatSlot, [number, number]>> = {
      0: { left: [1.22, 3], middle: [2, 3], right: [2.78, 3] },
      1: { left: [2, 3.78], middle: [2, 3], right: [2, 2.22] },
      2: { left: [2.78, 3], middle: [2, 3], right: [1.22, 3] },
      3: { left: [2, 2.22], middle: [2, 3], right: [2, 3.78] },
    };
    for (const turn of TURNS) {
      const item = itemAt(turn);
      for (const seat of seatSlotsForKind('bench')) {
        const transformSeat = seatWorldTransform(item, seat);
        expect(transformSeat.x).toBeCloseTo(expected[turn][seat][0], 10);
        expect(transformSeat.z).toBeCloseTo(expected[turn][seat][1], 10);
        expect(transformSeat.yaw).toBeCloseTo((turn * Math.PI) / 2, 10);
      }
      expect(seatOffsetFor(item, 'left')).toBe(BENCH_SEAT_OFFSETS.left);
      expect(seatOffsetFor(item, 'middle')).toBe(BENCH_SEAT_OFFSETS.middle);
      expect(seatOffsetFor(item, 'right')).toBe(BENCH_SEAT_OFFSETS.right);
    }
  });

  it('orients sofa LEFT and RIGHT for all four rotations with no middle seat', () => {
    const expected: Record<number, Record<'left' | 'right', [number, number]>> = {
      0: { left: [1.46, 2.96], right: [2.54, 2.96] },
      1: { left: [1.96, 3.54], right: [1.96, 2.46] },
      2: { left: [2.54, 3.04], right: [1.46, 3.04] },
      3: { left: [2.04, 2.46], right: [2.04, 3.54] },
    };
    for (const turn of TURNS) {
      const item = itemAt(turn, 'sofa', 'base6');
      expect(seatKindForItem(item)).toBe('sofa');
      expect(seatOffsetFor(item, 'middle')).toBeUndefined();
      for (const seat of ['left', 'right'] as const) {
        const transformSeat = seatWorldTransform(item, seat);
        expect(transformSeat.x).toBeCloseTo(expected[turn][seat][0], 10);
        expect(transformSeat.z).toBeCloseTo(expected[turn][seat][1], 10);
        expect(transformSeat.yaw).toBeCloseTo((turn * Math.PI) / 2, 10);
      }
      expect(seatOffsetFor(item, 'left')).toBe(SOFA_SEAT_OFFSETS.left);
      expect(seatOffsetFor(item, 'right')).toBe(SOFA_SEAT_OFFSETS.right);
    }
  });

  it('matches all 14 campus benches and applies seat transforms through activities', () => {
    expect(CAMPUS_BENCHES).toHaveLength(14);
    for (const bench of CAMPUS_BENCHES) {
      const item = benchToItem(bench);
      for (const seat of ['left', 'middle', 'right'] as const) {
        const pose = benchPose(bench, true, seat);
        expect(pose.item?.id).toBe(bench.id);
        expect(pose.seat).toBe(seat);
        const body = transform({ x: bench.x, z: bench.z + 1, yaw: Math.PI }, pose);
        const expected = seatWorldTransform(item, seat);
        expect(body.x).toBeCloseTo(expected.x, 10);
        expect(body.z).toBeCloseTo(expected.z, 10);
        expect(body.yaw).toBeCloseTo(expected.yaw, 10);
        expect(body.seated).toBe(true);
      }
    }
    expect(benchPose(CAMPUS_BENCHES[0], true).seat).toBe('middle');
    expect(benchPose(CAMPUS_BENCHES[0], false, 'right')).toMatchObject({
      action: 'rest',
      seat: 'right',
    });
  });

  it('applies sofa seat transforms through poseFor and leaves other furniture anchored', () => {
    const sofa = sofaItem();
    expect(poseFor(sofa, false).seat).toBeUndefined();
    for (const seat of ['left', 'right'] as const) {
      const pose = poseFor(sofa, false, seat);
      expect(pose).toMatchObject({ action: 'rest', seat });
      const body = transform({ x: sofa.x, z: sofa.z + 1, yaw: 0 }, pose);
      const expected = seatWorldTransform(sofa, seat);
      expect(body.x).toBeCloseTo(expected.x, 10);
      expect(body.z).toBeCloseTo(expected.z, 10);
      expect(body.yaw).toBeCloseTo(expected.yaw, 10);
      expect(body.seated).toBe(true);
    }
    const chair = initialLayout().items.find((item) => item.kind === 'chair')!;
    expect(poseFor(chair, false, 'left')).toEqual(poseFor(chair, false));
    expect(seatOffsetFor(sofa, 'middle')).toBeUndefined();
    expect(seatOffsetFor(chair, 'left')).toBeUndefined();
  });
});

describe('seat tokens, occupancy, and defaults', () => {
  const bench = benchItem()
  const sofa = sofaItem();
  const roster = (...members: Array<[string, string | null]>): SeatMember[] =>
    members.map(([id, seat]) => ({ id, seat }));

  it('builds and parses canonical tokens with legacy plain aliases', () => {
    expect(seatToken('bench-3', 'left')).toBe('bench-3:left');
    expect(seatToken(sofa.id, 'right')).toBe(sofa.id + ':right');
    expect(seatFromRoster(bench, bench.id + ':left')).toBe('left');
    expect(seatFromRoster(bench, bench.id + ':right')).toBe('right');
    expect(seatFromRoster(bench, bench.id)).toBe('middle');
    expect(seatFromRoster(sofa, sofa.id + ':left')).toBe('left');
    expect(seatFromRoster(sofa, sofa.id + ':right')).toBe('right');
    expect(seatFromRoster(sofa, sofa.id)).toBe('left');
    expect(seatFromRoster(sofa, sofa.id + ':middle')).toBeUndefined();
    expect(seatFromRoster(sofa, bench.id + ':left')).toBeUndefined();
    expect(seatFromRoster(sofa, 'base6:Left')).toBeUndefined();
    expect(seatFromRoster({ id: 'chair-1', kind: 'chair' }, 'chair-1')).toBeUndefined();
  });

  it('treats all-empty benches as MIDDLE and all-empty sofas as LEFT', () => {
    expect(hasOtherSeatOccupant(bench, roster(), 'me')).toBe(false);
    expect(defaultSeatFor(bench)).toBe('middle');
    expect(hasOtherSeatOccupant(sofa, roster(), 'me')).toBe(false);
    expect(defaultSeatFor(sofa)).toBe('left');
    expect(seatChoices(bench, roster(), 'me')).toEqual([
      { seat: 'left', occupied: false, current: false },
      { seat: 'middle', occupied: false, current: false },
      { seat: 'right', occupied: false, current: false },
    ]);
    expect(seatChoices(sofa, roster(), 'me')).toEqual([
      { seat: 'left', occupied: false, current: false },
      { seat: 'right', occupied: false, current: false },
    ]);
  });

  it('shows occupied and available seats when another student sits', () => {
    const benchRoster = roster(['alice', 'bench-0:middle'], ['bob', null]);
    expect(hasOtherSeatOccupant(bench, benchRoster, 'me')).toBe(true);
    expect(Array.from(seatOccupants(bench, benchRoster))).toEqual([['middle', 'alice']]);
    expect(seatChoices(bench, benchRoster, 'me')).toEqual([
      { seat: 'left', occupied: false, current: false },
      { seat: 'middle', occupied: true, current: false },
      { seat: 'right', occupied: false, current: false },
    ]);

    const sofaRoster = roster(['alice', sofa.id + ':left']);
    expect(hasOtherSeatOccupant(sofa, sofaRoster, 'me')).toBe(true);
    expect(seatChoices(sofa, sofaRoster, 'me')).toEqual([
      { seat: 'left', occupied: true, current: false },
      { seat: 'right', occupied: false, current: false },
    ]);
  });

  it('excludes self while switching and reports legacy plain sofa seating as LEFT', () => {
    const switching = roster(['me', sofa.id + ':left'], ['alice', sofa.id + ':right']);
    expect(seatChoices(sofa, switching, 'me', 'left')).toEqual([
      { seat: 'left', occupied: false, current: true },
      { seat: 'right', occupied: true, current: false },
    ]);
    const legacy = roster(['alice', sofa.id]);
    expect(seatChoices(sofa, legacy, 'me')).toEqual([
      { seat: 'left', occupied: true, current: false },
      { seat: 'right', occupied: false, current: false },
    ]);
    const legacyBench = roster(['alice', bench.id]);
    expect(seatChoices(bench, legacyBench, 'me')).toEqual([
      { seat: 'left', occupied: false, current: false },
      { seat: 'middle', occupied: true, current: false },
      { seat: 'right', occupied: false, current: false },
    ]);
  });

  it('reports full occupancy and confirms signed frames only against the roster seat', () => {
    const fullBench = roster(
      ['alice', 'bench-0:left'],
      ['bob', 'bench-0:middle'],
      ['cara', 'bench-0:right'],
    );
    expect(seatChoices(bench, fullBench, 'me').every((choice) => choice.occupied)).toBe(true);
    const fullSofa = roster(['alice', sofa.id + ':left'], ['bob', sofa.id + ':right']);
    expect(seatChoices(sofa, fullSofa, 'me').every((choice) => choice.occupied)).toBe(true);

    const items = initialLayout().items;
    expect(frameSeatMatchesRoster('bench-0', 'left', 'read', items, 'bench-0:left')).toBe(true);
    expect(frameSeatMatchesRoster('bench-0', 'left', 'read', items, 'bench-0:right')).toBe(false);
    expect(frameSeatMatchesRoster('bench-0', 'middle', 'rest', items, 'bench-0')).toBe(true);
    expect(frameSeatMatchesRoster('bench-0', undefined, 'read', items, 'bench-0:left')).toBe(false);
    expect(frameSeatMatchesRoster(sofa.id, 'left', 'rest', items, sofa.id + ':left')).toBe(true);
    expect(frameSeatMatchesRoster(sofa.id, 'left', 'rest', items, sofa.id)).toBe(true);
    expect(frameSeatMatchesRoster(sofa.id, 'right', 'rest', items, sofa.id)).toBe(false);
    expect(frameSeatMatchesRoster(sofa.id, 'middle', 'rest', items, sofa.id + ':middle')).toBe(false);
    expect(frameSeatMatchesRoster(sofa.id, undefined, 'rest', items, sofa.id + ':left')).toBe(false);
    expect(frameSeatMatchesRoster(sofa.id, 'left', undefined, items, sofa.id + ':left')).toBe(true);
  });

  it('preserves chair and bed roster checks and non-anchored activities', () => {
    const items = initialLayout().items;
    const chair = items.find((item) => item.kind === 'chair')!;
    const bed = items.find((item) => item.kind === 'bed')!;
    expect(frameSeatMatchesRoster(chair.id, undefined, 'sit', items, chair.id)).toBe(true);
    expect(frameSeatMatchesRoster(chair.id, undefined, 'sit', items, null)).toBe(false);
    expect(frameSeatMatchesRoster(bed.id, undefined, 'sleep', items, bed.id)).toBe(true);
    expect(frameSeatMatchesRoster(chair.id, undefined, 'watch', items, null)).toBe(true);
    expect(frameSeatMatchesRoster(sofa.id, 'left', 'phone', items, null)).toBe(true);
  });
});

describe('seating geometry clearances', () => {
  // Fixed shared seated rig measurements from Library3D.tsx (never modified by seating).
  const RIG = {
    hipY: 0.56,
    offsetZ: 0.08,
    thighRadius: 0.066,
    shinRadius: 0.056,
    shinCenterZ: 0.43,
    shoeCenterZ: 0.52,
    shoeDepth: 0.23,
    shoeTopY: 0.09,
    torsoRadius: 0.175,
    torsoCenterY: 0.92,
    headY: 1.44,
    headRadius: 0.16,
    shoulderXOffset: 0.205,
    upperArmRadius: 0.056,
    leanRead: 0.05,
    leanRest: -0.04,
  };
  const thighUndersideY = RIG.hipY - RIG.thighRadius;
  const torsoBackZ = (lean: number) =>
    RIG.offsetZ + (RIG.torsoCenterY - RIG.hipY) * Math.sin(lean) - RIG.torsoRadius;
  const shinBackZ = RIG.shinCenterZ - RIG.shinRadius;
  const shoeBackZ = RIG.shoeCenterZ - RIG.shoeDepth / 2;
  const shoulderHalfWidth = RIG.shoulderXOffset + RIG.upperArmRadius;

  it('seats both sofa sitters on the fixed rig with no cushion, base, or backrest clipping', () => {
    expect(SOFA_SEAT_OFFSETS.left).toBe(-SOFA_SEAT_X);
    expect(SOFA_SEAT_OFFSETS.right).toBe(SOFA_SEAT_X);

    // Two 1m cushions sit inside the 2.6m frame with a small centre gap and clear both armrests (inner faces ±1.04).
    const cushionInnerEdge = SOFA_SEAT_X - SOFA_CUSHION_WIDTH / 2;
    const cushionOuterEdge = SOFA_SEAT_X + SOFA_CUSHION_WIDTH / 2;
    expect(cushionInnerEdge).toBeGreaterThan(0);
    expect(cushionOuterEdge).toBeCloseTo(1.04, 10);
    expect(SOFA_SEAT_X + shoulderHalfWidth).toBeLessThan(1.04);

    // Two sitters clear each other in the lateral direction and stay clear of the armrests.
    expect(SOFA_SEAT_OFFSETS.right - SOFA_SEAT_OFFSETS.left).toBeGreaterThan(2 * shoulderHalfWidth);

    // Cushion top meets the thigh underside and the cushion/base front ends before the shins and shoes.
    expect(SOFA_CUSHION_TOP_Y).toBeCloseTo(thighUndersideY, 10);
    expect(SOFA_CUSHION_TOP_Y - SOFA_CUSHION_HEIGHT).toBeCloseTo(SOFA_BASE_TOP_Y, 10);
    expect(SOFA_BASE_BOTTOM_Y).toBeLessThan(SOFA_BASE_TOP_Y);
    expect(SOFA_BASE_BOTTOM_Y).toBeGreaterThan(RIG.shoeTopY); // shoes stay clear below the base
    const cushionFrontZ = SOFA_CUSHION_CENTER_Z + SOFA_CUSHION_DEPTH / 2;
    const baseFrontZ = SOFA_BASE_DEPTH / 2;
    expect(cushionFrontZ).toBeCloseTo(0.34, 10);
    expect(baseFrontZ).toBeCloseTo(0.34, 10);
    expect(cushionFrontZ).toBeLessThan(shinBackZ);
    expect(baseFrontZ).toBeLessThan(shinBackZ);
    expect(baseFrontZ).toBeLessThan(shoeBackZ);

    // The lumbar pad sits flush on the backrest front and just behind both supported torso lean angles.
    const lumbarBackZ = SOFA_LUMBAR_CENTER_Z - SOFA_LUMBAR_DEPTH / 2;
    const backrestFrontZ = -0.44 + 0.28 / 2;
    expect(SOFA_LUMBAR_FRONT_Z).toBeCloseTo(SOFA_LUMBAR_CENTER_Z + SOFA_LUMBAR_DEPTH / 2, 10);
    expect(lumbarBackZ).toBeCloseTo(backrestFrontZ, 10);
    expect(SOFA_LUMBAR_FRONT_Z).toBeLessThan(torsoBackZ(RIG.leanRest));
    expect(SOFA_LUMBAR_FRONT_Z).toBeLessThan(torsoBackZ(RIG.leanRead));
    expect(torsoBackZ(RIG.leanRest) - SOFA_LUMBAR_FRONT_Z).toBeGreaterThan(0);
    expect(torsoBackZ(RIG.leanRest) - SOFA_LUMBAR_FRONT_Z).toBeLessThan(0.03);
    expect(torsoBackZ(RIG.leanRead) - SOFA_LUMBAR_FRONT_Z).toBeLessThan(0.06);
    expect(SOFA_LUMBAR_WIDTH).toBeLessThanOrEqual(2.08); // clears both armrest inner faces at ±1.04
    const lumbarBottomY = SOFA_LUMBAR_CENTER_Y - SOFA_LUMBAR_HEIGHT / 2;
    expect(lumbarBottomY).toBeLessThanOrEqual(SOFA_CUSHION_TOP_Y);
    expect(lumbarBottomY).toBeGreaterThanOrEqual(SOFA_BASE_TOP_Y);
    expect(SOFA_LUMBAR_CENTER_Y + SOFA_LUMBAR_HEIGHT / 2).toBeLessThan(
      RIG.headY - RIG.headRadius,
    );
  });

  it('keeps all three bench sitters clear across the unchanged bench mesh', () => {
    // Unchanged Scenery.drawBench mesh: cushion y=0.48±0.02, z=0.02±0.28, w=2.38.
    const benchCushionTop = 0.48 + 0.04 / 2;
    const benchCushionFrontZ = 0.02 + 0.56 / 2;
    const benchCushionHalfWidth = 2.38 / 2;
    const benchSlatFrontZ = 0.29 + 0.16 / 2;
    const benchLegFrontZ = 0.3;
    const benchBackrestFrontZ = -0.35 + 0.11 / 2;

    // The soft 4cm seat cushion compresses slightly (6mm) under the thigh capsule.
    expect(benchCushionTop - thighUndersideY).toBeGreaterThanOrEqual(0);
    expect(benchCushionTop - thighUndersideY).toBeLessThan(0.01);
    expect(benchCushionFrontZ).toBeLessThan(shinBackZ);
    expect(benchSlatFrontZ).toBeLessThan(shinBackZ);
    expect(benchLegFrontZ).toBeLessThan(shoeBackZ);
    expect(benchBackrestFrontZ).toBeLessThan(torsoBackZ(RIG.leanRest));
    expect(benchBackrestFrontZ).toBeLessThan(torsoBackZ(RIG.leanRead));

    // All three seats sit on the cushion, clear each other's shoulders, and stay inside the bench frame.
    expect(BENCH_SEAT_OFFSETS).toEqual({ left: -0.78, middle: 0, right: 0.78 });
    const maxLateral = BENCH_SEAT_OFFSETS.right + shoulderHalfWidth;
    expect(maxLateral).toBeLessThan(benchCushionHalfWidth);
    expect(BENCH_SEAT_OFFSETS.middle - BENCH_SEAT_OFFSETS.left).toBeGreaterThan(2 * shoulderHalfWidth);
    expect(BENCH_SEAT_OFFSETS.right - BENCH_SEAT_OFFSETS.middle).toBeGreaterThan(2 * shoulderHalfWidth);
  });
});
