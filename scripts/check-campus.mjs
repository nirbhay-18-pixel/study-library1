import assert from 'node:assert/strict';
import fs from 'node:fs';
import { db, id } from './campus-fixture.mjs';
await db.exec(fs.readFileSync('supabase/migrations/202612180001_campus_bench_sofa_seats.sql', 'utf8'));
const lease = id(500);
const run = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.v;
const as = (n) => run("select set_config('test.uid',$1,false)", [id(n)]);
const join = (rid, code = null, renew = false) =>
  run("select public.campus_join($1,$2,$3,repeat('x',87)||'=',$4) v", [rid, code, lease, renew]);
const memberSeat = (state, n) => state.roster.find((m) => m.id === id(n))?.seat;
try {
  await db.exec('set role anon');
  await assert.rejects(run('select public.campus_directory() v'), /permission denied/);
  await db.exec('set role authenticated');
  await as(1);
  await assert.rejects(run('select * from studyhub_campus.members'), /permission denied/);
  const room = await run("select public.campus_create('Space','relax') v");
  const owner = await join(room);
  assert.equal(owner.owner, 'You');
  assert.equal(owner.items.length, 15);
  assert.equal((await join(room, null, true)).occupancy, 1);
  const study = await run("select public.campus_create('Focus','study') v");
  const desk = await join(study);
  assert.equal(desk.items.filter((i) => i.kind === 'chair').length, 6);
  const oldLease = id(701);
  const chair = desk.items.find((item) => item.kind === 'chair');
  const chairState = await run("select public.campus_act($1,$2,$3,$4,'sit',0,$5,$6) v", [
    study, lease, desk.version, chair.id, chair.x, chair.z,
  ]);
  assert.equal(memberSeat(chairState, 1), chair.id);
  await run("select public.campus_join($1,null,$2,repeat('y',87)||'=',false)", [study, oldLease]);
  await run('select public.campus_leave($1,$2)', [study, lease]);
  assert.equal((await run('select public.campus_read($1,$2) v', [study, oldLease])).occupancy, 1);
  await assert.rejects(join(study, null, true), /expired/);
  await as(2);
  assert.equal((await run('select public.campus_directory() v')).length, 2);
  await assert.rejects(join(room), /expired/);
  await run("select set_config('test.topic',$1,false)", ['studyhub-campus:' + room]);
  await assert.rejects(run("insert into realtime.messages values('broadcast')"), /row-level security/);
  await assert.rejects(run('select public.campus_read($1,$2)', [room, lease]), /expired/);
  await assert.rejects(join(null, 'bad'), /expired/);
  const member = await join(null, owner.code);
  assert.equal(member.code, null);
  await run("insert into realtime.messages values('broadcast')");
  assert.equal(await run('select count(*)::integer v from realtime.messages'), 1);
  assert.equal(member.occupancy, 2);
  const save = (items, version = 1, rid = room) =>
    run('select public.campus_save($1,$2,14,12,$3) v', [rid, version, JSON.stringify(items)]);
  await assert.rejects(save([]), /Owner only/);
  await as(1);
  await assert.rejects(save([], 1, 'a0000000-0000-4000-8000-000000000002'), /Owner only/);
  const obj = { id: 'a', kind: 'tv', x: 0, z: 0, turn: 0 };
  await assert.rejects(save([obj, { ...obj, id: 'b', z: 2 }]), /quantity/);
  await assert.rejects(save([obj, { ...obj, id: 'b', kind: 'bed' }]), /overlap/);
  await assert.rejects(save([{ ...obj, z: 5 }]), /entrance/);
  await assert.rejects(save([{ ...obj, x: 7 }]), /Outside/);
  await assert.rejects(save([{ ...obj, kind: 'other' }]), /Unknown/);
  assert.equal((await save(owner.items)).version, 2);
  await assert.rejects(save([]), /Layout changed/);
  const act = (kind, action, n = 0, far = false) => {
    const o = owner.items.find((i) => i.kind === kind);
    return run('select public.campus_act($1,$2,2,$3,$4,$5,$6,$7) v', [
      room,
      lease,
      o.id,
      action,
      n,
      far ? 6 : o.x,
      o.z,
    ]);
  };
  await assert.rejects(act('bed', 'sit', 0, true), /closer/);
  await act('bed', 'sit');
  await act('tv', 'play', 2500);
  await act('console', 'ready');
  await as(2);
  await assert.rejects(act('bed', 'sit'), /occupied/);
  assert.equal((await act('console', 'ready')).tv.at, 2500);
  await assert.rejects(act('console', 'take', 1), /Invalid turn/);
  for (let turn = 0; turn < 5; turn++) {
    await as(1 + (turn % 2));
    const state = await act('console', 'take', turn === 4 ? 1 : 3);
    if (turn === 4) assert.equal(state.game.winner, id(1));
  }
  await act('bed', 'stand');
  await as(2);
  await act('bed', 'sit');
  for (let n = 3; n <= 100; n++) {
    await as(n);
    assert.equal((await join(null, owner.code)).occupancy, n);
  }
  await as(101);
  await assert.rejects(join(null, owner.code), /full/);
  await db.exec(
    "reset role; update studyhub_campus.members set expires=now()-interval '1 minute' where user_id='" +
      id(7) +
      "'; set role authenticated",
  );
  assert.equal((await join(null, owner.code)).occupancy, 100);
  await run('select public.campus_leave($1,$2)', [room, lease]);
  await assert.rejects(join(room, null, true), /expired/);

  // Verify privacy-aware roster, invite rotation, invite expiry, owner kick, leave_all, and delete.
  await db.exec("reset role; insert into public.profiles values('" + id(1) + "','Alice Owner',true),('" + id(2) + "','Secret Bob',false); set role authenticated");
  await as(1);
  const rotatedRoom = await run("select public.campus_create('Managed','study') v");
  const ownedManaged = await join(rotatedRoom);
  assert.ok(ownedManaged.code_expires_at);
  await as(2);
  await assert.rejects(run('select public.campus_rotate_invite($1,24) v', [rotatedRoom]), /Owner only/);
  await as(1);
  const rotatedSummary = await run('select public.campus_rotate_invite($1,24) v', [rotatedRoom]);
  assert.notEqual(rotatedSummary.code, ownedManaged.code);
  await as(2);
  await assert.rejects(join(null, ownedManaged.code), /expired/);
  const joinedRotated = await join(null, rotatedSummary.code);
  assert.equal(joinedRotated.roster.find((m) => m.id === id(1)).name, 'Alice Owner');
  assert.equal(joinedRotated.roster.find((m) => m.id === id(2)).name, 'Secret Bob');
  await as(2);
  await assert.rejects(run('select public.campus_kick($1,$2)', [rotatedRoom, id(1)]), /Owner only/);
  await as(1);
  const ownerView = await run('select public.campus_read($1,$2) v', [rotatedRoom, lease]);
  assert.equal(ownerView.roster.find((m) => m.id === id(2)).name, 'Anonymous Student');
  const kicked = await run('select public.campus_kick($1,$2) v', [rotatedRoom, id(2)]);
  assert.equal(kicked.occupancy, 1);
  await run('select public.campus_rotate_invite($1,0)', [rotatedRoom]);
  await as(2);
  await assert.rejects(join(null, rotatedSummary.code), /expired/);
  await assert.rejects(run('select public.campus_delete($1)', [rotatedRoom]), /Owner only/);
  await as(1);
  await run('select public.campus_leave_all()');
  await assert.rejects(run('select public.campus_read($1,$2)', [rotatedRoom, lease]), /expired/);
  await run('select public.campus_delete($1)', [rotatedRoom]);

  // Multi-seat reservations for Relax Room sofas and Central Plaza benches.
  await as(1);
  const seatRoom = await run("select public.campus_create('Seat Lab','relax') v");
  const seatInit = await join(seatRoom);
  const seatItems = seatInit.items;
  const sofa = seatItems.find((i) => i.kind === 'sofa');
  const bed = seatItems.find((i) => i.kind === 'bed');
  assert.equal(sofa?.id, 'base6');
  assert.equal(bed?.id, 'base7');
  assert.equal(seatInit.version, 1);
  assert.ok(seatInit.code);
  const seatAct = (rid, item, action, x, z, value = 0, version = 1) =>
    run('select public.campus_act($1,$2,$3,$4,$5,$6,$7,$8) v', [
      rid,
      lease,
      version,
      item,
      action,
      value,
      x,
      z,
    ]);
  const sofaSeat = (slot) => sofa.id + ':' + slot;
  // Still within interaction distance of the bed, but outside the indoor west wall.
  await assert.rejects(seatAct(seatRoom, bed.id, 'sit', -7.1, bed.z), /closer/);

  await assert.rejects(
    seatAct(seatRoom, sofaSeat('middle'), 'sit', sofa.x, sofa.z),
    /Invalid seat/,
  );
  await assert.rejects(
    seatAct(seatRoom, sofaSeat('Left'), 'sit', sofa.x, sofa.z),
    /Invalid seat/,
  );
  await assert.rejects(
    seatAct(seatRoom, sofaSeat('left'), 'sit', sofa.x, sofa.z + 3),
    /closer/,
  );
  await assert.rejects(
    seatAct(seatRoom, sofaSeat('left'), 'play', sofa.x, sofa.z),
    /Invalid activity/,
  );
  await assert.rejects(
    seatAct(seatRoom, bed.id + ':left', 'sit', bed.x, bed.z),
    /Invalid seat/,
  );
  await assert.rejects(
    seatAct(seatRoom, 'bench-0', 'sit', sofa.x, sofa.z),
    /closer/,
  );

  // Plain sofa IDs remain a legacy alias for the LEFT seat.
  const plainSofa = await seatAct(seatRoom, sofa.id, 'sit', sofa.x, sofa.z);
  assert.equal(memberSeat(plainSofa, 1), sofaSeat('left'));
  // Direct sit switches seats atomically without standing first.
  const switchedSofa = await seatAct(seatRoom, sofaSeat('right'), 'sit', sofa.x, sofa.z);
  assert.equal(memberSeat(switchedSofa, 1), sofaSeat('right'));

  await as(2);
  const seatJoined = await join(null, seatInit.code);
  assert.equal(seatJoined.occupancy, 2);
  await assert.rejects(
    seatAct(seatRoom, sofaSeat('right'), 'sit', sofa.x, sofa.z),
    /Already occupied/,
  );
  const leftTaken = await seatAct(seatRoom, sofaSeat('left'), 'sit', sofa.x, sofa.z);
  assert.equal(memberSeat(leftTaken, 2), sofaSeat('left'));
  await as(1);
  await assert.rejects(
    seatAct(seatRoom, sofaSeat('left'), 'sit', sofa.x, sofa.z),
    /Already occupied/,
  );

  // Legacy plain sofa rows in members.seat still block LEFT and upgrade on claim.
  await db.exec(
    "reset role; update studyhub_campus.members set seat='" +
      sofa.id +
      "' where room_id='" +
      seatRoom +
      "' and user_id='" +
      id(2) +
      "'; set role authenticated",
  );
  await as(1);
  await assert.rejects(
    seatAct(seatRoom, sofaSeat('left'), 'sit', sofa.x, sofa.z),
    /Already occupied/,
  );
  await as(2);
  const upgradedSofa = await seatAct(seatRoom, sofa.id, 'sit', sofa.x, sofa.z);
  assert.equal(memberSeat(upgradedSofa, 2), sofaSeat('left'));
  await assert.rejects(
    seatAct(seatRoom, sofaSeat('right'), 'sit', sofa.x, sofa.z),
    /Already occupied/,
  );

  await as(1);
  const stood = await seatAct(seatRoom, null, 'stand', null, null);
  assert.equal(memberSeat(stood, 1), null);
  await as(2);
  const shifted = await seatAct(seatRoom, sofaSeat('right'), 'sit', sofa.x, sofa.z);
  assert.equal(memberSeat(shifted, 2), sofaSeat('right'));
  await as(1);
  const bothSeated = await seatAct(seatRoom, sofaSeat('left'), 'sit', sofa.x, sofa.z);
  assert.equal(memberSeat(bothSeated, 1), sofaSeat('left'));
  assert.equal(memberSeat(bothSeated, 2), sofaSeat('right'));

  // Saving the layout clears all active seats and bumps the version.
  const savedSeats = await save(seatItems, 1, seatRoom);
  assert.equal(savedSeats.version, 2);
  assert.ok(savedSeats.roster.every((m) => m.seat === null));
  await assert.rejects(
    seatAct(seatRoom, sofaSeat('left'), 'sit', sofa.x, sofa.z, 0, 1),
    /Membership or layout changed/,
  );
  const reseated = await seatAct(seatRoom, sofaSeat('left'), 'sit', sofa.x, sofa.z, 0, 2);
  assert.equal(memberSeat(reseated, 1), sofaSeat('left'));
  await as(2);
  const rightAgain = await seatAct(seatRoom, sofaSeat('right'), 'sit', sofa.x, sofa.z, 0, 2);
  assert.equal(memberSeat(rightAgain, 2), sofaSeat('right'));
  await run('select public.campus_leave($1,$2)', [seatRoom, lease]);
  await as(1);
  const tookRight = await seatAct(seatRoom, sofaSeat('right'), 'sit', sofa.x, sofa.z, 0, 2);
  assert.equal(memberSeat(tookRight, 1), sofaSeat('right'));
  assert.equal(memberSeat(tookRight, 2), undefined);

  // Logging out releases the seat, and an expired membership frees its seat too.
  await run('select public.campus_leave_all()');
  const afterLogout = await join(seatRoom);
  assert.equal(afterLogout.occupancy, 1);
  assert.equal(memberSeat(afterLogout, 1), null);
  const loggedOutSeat = await seatAct(seatRoom, sofaSeat('right'), 'sit', sofa.x, sofa.z, 0, 2);
  assert.equal(memberSeat(loggedOutSeat, 1), sofaSeat('right'));
  await db.exec(
    "reset role; update studyhub_campus.members set expires=now()-interval '1 minute' where room_id='" +
      seatRoom +
      "' and user_id='" +
      id(1) +
      "'; set role authenticated",
  );
  await as(2);
  const freshJoin = await join(null, seatInit.code);
  assert.equal(freshJoin.occupancy, 1);
  assert.equal(memberSeat(freshJoin, 1), undefined);
  const reclaimed = await seatAct(seatRoom, sofaSeat('right'), 'sit', sofa.x, sofa.z, 0, 2);
  assert.equal(memberSeat(reclaimed, 2), sofaSeat('right'));

  // Central Plaza benches live outside the 14x12 indoor room bounds and use fixed coordinates.
  const plazaRoom = 'a0000000-0000-4000-8000-000000000001';
  await as(1);
  const plazaInit = await join(plazaRoom);
  assert.equal(plazaInit.version, 1);
  assert.equal(plazaInit.items.length, 0);
  const plazaAct = (item, action, x, z, value = 0, version = 1) =>
    seatAct(plazaRoom, item, action, x, z, value, version);

  const gardenBenches = [
    [-5.5, -4], [-5.5, 8], [5.5, -4], [5.5, 8],
    [-6.2, -25.5], [6.2, -25.5], [24.5, 4], [25.5, 16],
    [-24.5, 4], [-25.5, 16], [-6.2, 26], [6.2, 26],
    [30.5, -4.85], [35.5, -4.85],
  ];
  for (const [index, [x, z]] of gardenBenches.entries()) {
    for (const slot of ['left', 'middle', 'right']) {
      const key = `bench-${index}:${slot}`;
      assert.equal(memberSeat(await plazaAct(key, 'sit', x, z), 1), key);
    }
  }

  await assert.rejects(plazaAct('bench-14', 'sit', -5.5, -4), /closer/);
  await assert.rejects(plazaAct('bench-0:top', 'sit', -5.5, -4), /Invalid seat/);
  await assert.rejects(plazaAct('bench-0:left', 'sit', -5.5, 0), /closer/);
  await assert.rejects(plazaAct('base6:left', 'sit', -5.5, -4), /closer/);
  const northBench = await plazaAct('bench-1:left', 'sit', -5.5, 8);
  assert.equal(memberSeat(northBench, 1), 'bench-1:left');
  const plazaStood = await plazaAct('bench-1', 'stand', null, null);
  assert.equal(memberSeat(plazaStood, 1), null);

  // Older clients send a plain recognized garden bench ID; it reserves MIDDLE.
  const legacyPlainBench = await plazaAct('bench-0', 'sit', -5.5, -4);
  assert.equal(memberSeat(legacyPlainBench, 1), 'bench-0:middle');
  // Stand must skip object/position validation entirely, as in the original RPC.
  const legacyPlainStood = await plazaAct('missing-item', 'stand', 999, 999);
  assert.equal(memberSeat(legacyPlainStood, 1), null);

  const middleBench = await plazaAct('bench-0:middle', 'sit', -5.5, -4);
  assert.equal(memberSeat(middleBench, 1), 'bench-0:middle');
  await as(2);
  const plazaJoined = await join(plazaRoom);
  assert.equal(plazaJoined.occupancy, 2);
  await assert.rejects(
    plazaAct('bench-0:middle', 'sit', -5.5, -4),
    /Already occupied/,
  );
  await assert.rejects(plazaAct('bench-0', 'sit', -5.5, -4), /Already occupied/);
  const leftBench = await plazaAct('bench-0:left', 'sit', -5.5, -4);
  assert.equal(memberSeat(leftBench, 2), 'bench-0:left');
  await as(1);
  const rightBench = await plazaAct('bench-0:right', 'sit', -5.5, -4);
  assert.equal(memberSeat(rightBench, 1), 'bench-0:right');
  assert.equal(memberSeat(rightBench, 2), 'bench-0:left');
  await as(2);
  const middleShift = await plazaAct('bench-0:middle', 'sit', -5.5, -4);
  assert.equal(memberSeat(middleShift, 2), 'bench-0:middle');
  assert.equal(memberSeat(middleShift, 1), 'bench-0:right');
  await as(1);
  await assert.rejects(
    plazaAct('bench-0:middle', 'sit', -5.5, -4),
    /Already occupied/,
  );
  await assert.rejects(plazaAct('bench-0', 'sit', -5.5, -4), /Already occupied/);

  // Legacy plain bench rows in members.seat are treated as MIDDLE and upgrade on claim.
  await db.exec(
    "reset role; update studyhub_campus.members set seat='bench-0' where room_id='" +
      plazaRoom +
      "' and user_id='" +
      id(2) +
      "'; set role authenticated",
  );
  await as(1);
  await assert.rejects(
    plazaAct('bench-0:middle', 'sit', -5.5, -4),
    /Already occupied/,
  );
  const leftSwitch = await plazaAct('bench-0:left', 'sit', -5.5, -4);
  assert.equal(memberSeat(leftSwitch, 1), 'bench-0:left');
  await as(2);
  const middleUpgrade = await plazaAct('bench-0:middle', 'sit', -5.5, -4);
  assert.equal(memberSeat(middleUpgrade, 2), 'bench-0:middle');

  await as(1);
  await plazaAct('bench-0:right', 'sit', -5.5, -4);
  await as(2);
  const plazaStand = await plazaAct('bench-0', 'stand', null, null);
  assert.equal(memberSeat(plazaStand, 2), null);
  const patioSeat = await plazaAct('bench-1:right', 'sit', -5.5, 8);
  assert.equal(memberSeat(patioSeat, 2), 'bench-1:right');
  await run('select public.campus_leave($1,$2)', [plazaRoom, lease]);
  await as(1);
  const plazaAfterLeave = await run('select public.campus_read($1,$2) v', [plazaRoom, lease]);
  assert.equal(plazaAfterLeave.occupancy, 1);
  assert.equal(plazaAfterLeave.roster.some((m) => m.id === id(2)), false);
  const freedPatioSeat = await plazaAct('bench-1:right', 'sit', -5.5, 8);
  assert.equal(memberSeat(freedPatioSeat, 1), 'bench-1:right');

  console.log(
    'Campus SQL checks passed, including 100 sequential admissions, rejection of 101, stale slot recovery, invite expiry/rotation, privacy roster, kick, leave_all, delete, and bench/sofa seat reservations, switches, legacy seats, expiry, and release',
  );
} catch (e) {
  console.error(e.message, e.where, e.position);
  process.exitCode = 1;
} finally {
  await db.close();
}
