import { encode } from './rooms';
import type { Activity } from './activities';
import type { SeatSlot } from './seating';
export type Frame = {
  room: string;
  id: string;
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  seq: number;
  name: string;
  color: string;
  activity?: Activity;
  item?: string;
  seat?: SeatSlot;
  food?: string;
  foodAt?: number;
  doorOpen?: number;
  dirty?: boolean;
};
const algo = { name: 'ECDSA', hash: 'SHA-256' };
const data = (s: string) => new TextEncoder().encode(s);
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export function verifier(raw: string) {
  return crypto.subtle.importKey('raw', bytes(raw), { name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'verify',
  ]);
}
export async function packet(frame: Frame, key: CryptoKey) {
  const body = JSON.stringify(frame);
  return { body, signature: encode(await crypto.subtle.sign(algo, key, data(body))) };
}
export async function verify(
  input: unknown,
  room: string,
  lookup: (id: string) => Promise<CryptoKey> | undefined,
) {
  try {
    const { body, signature } = input as { body: string; signature: string };
    if (
      typeof body !== 'string' ||
      body.length > 1024 ||
      typeof signature !== 'string' ||
      signature.length !== 88
    )
      return;
    const f: Frame = JSON.parse(body);
    if (
      f.room !== room ||
      typeof f.id !== 'string' ||
      !Number.isSafeInteger(f.seq) ||
      typeof f.moving !== 'boolean' ||
      typeof f.name !== 'string' ||
      f.name.length > 24 ||
      !/^#[a-f0-9]{6}$/i.test(f.color) ||
      ![f.x, f.z, f.yaw].every((i) => Number.isFinite(i) && Math.abs(i) <= 96) ||
      (f.food !== undefined && (typeof f.food !== 'string' || f.food.length > 24)) ||
      (f.foodAt !== undefined && (!Number.isSafeInteger(f.foodAt) || f.foodAt < 0)) ||
      (f.seat !== undefined && !['left', 'middle', 'right'].includes(f.seat)) ||
      (f.doorOpen !== undefined && (!Number.isSafeInteger(f.doorOpen) || f.doorOpen < 0 || f.doorOpen > 3)) ||
      (f.activity &&
        !['sleep', 'sit', 'eat', 'phone', 'watch', 'play', 'rest', 'study', 'read'].includes(f.activity))
    )
      return;
    const key = lookup(f.id);
    if (key && (await crypto.subtle.verify(algo, await key, bytes(signature), data(body)))) return f;
  } catch {
    /* malformed or unsigned input is ignored */
  }
}
