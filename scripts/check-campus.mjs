import assert from 'node:assert/strict';
import { db, id } from './campus-fixture.mjs';
const lease = id(500);
const run = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.v;
const as = (n) => run("select set_config('test.uid',$1,false)", [id(n)]);
const join = (rid, code = null, renew = false) =>
  run("select public.campus_join($1,$2,$3,repeat('x',87)||'=',$4) v", [rid, code, lease, renew]);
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

  console.log(
    'Campus SQL checks passed, including 100 sequential admissions, rejection of 101, stale slot recovery, invite expiry/rotation, privacy roster, kick, leave_all, and delete',
  );
} catch (e) {
  console.error(e.message, e.where, e.position);
  process.exitCode = 1;
} finally {
  await db.close();
}
