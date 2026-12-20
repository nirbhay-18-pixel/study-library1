import { expect, it } from 'vitest';
import { packet, verify, verifier, type Frame } from '../campus/protocol';
import { encode } from '../campus/rooms';
it('binds movement to the room, signer, account and payload', async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  const raw = encode(await crypto.subtle.exportKey('raw', pair.publicKey));
  expect(raw).toHaveLength(88);
  const lookup = (id: string) => (id === 'alice' ? verifier(raw) : undefined);
  const frame = {
    id: 'alice',
    room: 'plaza',
    x: 0,
    z: 1,
    yaw: 0,
    color: '#ff0000',
    name: 'A',
    moving: true,
    seq: 1,
  };
  const signed = await packet(frame, pair.privateKey);
  expect(await verify(signed, 'plaza', lookup)).toEqual(frame);
  expect(await verify(signed, 'other', lookup)).toBeUndefined();
  expect(
    await verify({ ...signed, body: signed.body.replace('alice', 'bob') }, 'plaza', lookup),
  ).toBeUndefined();
  expect(
    await verify({ ...signed, body: signed.body.replace('ff0000', 'ffffff') }, 'plaza', lookup),
  ).toBeUndefined();
  expect(
    await verify(await packet({ ...frame, x: 999 }, pair.privateKey), 'plaza', lookup),
  ).toBeUndefined();
  const eatFrame = { ...frame, activity: 'eat' as const, food: 'Guava', foodAt: 1770000000000 };
  expect(await verify(await packet(eatFrame, pair.privateKey), 'plaza', lookup)).toEqual(eatFrame);
  const outdoorDoorAndExtendedFrame = {
    ...frame,
    x: -48,
    z: -42,
    doorOpen: 2,
    activity: 'rest' as const,
    item: 'bench-0',
  };
  expect(
    await verify(await packet(outdoorDoorAndExtendedFrame, pair.privateKey), 'plaza', lookup),
  ).toEqual(outdoorDoorAndExtendedFrame);
  expect(
    await verify(await packet({ ...frame, doorOpen: 5 }, pair.privateKey), 'plaza', lookup),
  ).toBeUndefined();
  expect(
    await verify(await packet({ ...frame, doorOpen: -1 }, pair.privateKey), 'plaza', lookup),
  ).toBeUndefined();
  expect(
    await verify(
      await packet({ ...frame, seat: 'top' as unknown as Frame['seat'] }, pair.privateKey),
      'plaza',
      lookup,
    ),
  ).toBeUndefined();
  const benchFrame = {
    ...frame,
    x: -5.5,
    z: -3.1,
    activity: 'read' as const,
    item: 'bench-0',
    seat: 'left' as const,
  };
  expect(await verify(await packet(benchFrame, pair.privateKey), 'plaza', lookup)).toEqual(benchFrame);
  const sofaFrame = { ...frame, activity: 'rest' as const, item: 'base6', seat: 'right' as const };
  expect(await verify(await packet(sofaFrame, pair.privateKey), 'plaza', lookup)).toEqual(sofaFrame);
  expect(
    await verify(
      await packet({ ...benchFrame, seat: 'middle' as const }, pair.privateKey),
      'plaza',
      lookup,
    ),
  ).toEqual({ ...benchFrame, seat: 'middle' });
  expect(
    await verify(await packet({ ...frame, activity: 'eat', foodAt: -5 }, pair.privateKey), 'plaza', lookup),
  ).toBeUndefined();
  expect(
    await verify(
      await packet({ ...frame, activity: 'eat', food: 'x'.repeat(30) }, pair.privateKey),
      'plaza',
      lookup,
    ),
  ).toBeUndefined();
});
