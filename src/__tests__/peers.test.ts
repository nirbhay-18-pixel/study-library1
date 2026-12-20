import { describe, expect, it } from 'vitest';
import {
  PEER_DESKTOP_BUDGET,
  PEER_DESKTOP_FULL_BUDGET,
  PEER_FULL_DETAIL_DISTANCE,
  PEER_MOBILE_BUDGET,
  PEER_MOBILE_FULL_BUDGET,
  PEER_STALE_MS,
  selectVisiblePeers,
} from '../campus/Peers';
import type { Peer } from '../campus/useNetwork';

const NOW = 1_000_000;

function makePeer(id: string, x: number, z: number, overrides: Partial<Peer> = {}): Peer {
  return {
    room: 'room-a',
    id,
    x,
    z,
    yaw: 0,
    moving: false,
    seq: 1,
    name: id,
    color: '#10b981',
    seen: NOW - 500,
    ...overrides,
  };
}

describe('selectVisiblePeers', () => {
  it('keeps distant peers beyond old 28m indoor and 60m plaza cutoffs', () => {
    const peers = [
      makePeer('far-indoor', 45, 0),
      makePeer('far-plaza', 120, 0),
      makePeer('very-far', 0, 250),
    ];
    const selected = selectVisiblePeers(peers, { x: 0, z: 0 }, {
      isMobile: false,
      roomId: 'room-a',
      rosterIds: new Set(['far-indoor', 'far-plaza', 'very-far']),
      now: NOW,
    });
    expect(selected.map((s) => s.peer.id)).toEqual(['far-indoor', 'far-plaza', 'very-far']);
    expect(selected.every((s) => s.full === false)).toBe(true);
  });

  it('enforces nearest-peer budgets of 16 mobile and 32 desktop and full-detail limits', () => {
    const peers = Array.from({ length: 40 }, (_, i) =>
      makePeer(`p-${i}`, (i + 1) * 2, 0),
    );
    const mobile = selectVisiblePeers(peers, { x: 0, z: 0 }, { isMobile: true, now: NOW });
    expect(mobile).toHaveLength(PEER_MOBILE_BUDGET);
    expect(mobile[0].peer.id).toBe('p-0');
    expect(mobile[PEER_MOBILE_BUDGET - 1].peer.id).toBe(`p-${PEER_MOBILE_BUDGET - 1}`);
    expect(mobile.filter((s) => s.full)).toHaveLength(PEER_MOBILE_FULL_BUDGET);
    expect(mobile.every((s) => !s.full || s.distance < PEER_FULL_DETAIL_DISTANCE)).toBe(true);

    const desktop = selectVisiblePeers(peers, { x: 0, z: 0 }, { isMobile: false, now: NOW });
    expect(desktop).toHaveLength(PEER_DESKTOP_BUDGET);
    expect(desktop[0].peer.id).toBe('p-0');
    expect(desktop[PEER_DESKTOP_BUDGET - 1].peer.id).toBe(`p-${PEER_DESKTOP_BUDGET - 1}`);
    // Distances are 2, 4, 6, 8, 10 (5 strictly < 12m); p-5 is exactly 12m so excluded from full.
    expect(desktop.filter((s) => s.full)).toHaveLength(5);

    const closePeers = Array.from({ length: 10 }, (_, i) =>
      makePeer(`c-${i}`, 1 + i * 0.5, 0),
    );
    const closeDesktop = selectVisiblePeers(closePeers, { x: 0, z: 0 }, {
      isMobile: false,
      now: NOW,
    });
    expect(closeDesktop.filter((s) => s.full)).toHaveLength(PEER_DESKTOP_FULL_BUDGET);
  });

  it('filters stale, expired, invalid, disconnected, and different-space peers', () => {
    const peers = [
      makePeer('valid', 3, 4),
      makePeer('stale', 1, 0, { seen: NOW - PEER_STALE_MS }),
      makePeer('very-stale', 1, 0, { seen: NOW - PEER_STALE_MS - 10_000 }),
      makePeer('bad-seen', 1, 0, { seen: Number.NaN }),
      makePeer('bad-pos', Number.POSITIVE_INFINITY, 0),
      makePeer('other-room', 1, 0, { room: 'room-b' }),
      makePeer('disconnected', 1, 0),
    ];
    const selected = selectVisiblePeers(peers, { x: 0, z: 0 }, {
      isMobile: false,
      roomId: 'room-a',
      rosterIds: new Set(['valid', 'stale', 'very-stale', 'bad-seen', 'bad-pos', 'other-room']),
      now: NOW,
    });
    expect(selected.map((s) => s.peer.id)).toEqual(['valid']);
    expect(selected[0].distance).toBeCloseTo(5, 10);
  });
});
