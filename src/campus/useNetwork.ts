import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { createBackgroundInterval } from '../services/libraryPresence';
import { useAuthStore } from '../stores/useAuthStore';
import {
  admit,
  plazaId,
  registerActiveCampusTicket,
  release,
  renew,
  rpc,
  type Visit,
  type Room,
} from './rooms';
import { packet, verifier, verify, type Frame } from './protocol';
import type { Pose } from './activities';
import { frameSeatMatchesRoster } from './seating';

const PEER_STALE_MS = 65_000;

export type Peer = Frame & { seen: number };
type Player = { x: number; z: number; moving: boolean; yaw: number };
type Args = {
  visit: Visit | null;
  outdoor: boolean;
  p: Player;
  pose: Pose | null;
  food?: string;
  foodAt?: number;
  doorOpen?: number;
  changed: (room: Room) => void;
  expired: () => void;
};
export function useNetwork(args: Args) {
  const { visit, outdoor } = args;
  const user = useAuthStore((s) => s.user?.id);
  const visible = useAuthStore((s) => s.profile?.leaderboardOptIn !== false);
  const [outside, setOutside] = useState<Visit | null>(null);
  const [status, report] = useState('');
  const current = visit || (outdoor ? outside : null);
  const ticket = current?.ticket;
  const live = useRef({ ...args, current });
  live.current = { ...args, current };
  const dirty = useRef(false);
  const flushRef = useRef<(() => void) | null>(null);
  const refreshRef = useRef<(() => Promise<Room | null>) | null>(null);
  const acceptRef = useRef<((room: Room) => void) | null>(null);
  const peers = useRef(new Map<string, Peer>());

  useEffect(() => {
    if (!outdoor || !user || !visible) return;
    let active = true;
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
    report('Connecting');
    async function connect() {
      try {
        const v = await admit(plazaId);
        if (active) setOutside(v);
        else release(v.ticket);
      } catch {
        if (active) {
          report('Solo');
          timer = globalThis.setTimeout(connect, 60000);
        }
      }
    }
    const defer = globalThis.setTimeout(connect, 150);
    return () => {
      active = false;
      globalThis.clearTimeout(defer);
      if (timer !== undefined) globalThis.clearTimeout(timer);
      setOutside(null);
    };
  }, [user, outdoor, visible]);

  useEffect(() => {
    if (!ticket || !user || !supabase) {
      peers.current.clear();
      return;
    }
    const client = supabase,
      t = ticket,
      uid = user;
    const unregisterTicket = registerActiveCampusTicket(t);
    let active = true,
      connected = false,
      lastRead = 0,
      refreshing = false,
      again = false,
      heartbeat = false;
    let readTimer: ReturnType<typeof globalThis.setTimeout> | null = null,
      reconnectTimer: ReturnType<typeof globalThis.setTimeout> | null = null,
      lastSent = 0,
      lastTickAt = Date.now(),
      lastResumeAt = 0,
      reconnectAttempt = 0,
      channelGen = 0,
      seq = 0,
      prev = '',
      sending = false;
    // Keep channel identity stable across layout refreshes. Each join gets a fresh signing key.
    const keys = new Map<string, Promise<CryptoKey>>();
    const latest = new Map<string, number>();
    const pendingFrames = new Map<string, Peer>();
    const destinations = peers.current;
    let currentChannel: RealtimeChannel | null = null;

    async function ensureFreshAuth(force = false) {
      try {
        const auth = (
          client as unknown as {
            auth?: {
              getSession?: () => Promise<{
                data?: { session?: { access_token?: string; expires_at?: number } | null };
              }>;
              refreshSession?: () => Promise<{
                data?: { session?: { access_token?: string } | null };
              }>;
            };
          }
        ).auth;
        const realtime = (
          client as unknown as {
            realtime?: { setAuth?: (token?: string | null) => Promise<void> | void };
          }
        ).realtime;
        let token: string | undefined;
        if (auth?.getSession) {
          const res = await auth.getSession();
          let session = res?.data?.session ?? null;
          const expiresAtMs =
            typeof session?.expires_at === 'number' ? session.expires_at * 1000 : null;
          const nearExpiry = expiresAtMs !== null && expiresAtMs - Date.now() < 90_000;
          if (auth.refreshSession && (force || nearExpiry)) {
            const refreshed = await auth.refreshSession();
            if (refreshed?.data?.session) session = refreshed.data.session;
          }
          token = session?.access_token;
        } else if (force && auth?.refreshSession) {
          const refreshed = await auth.refreshSession();
          token = refreshed?.data?.session?.access_token;
        }
        if (token !== undefined && realtime?.setAuth) {
          await realtime.setAuth(token);
        }
      } catch {
        // Ignore transient auth check errors while keeping room state
      }
    }

    function teardownChannel(ch: RealtimeChannel | null) {
      if (!ch) return;
      try {
        void client.removeChannel(ch);
      } catch {
        // Fallback for mocked or closed channels
      }
      const maybeTeardown = (ch as unknown as { teardown?: () => void }).teardown;
      try {
        maybeTeardown?.call(ch);
      } catch {
        // Ignore teardown errors
      }
    }

    function read(extend = false) {
      heartbeat ||= extend;
      if (refreshing) {
        again = true;
        return;
      }
      if (readTimer !== null || !active) return;
      readTimer = globalThis.setTimeout(
        async () => {
          readTimer = null;
          refreshing = true;
          lastRead = Date.now();
          const pulse = heartbeat;
          heartbeat = false;
          try {
            const room = pulse
              ? await renew(t)
              : await rpc<Room>('read', { p_room: t.id, p_lease: t.lease });
            const state = live.current;
            if (
              !active ||
              state.current?.ticket !== t ||
              room.server_time < state.current.room.server_time
            )
              return;
            if (room.kind === 'plaza') setOutside({ room, ticket: t });
            else state.changed(room);
            report(connected ? 'Live' : 'Reconnecting');
            for (const key of keys.keys())
              if (!room.roster.some((m) => m.key === key)) {
                keys.delete(key);
                latest.delete(key);
              }
            const rosterById = new Map(room.roster.map((m) => [m.id, m]));
            for (const [id, pf] of pendingFrames) {
              const member = rosterById.get(id);
              if (!member || Date.now() - pf.seen > PEER_STALE_MS) {
                pendingFrames.delete(id);
              } else if (
                frameSeatMatchesRoster(pf.item, pf.seat, pf.activity, room.items, member.seat)
              ) {
                pendingFrames.delete(id);
                destinations.set(id, { ...pf, seen: Date.now() });
              }
            }
            for (const [id, peer] of destinations)
              if (!rosterById.has(id) || Date.now() - peer.seen > PEER_STALE_MS)
                destinations.delete(id);
          } catch (e) {
            if (!active) return;
            if (pulse) heartbeat = true;
            report('Reconnecting');
            if ((e as { code?: string }).code === '42501') {
              if (t.id === plazaId) {
                setOutside(null);
                report('Solo');
              } else live.current.expired();
            }
          } finally {
            refreshing = false;
            if (again && active) {
              again = false;
              read();
            }
          }
        },
        Math.max(100, lastRead + 1000 - Date.now()),
      );
    }

    function applySnapshot(room: Room) {
      if (!active) return;
      const cur = live.current.current;
      if (cur && room.server_time < cur.room.server_time) return;
      if (room.kind === 'plaza') {
        setOutside((prev) =>
          prev && prev.ticket === t && room.server_time >= prev.room.server_time
            ? { ...prev, room }
            : prev,
        );
      } else {
        live.current.changed(room);
      }
    }

    acceptRef.current = applySnapshot;
    refreshRef.current = async () => {
      if (!active) return null;
      try {
        const room = await rpc<Room>('read', { p_room: t.id, p_lease: t.lease });
        if (!active) return null;
        applySnapshot(room);
        return room;
      } catch (e) {
        if (!active) return null;
        if ((e as { code?: string }).code === '42501') {
          if (t.id === plazaId) {
            setOutside(null);
            report('Solo');
          } else live.current.expired();
        }
        return null;
      }
    };

    function scheduleReconnect(delayMs?: number) {
      if (!active || reconnectTimer !== null) return;
      const backoff = delayMs ?? Math.min(10_000, 1_500 * Math.pow(2, reconnectAttempt));
      reconnectTimer = globalThis.setTimeout(() => {
        reconnectTimer = null;
        if (!active) return;
        reconnectAttempt = Math.min(4, reconnectAttempt + 1);
        void recoverChannel(true);
      }, backoff);
    }

    async function recoverChannel(forceAuth = false) {
      if (!active) return;
      if (reconnectTimer !== null) {
        globalThis.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (forceAuth) await ensureFreshAuth(true);
      if (!active) return;
      const realtime = (
        client as unknown as {
          realtime?: { isConnected?: () => boolean; connect?: () => void };
        }
      ).realtime;
      if (realtime?.isConnected?.() === false) {
        try {
          realtime.connect?.();
        } catch {
          // Channel subscribe retry handles failed connect
        }
      }
      bindChannel();
    }

    function bindChannel() {
      if (!active) return;
      teardownChannel(currentChannel);
      const gen = ++channelGen;
      const channel = client.channel('studyhub-campus:' + t.id, {
        config: { private: true, presence: { key: uid }, broadcast: { self: false } },
      });
      currentChannel = channel;

      channel
        .on('presence', { event: 'sync' }, () => {
          if (active && gen === channelGen) {
            lastSent = 0;
            read();
          }
        })
        .on('presence', { event: 'leave' }, (payload: unknown) => {
          if (!active || gen !== channelGen) return;
          const record = (payload ?? {}) as { key?: string; currentPresences?: unknown[] };
          if (record.key && (!record.currentPresences || record.currentPresences.length === 0)) {
            destinations.delete(record.key);
            pendingFrames.delete(record.key);
          }
          read();
        })
        .on('broadcast', { event: 'step' }, async ({ payload }) => {
          if (!active || gen !== channelGen) return;
          const roster = live.current.current?.room.roster;
          const f = await verify(payload, t.id, (id) => {
            if (id === uid) return;
            const member = roster?.find((m) => m.id === id);
            if (!member) return;
            if (!keys.has(member.key)) keys.set(member.key, verifier(member.key));
            return keys.get(member.key);
          });
          if (!active || gen !== channelGen || !f) return;
          const latestRoom = live.current.current?.room;
          const member = latestRoom?.roster.find((m) => m.id === f.id);
          if (!member || f.seq <= (latest.get(member.key) ?? 0)) return;
          latest.set(member.key, f.seq);
          if (f.dirty) read();
          if (
            !frameSeatMatchesRoster(
              f.item,
              f.seat,
              f.activity,
              latestRoom?.items ?? [],
              member.seat,
            )
          ) {
            pendingFrames.set(f.id, { ...f, seen: Date.now() });
            read();
            return;
          }
          pendingFrames.delete(f.id);
          destinations.set(f.id, { ...f, seen: Date.now() });
        })
        .subscribe((nextStatus) => {
          if (!active || gen !== channelGen) return;
          connected = nextStatus === 'SUBSCRIBED';
          report(connected ? 'Live' : 'Reconnecting');
          if (connected) {
            reconnectAttempt = 0;
            if (reconnectTimer !== null) {
              globalThis.clearTimeout(reconnectTimer);
              reconnectTimer = null;
            }
            lastSent = 0;
            void channel.track({ online: true });
            read(true);
          } else if (
            nextStatus === 'CHANNEL_ERROR' ||
            nextStatus === 'TIMED_OUT' ||
            nextStatus === 'CLOSED'
          ) {
            scheduleReconnect();
          }
        });
    }

    bindChannel();

    async function send() {
      const ch = currentChannel;
      if (!active || !connected || !ch || sending) return;
      const profile = useAuthStore.getState().profile;
      const { pose, p, food, foodAt, doorOpen } = live.current;
      if (profile?.leaderboardOptIn === false) return;
      const name =
        profile?.shareDisplayName === false
          ? 'Student'
          : (profile?.displayName || 'Student').slice(0, 24);
      const color = profile?.shareDisplayName === false ? '#10b981' : profile?.avatarColor || '#10b981';
      const doorBits = doorOpen ? doorOpen & 3 : 0;
      const frame: Frame = {
        room: t.id,
        id: uid,
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        moving: p.moving,
        seq: 0,
        name,
        color,
        activity: pose?.action,
        item: pose?.item?.id,
        seat: pose?.seat,
        food: pose?.action === 'eat' && food ? food.slice(0, 24) : undefined,
        foodAt: pose?.action === 'eat' && foodAt ? Math.trunc(foodAt) : undefined,
        doorOpen: doorBits > 0 ? doorBits : undefined,
      };
      const label = JSON.stringify(frame);
      if (prev === label && !dirty.current && Date.now() - lastSent < 6000) return;
      frame.seq = ++seq;
      frame.dirty = dirty.current;
      dirty.current = false;
      prev = label;
      lastSent = Date.now();
      sending = true;
      try {
        const payload = await packet(frame, t.secret);
        if (active && connected && currentChannel === ch) {
          await ch.send({ type: 'broadcast', event: 'step', payload });
        }
      } catch {
        lastSent = 0;
      } finally {
        sending = false;
      }
    }

    flushRef.current = () => {
      void send();
    };

    const transmit = globalThis.setInterval(() => {
      void send();
    }, 175);

    const stopPulse = createBackgroundInterval(() => {
      const now = Date.now();
      const elapsed = now - lastTickAt;
      lastTickAt = now;
      if (elapsed > 25_000) {
        resume();
        return;
      }
      read(true);
    }, 40_000);

    const stopReconcile = createBackgroundInterval(() => {
      const { current: cur, pose } = live.current;
      if (
        cur &&
        cur.room.kind !== 'plaza' &&
        (!connected || pose?.action === 'watch' || pose?.action === 'play')
      )
        read();
    }, 4_500);

    function resume() {
      if (typeof document !== 'undefined' && document.hidden) return;
      const now = Date.now();
      const sleptMs = now - lastTickAt;
      lastTickAt = now;
      if (now - lastResumeAt < 350 && connected) return;
      lastResumeAt = now;
      lastSent = 0;
      const realtime = (
        client as unknown as {
          realtime?: { isConnected?: () => boolean };
        }
      ).realtime;
      const dropped = !connected || realtime?.isConnected?.() === false || sleptMs > 60_000;
      if (dropped) {
        void recoverChannel(sleptMs > 30_000);
      } else {
        read(true);
      }
    }

    document.addEventListener('visibilitychange', resume);
    document.addEventListener('resume', resume);
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', resume);
    window.addEventListener('online', resume);
    return () => {
      active = false;
      channelGen += 1;
      flushRef.current = null;
      unregisterTicket();
      if (readTimer !== null) globalThis.clearTimeout(readTimer);
      if (reconnectTimer !== null) globalThis.clearTimeout(reconnectTimer);
      stopPulse();
      stopReconcile();
      globalThis.clearInterval(transmit);
      document.removeEventListener('visibilitychange', resume);
      document.removeEventListener('resume', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('pageshow', resume);
      window.removeEventListener('online', resume);
      destinations.clear();
      pendingFrames.clear();
      refreshRef.current = null;
      acceptRef.current = null;
      teardownChannel(currentChannel);
      currentChannel = null;
      release(t);
    };
  }, [ticket, user]);
  return {
    peers,
    status: ticket ? status : outdoor && user && visible ? status : '',
    active: current,
    signal: () => {
      dirty.current = true;
      flushRef.current?.();
    },
    refresh: () => refreshRef.current?.() ?? Promise.resolve(null),
    accept: (room: Room) => acceptRef.current?.(room),
  };
}
