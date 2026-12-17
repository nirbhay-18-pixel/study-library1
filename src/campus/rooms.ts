import { supabase } from '../lib/supabase';
import type { Layout } from './catalog';
export const plazaId = 'a0000000-0000-4000-8000-000000000001';
export const loungeId = 'a0000000-0000-4000-8000-000000000003';
export type Info = {
  id: string;
  name: string;
  kind: 'study' | 'relax' | 'plaza';
  visibility: 'private' | 'public';
  owner_id: string | null;
  owner: string;
  occupancy: number;
  capacity: number;
  code: string | null;
  code_expires_at?: string | null;
  version: number;
};
export type TV = { at: number; playing: boolean; time: number };
export type Game = { one?: string; two?: string; turn?: string; remaining?: number; winner?: string };
export type Room = Info &
  Layout & {
    tv: TV;
    game: Game;
    roster: { id: string; key: string; seat: string | null; name?: string; is_owner?: boolean }[];
    server_time: number;
  };
export type Ticket = { id: string; lease: string; key: string; secret: CryptoKey };
export type Visit = { room: Room; ticket: Ticket };
const activeCampusTickets = new Set<Ticket>();
export function registerActiveCampusTicket(t: Ticket): () => void {
  activeCampusTickets.add(t);
  return () => {
    activeCampusTickets.delete(t);
  };
}
export async function releaseAllActiveCampusTickets(): Promise<void> {
  if (!supabase) {
    activeCampusTickets.clear();
    return;
  }
  const tickets = [...activeCampusTickets];
  activeCampusTickets.clear();
  await Promise.allSettled([
    ...tickets.map((t) => rpc('leave', { p_room: t.id, p_lease: t.lease })),
    Promise.resolve(supabase.rpc('campus_leave_all')).catch(() => undefined),
  ]);
}
export function encode(raw: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(raw)));
}
export async function rpc<T>(name: string, args = {}): Promise<T> {
  if (!supabase) throw Error('Sign in to use shared rooms.');
  const { error, data } = await supabase.rpc('campus_' + name, args);
  if (error)
    throw Object.assign(
      new Error(error.code === 'PGRST202' ? 'Shared rooms need the campus SQL update.' : error.message),
      { code: error.code },
    );
  return data as T;
}
export async function admit(id: string | null, code = ''): Promise<Visit> {
  if (!crypto.subtle) throw Error('Use HTTPS or localhost to join securely.');
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  const key = encode(await crypto.subtle.exportKey('raw', pair.publicKey));
  const lease = crypto.randomUUID();
  const room = await rpc<Room>('join', {
    p_room: id,
    p_code: code.trim().toLowerCase(),
    p_lease: lease,
    p_key: key,
    p_renew: false,
  });
  return { room, ticket: { id: room.id, lease, key, secret: pair.privateKey } };
}
export function release(t: Ticket) {
  void rpc('leave', { p_room: t.id, p_lease: t.lease }).catch(() => {}); // expiry handles interrupted exits
}
export function renew(t: Ticket) {
  return rpc<Room>('join', {
    p_room: t.id,
    p_code: null,
    p_lease: t.lease,
    p_key: t.key,
    p_renew: true,
  });
}
export function invite(code: string) {
  return location.origin + location.pathname + '#room=' + code;
}
