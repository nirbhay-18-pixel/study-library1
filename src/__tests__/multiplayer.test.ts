import { describe, expect, it, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => {
  const desks = new Map<number, Record<string, unknown>>();
  let presenceStateObj: Record<string, Array<Record<string, unknown>>> = {};
  const handlers: Record<string, Array<(payload?: unknown) => void>> = {};
  const trackSpy = vi.fn(async () => 'ok');
  const untrackSpy = vi.fn(async () => 'ok');
  const sendSpy = vi.fn(async () => 'ok');
  const removeChannelSpy = vi.fn(async () => 'ok');
  const teardownSpy = vi.fn();
  const isConnectedSpy = vi.fn(() => true);
  const realtimeConnectSpy = vi.fn();
  const setAuthSpy = vi.fn(async () => undefined);
  const getSessionSpy = vi.fn(async () => ({
    data: { session: { access_token: 'token-initial', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
  }));
  const refreshSessionSpy = vi.fn(async () => ({
    data: { session: { access_token: 'token-refreshed', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
  }));
  let lastRoomSubscribeCb: ((status: string) => void) | null = null;

  const channelMock = {
    on: vi.fn((type: string, filter: { event?: string }, cb: (p?: unknown) => void) => {
      const key = `${type}:${filter?.event ?? '*'}`;
      handlers[key] = handlers[key] ?? [];
      handlers[key].push(cb);
      return channelMock;
    }),
    subscribe: vi.fn((cb?: (status: string) => void) => {
      if (cb) lastRoomSubscribeCb = cb;
      cb?.('SUBSCRIBED');
      return channelMock;
    }),
    teardown: teardownSpy,
    presenceState: vi.fn(() => presenceStateObj),
    track: trackSpy,
    untrack: untrackSpy,
    send: sendSpy,
  };

  return {
    desks,
    getPresenceState: () => presenceStateObj,
    setPresenceState: (next: Record<string, Array<Record<string, unknown>>>) => {
      presenceStateObj = next;
    },
    emit: (key: string, payload?: unknown) => {
      for (const fn of handlers[key] ?? []) fn(payload);
    },
    emitRoomStatus: (status: string) => {
      lastRoomSubscribeCb?.(status);
    },
    clearHandlers: () => {
      for (const k of Object.keys(handlers)) delete handlers[k];
    },
    channelMock,
    trackSpy,
    untrackSpy,
    sendSpy,
    removeChannelSpy,
    teardownSpy,
    isConnectedSpy,
    realtimeConnectSpy,
    setAuthSpy,
    getSessionSpy,
    refreshSessionSpy,
  };
});

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    channel: vi.fn(() => mocks.channelMock),
    removeChannel: mocks.removeChannelSpy,
    realtime: {
      isConnected: mocks.isConnectedSpy,
      connect: mocks.realtimeConnectSpy,
      setAuth: mocks.setAuthSpy,
    },
    auth: {
      getSession: mocks.getSessionSpy,
      refreshSession: mocks.refreshSessionSpy,
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        gt: vi.fn(async () => ({
          data: Array.from(mocks.desks.values()),
          error: null,
        })),
      })),
    })),
    rpc: vi.fn(async (name: string, params: Record<string, unknown>) => {
      if (name === 'reserve_library_desk') {
        const idx = Number(params.p_desk_index);
        const uid = String(params.p_expected_user_id);
        const existing = mocks.desks.get(idx);
        if (existing && existing.user_id !== uid) {
          return { data: [{ acquired: false, desk_index: idx }], error: null };
        }
        for (const [k, row] of mocks.desks.entries()) {
          if (row.user_id === uid) mocks.desks.delete(k);
        }
        mocks.desks.set(idx, {
          desk_index: idx,
          user_id: uid,
          display_name: 'Student',
          avatar_color: '#10b981',
          study_mode: params.p_study_mode ?? 'book',
          subject: params.p_subject ?? '',
          topic: params.p_topic ?? '',
          class_name: '',
          academic_year: '',
          institution_name: '',
          course_name: '',
          profile_bio: '',
          share_display_name: true,
          share_profile_details: false,
          share_live_status: false,
          share_study_timer: false,
          share_study_stats: false,
          share_weekly_stats: false,
          share_monthly_stats: false,
          share_subject_breakdown: false,
          share_topic_breakdown: false,
          is_studying: Boolean(params.p_is_studying),
          is_paused: Boolean(params.p_is_paused),
          accumulated_ms: Number(params.p_accumulated_ms ?? 0),
          last_resume_at: params.p_last_resume_at ?? null,
          joined_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 45_000).toISOString(),
          updated_at: new Date().toISOString(),
        });
        return { data: [{ acquired: true, desk_index: idx }], error: null };
      }
      if (name === 'renew_library_desk') {
        const idx = Number(params.p_desk_index);
        const uid = String(params.p_expected_user_id);
        const existing = mocks.desks.get(idx);
        if (!existing || existing.user_id !== uid) return { data: false, error: null };
        existing.study_mode = params.p_study_mode ?? existing.study_mode;
        existing.subject = params.p_subject ?? existing.subject;
        existing.topic = params.p_topic ?? existing.topic;
        existing.is_studying = params.p_is_studying ?? existing.is_studying;
        existing.is_paused = params.p_is_paused ?? existing.is_paused;
        existing.accumulated_ms = params.p_accumulated_ms ?? existing.accumulated_ms;
        existing.last_resume_at =
          params.p_last_resume_at !== undefined ? params.p_last_resume_at : existing.last_resume_at;
        existing.expires_at = new Date(Date.now() + 45_000).toISOString();
        existing.updated_at = new Date().toISOString();
        return { data: true, error: null };
      }
      if (name === 'release_library_desk') {
        const uid = String(params.p_expected_user_id);
        for (const [k, row] of mocks.desks.entries()) {
          if (row.user_id === uid) mocks.desks.delete(k);
        }
        return { data: null, error: null };
      }
      return { data: null, error: null };
    }),
  },
}));

import { supabase } from '../lib/supabase';
import {
  LibraryPresenceClient,
  computeOccupantDuration,
  type LibraryOccupant,
  type RemoteAvatarState,
} from '../services/libraryPresence';

describe('Multiplayer LibraryPresenceClient', () => {
  beforeEach(() => {
    mocks.desks.clear();
    mocks.setPresenceState({});
    mocks.clearHandlers();
    mocks.trackSpy.mockClear();
    mocks.untrackSpy.mockClear();
    mocks.sendSpy.mockClear();
    mocks.removeChannelSpy.mockClear();
    mocks.teardownSpy.mockClear();
    mocks.isConnectedSpy.mockReset();
    mocks.isConnectedSpy.mockReturnValue(true);
    mocks.realtimeConnectSpy.mockClear();
    mocks.setAuthSpy.mockClear();
    mocks.getSessionSpy.mockClear();
    mocks.refreshSessionSpy.mockClear();
  });

  it('prevents two independent users from reserving the same desk simultaneously', async () => {
    const clientA = new LibraryPresenceClient();
    const clientB = new LibraryPresenceClient();
    let occA: LibraryOccupant[] = [];
    let occB: LibraryOccupant[] = [];

    const offA = clientA.connect('user-a', (o) => { occA = o; });
    const offB = clientB.connect('user-b', (o) => { occB = o; });

    const basePayload = (userId: string) => ({
      userId,
      displayName: userId,
      avatarColor: '#10b981',
      deskIndex: 0,
      studyMode: 'lecture' as const,
      subject: '',
      topic: '',
      className: '',
      academicYear: '',
      institutionName: '',
      courseName: '',
      profileBio: '',
      shareDisplayName: true,
      shareProfileDetails: false,
      shareLiveStatus: false,
      shareStudyTimer: false,
      shareStudyStats: false,
      shareWeeklyStats: false,
      shareMonthlyStats: false,
      shareSubjectBreakdown: false,
      shareTopicBreakdown: false,
      isStudying: false,
      isPaused: false,
      accumulatedMs: 0,
      lastResumeAt: null,
      joinedAt: Date.now(),
      lastHeartbeat: Date.now(),
    });

    const [resA, resB] = await Promise.all([
      clientA.occupyDesk(basePayload('user-a')),
      clientB.occupyDesk(basePayload('user-b')),
    ]);

    expect(resA.acquired).toBe(true);
    expect(resB.acquired).toBe(false);
    expect(occA.find((o) => o.deskIndex === 0)?.studyMode).toBe('lecture');
    expect(occB.find((o) => o.deskIndex === 0)?.userId).toBe('user-a');

    offA();
    offB();
  });

  it('throttles movement broadcasts, handles remote presence leave/disconnect, and cleans up', async () => {
    vi.useFakeTimers();
    const clientA = new LibraryPresenceClient();
    let avatarsA: RemoteAvatarState[] = [];
    const statuses: string[] = [];

    const offA = clientA.connect(
      'user-a',
      () => undefined,
      (s) => statuses.push(s),
      undefined,
      (avatars) => { avatarsA = avatars; }
    );

    expect(statuses).toContain('connected');
    expect(mocks.sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'broadcast', event: 'room_sync_request' })
    );
    mocks.sendSpy.mockClear();

    // Broadcast movement: first call sends, immediate second within 50ms is throttled
    clientA.publishAvatarState({
      userId: 'user-a',
      displayName: 'User A',
      avatarColor: '#10b981',
      x: 0.5,
      z: 1.0,
      rotationY: 0.4,
      isMoving: true,
      deskIndex: null,
      studyMode: 'book',
      isStudying: false,
      isPaused: false,
    });
    expect(mocks.sendSpy).toHaveBeenCalledTimes(1);

    clientA.publishAvatarState({
      userId: 'user-a',
      displayName: 'User A',
      avatarColor: '#10b981',
      x: 0.6,
      z: 1.1,
      rotationY: 0.4,
      isMoving: true,
      deskIndex: null,
      studyMode: 'book',
      isStudying: false,
      isPaused: false,
    });
    expect(mocks.sendSpy).toHaveBeenCalledTimes(1);

    // Receive broadcast from User B
    mocks.emit('broadcast:avatar_move', {
      payload: {
        userId: 'user-b',
        displayName: 'User B',
        avatarColor: '#3b82f6',
        x: -1.5,
        z: 2.0,
        rotationY: 1.2,
        isMoving: true,
        deskIndex: null,
        studyMode: 'book',
        isStudying: false,
        isPaused: false,
        ts: Date.now(),
      },
    });
    expect(avatarsA).toHaveLength(1);
    expect(avatarsA[0].userId).toBe('user-b');

    // Presence leave removes User B immediately
    mocks.emit('presence:leave', { leftPresences: [{ userId: 'user-b' }] });
    expect(avatarsA).toHaveLength(0);

    // Stale presence expires after 20s if missed leave event
    mocks.emit('broadcast:avatar_move', {
      payload: {
        userId: 'user-c',
        displayName: 'User C',
        avatarColor: '#f59e0b',
        x: 0,
        z: 0,
        rotationY: 0,
        isMoving: false,
        deskIndex: null,
        studyMode: 'book',
        isStudying: false,
        isPaused: false,
        ts: Date.now(),
      },
    });
    expect(avatarsA).toHaveLength(1);
    vi.advanceTimersByTime(26_000);
    expect(avatarsA).toHaveLength(0);

    // Disconnect cleans up presence & channel
    offA();
    expect(mocks.untrackSpy).toHaveBeenCalled();
    expect(mocks.removeChannelSpy).toHaveBeenCalled();

    vi.useRealTimers();
  });

  it('shares the same logical room across mobile and laptop, supports porch coords, and restores lease on resume', async () => {
    const mobileClient = new LibraryPresenceClient();
    const laptopClient = new LibraryPresenceClient();
    let mobileAvatars: RemoteAvatarState[] = [];
    let laptopAvatars: RemoteAvatarState[] = [];

    const offMobile = mobileClient.connect(
      'mobile-user',
      () => undefined,
      undefined,
      undefined,
      (avatars) => {
        mobileAvatars = avatars;
      }
    );
    const offLaptop = laptopClient.connect(
      'laptop-user',
      () => undefined,
      undefined,
      undefined,
      (avatars) => {
        laptopAvatars = avatars;
      }
    );

    const res = await mobileClient.occupyDesk({
      userId: 'mobile-user',
      displayName: 'Phone Student',
      avatarColor: '#10b981',
      deskIndex: 2,
      studyMode: 'lecture',
      subject: 'Physics',
      topic: 'Optics',
      className: '',
      academicYear: '',
      institutionName: '',
      courseName: '',
      profileBio: '',
      shareDisplayName: true,
      shareProfileDetails: false,
      shareLiveStatus: true,
      shareStudyTimer: false,
      shareStudyStats: false,
      shareWeeklyStats: false,
      shareMonthlyStats: false,
      shareSubjectBreakdown: false,
      shareTopicBreakdown: false,
      isStudying: true,
      isPaused: false,
      accumulatedMs: 0,
      lastResumeAt: null,
      joinedAt: Date.now(),
      lastHeartbeat: Date.now(),
    });
    expect(res.acquired).toBe(true);

    // Entrance porch coordinate (-6.2) is preserved across shared broadcast updates
    mocks.emit('broadcast:avatar_move', {
      payload: {
        userId: 'mobile-user',
        displayName: 'Phone Student',
        avatarColor: '#10b981',
        x: 0.1,
        z: -6.2,
        rotationY: 0,
        isMoving: true,
        deskIndex: null,
        studyMode: 'book',
        isStudying: false,
        isPaused: false,
        ts: Date.now(),
      },
    });
    expect(laptopAvatars).toHaveLength(1);
    expect(laptopAvatars[0].z).toBeCloseTo(-6.2, 4);
    expect(mobileAvatars).toHaveLength(0);

    mocks.trackSpy.mockClear();
    await mobileClient.refreshAfterResume();
    expect(mocks.desks.get(2)?.study_mode).toBe('lecture');

    // Simulate expired lease during prolonged tab backgrounding: client should
    // transparently reacquire the same desk without reporting lease loss.
    let leaseLostCount = 0;
    const clientWithLeaseCheck = new LibraryPresenceClient();
    const offLeaseCheck = clientWithLeaseCheck.connect(
      'tab-resume-user',
      () => undefined,
      undefined,
      () => { leaseLostCount += 1; }
    );
    const acquired = await clientWithLeaseCheck.occupyDesk({
      userId: 'tab-resume-user',
      displayName: 'Tab Resume User',
      avatarColor: '#10b981',
      deskIndex: 4,
      studyMode: 'lecture',
      subject: '',
      topic: '',
      className: '',
      academicYear: '',
      institutionName: '',
      courseName: '',
      profileBio: '',
      shareDisplayName: true,
      shareProfileDetails: false,
      shareLiveStatus: false,
      shareStudyTimer: false,
      shareStudyStats: false,
      shareWeeklyStats: false,
      shareMonthlyStats: false,
      shareSubjectBreakdown: false,
      shareTopicBreakdown: false,
      isStudying: false,
      isPaused: false,
      accumulatedMs: 0,
      lastResumeAt: null,
      joinedAt: Date.now(),
      lastHeartbeat: Date.now(),
    });
    expect(acquired.acquired).toBe(true);
    expect(clientWithLeaseCheck.hasActiveReservation()).toBe(true);

    // Expire desk on server while client was away in another tab
    mocks.desks.delete(4);
    await clientWithLeaseCheck.refreshAfterResume();
    expect(leaseLostCount).toBe(0);
    expect(clientWithLeaseCheck.hasActiveReservation()).toBe(true);
    expect(mocks.desks.get(4)?.user_id).toBe('tab-resume-user');
    expect(mocks.desks.get(4)?.study_mode).toBe('lecture');

    offLeaseCheck();
    offMobile();
    offLaptop();
  });

  it('computes live ticking occupant timer even when live status is private', () => {
    const now = 1_700_000_060_000;
    const baseOccupant: LibraryOccupant = {
      userId: 'timer-user',
      displayName: 'Timer Student',
      avatarColor: '#10b981',
      deskIndex: 0,
      studyMode: 'book',
      subject: '',
      topic: '',
      className: '',
      academicYear: '',
      institutionName: '',
      courseName: '',
      profileBio: '',
      shareDisplayName: true,
      shareProfileDetails: false,
      shareLiveStatus: false,
      shareStudyTimer: true,
      shareStudyStats: false,
      shareWeeklyStats: false,
      shareMonthlyStats: false,
      shareSubjectBreakdown: false,
      shareTopicBreakdown: false,
      isStudying: false,
      isPaused: false,
      accumulatedMs: 120_000,
      lastResumeAt: now - 45_000,
      joinedAt: now - 120_000,
      lastHeartbeat: now,
    };

    // Active timer with private status still advances live via lastResumeAt
    expect(computeOccupantDuration(baseOccupant, now)).toBe(165_000);
    // Paused / idle timer (lastResumeAt === null) stays at accumulatedMs
    expect(computeOccupantDuration({ ...baseOccupant, lastResumeAt: null }, now)).toBe(120_000);
    // Hidden timer returns 0 when accumulatedMs is 0 and lastResumeAt is null
    expect(
      computeOccupantDuration(
        { ...baseOccupant, shareStudyTimer: false, accumulatedMs: 0, lastResumeAt: null },
        now
      )
    ).toBe(0);
  });

  it('hydrates existing seat on reconnect and never drops timer updates queued during lease renewal', async () => {
    const now = 1_700_000_000_000;
    mocks.desks.set(1, {
      desk_index: 1,
      user_id: 'rejoin-user',
      display_name: 'Rejoin Student',
      avatar_color: '#10b981',
      study_mode: 'book',
      subject: '',
      topic: '',
      class_name: '',
      academic_year: '',
      institution_name: '',
      course_name: '',
      profile_bio: '',
      share_display_name: true,
      share_profile_details: false,
      share_live_status: false,
      share_study_timer: true,
      share_study_stats: false,
      share_weekly_stats: false,
      share_monthly_stats: false,
      share_subject_breakdown: false,
      share_topic_breakdown: false,
      is_studying: false,
      is_paused: false,
      accumulated_ms: 0,
      last_resume_at: null,
      joined_at: new Date(now - 10_000).toISOString(),
      expires_at: new Date(now + 45_000).toISOString(),
      updated_at: new Date(now - 5_000).toISOString(),
    });

    const client = new LibraryPresenceClient();
    const off = client.connect('rejoin-user', () => undefined);
    await client.fetchActiveDesks();

    expect(client.hasActiveReservation()).toBe(true);

    // Trigger a renewal AND queue a timer start update concurrently while renewal is in flight
    const resumePromise = client.refreshAfterResume();
    const startSyncPromise = client.syncCurrentSessionState({
      studyMode: 'lecture',
      subject: 'Physics',
      topic: 'Optics',
      isStudying: false,
      isPaused: false,
      accumulatedMs: 60_000,
      lastResumeAt: now,
    });

    const [, synced] = await Promise.all([resumePromise, startSyncPromise]);
    expect(synced).toBe(true);
    expect(mocks.desks.get(1)?.study_mode).toBe('lecture');
    expect(mocks.desks.get(1)?.accumulated_ms).toBe(60_000);
    expect(mocks.desks.get(1)?.last_resume_at).toBe(now);

    off();
  });

  it('keeps remote timer advancing smoothly even when remote clock is ahead of viewer clock', async () => {
    vi.useFakeTimers();
    const baseNow = 1_700_000_000_000;
    vi.setSystemTime(baseNow);

    // Remote clock is 2 minutes ahead of viewer clock
    mocks.desks.set(3, {
      desk_index: 3,
      user_id: 'remote-fast-clock',
      display_name: 'Fast Clock Student',
      avatar_color: '#3b82f6',
      study_mode: 'book',
      subject: '',
      topic: '',
      class_name: '',
      academic_year: '',
      institution_name: '',
      course_name: '',
      profile_bio: '',
      share_display_name: true,
      share_profile_details: false,
      share_live_status: false,
      share_study_timer: true,
      share_study_stats: false,
      share_weekly_stats: false,
      share_monthly_stats: false,
      share_subject_breakdown: false,
      share_topic_breakdown: false,
      is_studying: false,
      is_paused: false,
      accumulated_ms: 30_000,
      last_resume_at: baseNow + 120_000,
      joined_at: new Date(baseNow).toISOString(),
      expires_at: new Date(baseNow + 180_000).toISOString(),
      updated_at: new Date(baseNow).toISOString(),
    });

    const viewer = new LibraryPresenceClient();
    let latestOccupants: LibraryOccupant[] = [];
    const off = viewer.connect('viewer-user', (occ) => {
      latestOccupants = occ;
    });

    await viewer.fetchActiveDesks();
    const occ1 = latestOccupants.find((o) => o.userId === 'remote-fast-clock');
    expect(occ1).toBeDefined();
    expect(computeOccupantDuration(occ1!, baseNow)).toBe(30_000);

    // 15 seconds pass on viewer's clock: remote timer must advance by 15s (to 45s) instead of freezing at 30s
    vi.setSystemTime(baseNow + 15_000);
    await viewer.fetchActiveDesks();
    const occ2 = latestOccupants.find((o) => o.userId === 'remote-fast-clock');
    expect(computeOccupantDuration(occ2!, baseNow + 15_000)).toBe(45_000);

    off();
    vi.useRealTimers();
  });

  it('applies instant desk_state broadcasts with clock-skew-free timers and immediately frees seats when walking', async () => {
    vi.useFakeTimers();
    const baseNow = 1_700_000_000_000;
    vi.setSystemTime(baseNow);

    const viewer = new LibraryPresenceClient();
    let occupants: LibraryOccupant[] = [];
    let avatars: RemoteAvatarState[] = [];
    const off = viewer.connect(
      'viewer-user',
      (occ) => {
        occupants = occ;
      },
      undefined,
      undefined,
      (av) => {
        avatars = av;
      }
    );

    // Peer sits at Desk 2 via instant broadcast with 1-hour skewed clock and 2m05s elapsed
    mocks.emit('broadcast:desk_state', {
      payload: {
        userId: 'peer-user',
        deskIndex: 2,
        displayName: 'Peer Student',
        avatarColor: '#10b981',
        studyMode: 'lecture',
        subject: 'Chemistry',
        topic: 'Bonding',
        shareDisplayName: true,
        shareProfileDetails: false,
        shareLiveStatus: false,
        shareStudyTimer: true,
        accumulatedMs: 60_000,
        elapsedMs: 125_000,
        isRunningTimer: true,
        sentAt: baseNow + 3_600_000,
        seq: 1,
      },
    });

    const seatedPeer = occupants.find((o) => o.userId === 'peer-user');
    expect(seatedPeer?.deskIndex).toBe(2);
    expect(seatedPeer?.studyMode).toBe('lecture');
    expect(computeOccupantDuration(seatedPeer!, baseNow)).toBe(125_000);

    vi.setSystemTime(baseNow + 5_000);
    expect(computeOccupantDuration(seatedPeer!, baseNow + 5_000)).toBe(130_000);

    // Even if a stale DB row exists for peer-user at Desk 2, an active walking avatar_move
    // (or desk_state null) immediately removes them from the chair so they are never stuck sitting.
    mocks.desks.set(2, {
      desk_index: 2,
      user_id: 'peer-user',
      display_name: 'Peer Student',
      avatar_color: '#10b981',
      study_mode: 'lecture',
      subject: '',
      topic: '',
      class_name: '',
      academic_year: '',
      institution_name: '',
      course_name: '',
      profile_bio: '',
      share_display_name: true,
      share_profile_details: false,
      share_live_status: false,
      share_study_timer: true,
      share_study_stats: false,
      share_weekly_stats: false,
      share_monthly_stats: false,
      share_subject_breakdown: false,
      share_topic_breakdown: false,
      is_studying: false,
      is_paused: false,
      accumulated_ms: 60_000,
      last_resume_at: null,
      joined_at: new Date(baseNow).toISOString(),
      expires_at: new Date(baseNow + 120_000).toISOString(),
      updated_at: new Date(baseNow).toISOString(),
    });
    await viewer.fetchActiveDesks();

    // Peer stands up and starts walking (sender clock 30s behind receiver)
    mocks.emit('broadcast:avatar_move', {
      payload: {
        userId: 'peer-user',
        displayName: 'Peer Student',
        avatarColor: '#10b981',
        x: 1.2,
        z: 0.4,
        rotationY: 0.5,
        isMoving: true,
        deskIndex: null,
        studyMode: 'book',
        isStudying: false,
        isPaused: false,
        ts: baseNow + 3_600_000 + 10_000,
      },
    });

    expect(occupants.find((o) => o.userId === 'peer-user')).toBeUndefined();
    expect(avatars.find((a) => a.userId === 'peer-user')?.isMoving).toBe(true);
    expect(avatars.find((a) => a.userId === 'peer-user')?.deskIndex).toBeNull();

    // Even a subsequent stale DB refresh keeps the walking player out of the chair
    await viewer.fetchActiveDesks();
    expect(occupants.find((o) => o.userId === 'peer-user')).toBeUndefined();

    // Walking avatar with sender ts 30s in the past must not be falsely evicted as stale right after arrival
    mocks.emit('broadcast:avatar_move', {
      payload: {
        userId: 'slow-clock-walker',
        displayName: 'Slow Clock Walker',
        avatarColor: '#8b5cf6',
        x: -1.0,
        z: 1.0,
        rotationY: 0,
        isMoving: true,
        deskIndex: null,
        studyMode: 'book',
        isStudying: false,
        isPaused: false,
        ts: baseNow - 30_000,
      },
    });
    vi.advanceTimersByTime(6_000);
    expect(avatars.find((a) => a.userId === 'slow-clock-walker')).toBeDefined();

    // Replying to room_sync_request immediately broadcasts standing/seated snapshot to new arrivals
    await viewer.occupyDesk({
      userId: 'viewer-user',
      displayName: 'Viewer',
      avatarColor: '#10b981',
      deskIndex: 5,
      studyMode: 'book',
      subject: '',
      topic: '',
      className: '',
      academicYear: '',
      institutionName: '',
      courseName: '',
      profileBio: '',
      shareDisplayName: true,
      shareProfileDetails: false,
      shareLiveStatus: false,
      shareStudyTimer: true,
      shareStudyStats: false,
      shareWeeklyStats: false,
      shareMonthlyStats: false,
      shareSubjectBreakdown: false,
      shareTopicBreakdown: false,
      isStudying: false,
      isPaused: false,
      accumulatedMs: 12_000,
      lastResumeAt: baseNow + 1_000,
      joinedAt: baseNow,
      lastHeartbeat: baseNow,
    });
    mocks.sendSpy.mockClear();
    mocks.emit('broadcast:room_sync_request', {
      payload: { requesterId: 'new-joiner', ts: baseNow + 7_000 },
    });
    expect(mocks.sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'broadcast',
        event: 'desk_state',
        payload: expect.objectContaining({
          userId: 'viewer-user',
          deskIndex: 5,
          shareStudyTimer: true,
          isRunningTimer: true,
        }),
      })
    );

    off();
    vi.useRealTimers();
  });

  it('keeps walking avatars visible across Phoenix presence track diffs and initial sync before peer track arrives', () => {
    vi.useFakeTimers();
    const client = new LibraryPresenceClient();
    let avatars: RemoteAvatarState[] = [];
    const baseNow = 1_770_000_000_000;
    vi.setSystemTime(baseNow);

    const off = client.connect(
      'viewer-user',
      () => undefined,
      undefined,
      undefined,
      (nextAvatars) => {
        avatars = nextAvatars;
      }
    );

    // Peer starts walking via Broadcast before their Presence track reaches viewer's presenceState
    mocks.emit('broadcast:avatar_move', {
      payload: {
        userId: 'walker-1',
        displayName: 'Walker One',
        avatarColor: '#10b981',
        x: 0.8,
        z: -0.6,
        rotationY: 0.25,
        isMoving: true,
        deskIndex: null,
        studyMode: 'book',
        isStudying: false,
        isPaused: false,
        ts: baseNow + 100,
      },
    });
    expect(avatars.find((a) => a.userId === 'walker-1')).toBeDefined();

    // Presence sync fires before walker-1 is present in presenceState -> must NOT wipe walker-1
    mocks.setPresenceState({
      'viewer-user': [{ userId: 'viewer-user', displayName: 'Viewer', ts: baseNow }],
    });
    mocks.emit('presence:sync');
    expect(avatars.find((a) => a.userId === 'walker-1')).toBeDefined();

    // Now walker-1 enters presenceState, then triggers a state update causing Phoenix Presence to emit
    // a `leave` diff for the old phx_ref while currentPresences still holds the active entry
    mocks.setPresenceState({
      'viewer-user': [{ userId: 'viewer-user', displayName: 'Viewer', ts: baseNow }],
      'walker-1': [
        {
          userId: 'walker-1',
          displayName: 'Walker One',
          avatarColor: '#10b981',
          x: 1.5,
          z: -0.9,
          rotationY: 0.4,
          isMoving: true,
          deskIndex: null,
          studyMode: 'book',
          isStudying: false,
          isPaused: false,
          ts: baseNow + 50,
        },
      ],
    });
    mocks.emit('presence:sync');
    expect(avatars.find((a) => a.userId === 'walker-1')?.x).toBe(0.8);

    mocks.emit('presence:leave', {
      key: 'walker-1',
      currentPresences: [{ userId: 'walker-1', phx_ref: 'new-ref' }],
      leftPresences: [{ userId: 'walker-1', phx_ref: 'old-ref' }],
    });
    expect(avatars.find((a) => a.userId === 'walker-1')).toBeDefined();

    // True disconnect passes empty currentPresences -> removes walker-1 cleanly
    mocks.emit('presence:leave', {
      key: 'walker-1',
      currentPresences: [],
      leftPresences: [{ userId: 'walker-1', phx_ref: 'new-ref' }],
    });
    expect(avatars.find((a) => a.userId === 'walker-1')).toBeUndefined();

    // Walking start/stop does not call channel.track (avoids presence diff churn), but broadcasts stop immediately
    mocks.trackSpy.mockClear();
    mocks.sendSpy.mockClear();
    client.publishAvatarState({
      userId: 'viewer-user',
      displayName: 'Viewer',
      avatarColor: '#10b981',
      x: 0,
      z: 0,
      rotationY: 0,
      isMoving: false,
      deskIndex: null,
      studyMode: 'book',
      isStudying: false,
      isPaused: false,
    });
    mocks.trackSpy.mockClear();
    mocks.sendSpy.mockClear();

    client.publishAvatarState({
      userId: 'viewer-user',
      displayName: 'Viewer',
      avatarColor: '#10b981',
      x: 0.5,
      z: 0.5,
      rotationY: 0.2,
      isMoving: true,
      deskIndex: null,
      studyMode: 'book',
      isStudying: false,
      isPaused: false,
    });
    client.publishAvatarState({
      userId: 'viewer-user',
      displayName: 'Viewer',
      avatarColor: '#10b981',
      x: 0.6,
      z: 0.6,
      rotationY: 0.2,
      isMoving: false,
      deskIndex: null,
      studyMode: 'book',
      isStudying: false,
      isPaused: false,
    });
    expect(mocks.trackSpy).not.toHaveBeenCalled();
    expect(mocks.sendSpy).toHaveBeenCalledTimes(2);

    off();
    vi.useRealTimers();
  });

  it('broadcasts desk_state optimistically before reserve RPC completes and rolls back on conflict', async () => {
    const client = new LibraryPresenceClient();
    const off = client.connect('self-user', () => undefined);

    expect(vi.mocked(supabase!.channel)).toHaveBeenCalledWith(
      'studyhub-library-room-v1',
      expect.any(Object)
    );
    expect(vi.mocked(supabase!.channel)).toHaveBeenCalledWith('studyhub-library-desks-db-v1');

    let resolveRpc!: (value: { data: Array<{ acquired: boolean; desk_index: number }>; error: null }) => void;
    vi.mocked(supabase!.rpc).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRpc = resolve;
        }) as unknown as ReturnType<NonNullable<typeof supabase>['rpc']>
    );

    mocks.sendSpy.mockClear();
    const occupyPromise = client.occupyDesk({
      userId: 'self-user',
      displayName: 'Self Student',
      avatarColor: '#10b981',
      deskIndex: 4,
      studyMode: 'book',
      subject: 'Physics',
      topic: 'Kinematics',
      className: '',
      academicYear: '',
      institutionName: '',
      courseName: '',
      profileBio: '',
      shareDisplayName: true,
      shareProfileDetails: false,
      shareLiveStatus: true,
      shareStudyTimer: true,
      shareStudyStats: false,
      shareWeeklyStats: false,
      shareMonthlyStats: false,
      shareSubjectBreakdown: false,
      shareTopicBreakdown: false,
      isStudying: true,
      isPaused: false,
      accumulatedMs: 5_000,
      lastResumeAt: Date.now(),
      joinedAt: Date.now(),
      lastHeartbeat: Date.now(),
    });

    // Before RPC resolves, peers already receive the seated desk_state broadcast
    expect(client.hasActiveReservation()).toBe(true);
    expect(mocks.sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'broadcast',
        event: 'desk_state',
        payload: expect.objectContaining({
          userId: 'self-user',
          deskIndex: 4,
        }),
      })
    );

    mocks.sendSpy.mockClear();
    resolveRpc({ data: [{ acquired: false, desk_index: 4 }], error: null });
    const res = await occupyPromise;

    expect(res.acquired).toBe(false);
    expect(client.hasActiveReservation()).toBe(false);
    expect(mocks.sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'broadcast',
        event: 'desk_state',
        payload: expect.objectContaining({
          userId: 'self-user',
          deskIndex: null,
        }),
      })
    );

    off();
  });

  it('keeps standing-up remote users visible via leaveDesk standAvatar, independent move timestamps, and DB release reconciliation', async () => {
    vi.useFakeTimers();
    const baseNow = 1_770_000_000_000;
    vi.setSystemTime(baseNow);

    const viewer = new LibraryPresenceClient();
    let occupants: LibraryOccupant[] = [];
    let avatars: RemoteAvatarState[] = [];
    const off = viewer.connect(
      'viewer-user',
      (occ) => { occupants = occ; },
      undefined,
      undefined,
      (nextAvatars) => { avatars = nextAvatars; }
    );

    // 1) Peer was only in DB occupants (never in remoteAvatars yet), then broadcasts desk_state stand-up with standAvatar
    mocks.desks.set(2, {
      desk_index: 2,
      user_id: 'remote-stand',
      display_name: 'Remote Stand',
      avatar_color: '#3b82f6',
      study_mode: 'book',
      subject: '',
      topic: '',
      class_name: '',
      academic_year: '',
      institution_name: '',
      course_name: '',
      profile_bio: '',
      share_display_name: true,
      share_profile_details: false,
      share_live_status: false,
      share_study_timer: true,
      share_study_stats: false,
      share_weekly_stats: false,
      share_monthly_stats: false,
      share_subject_breakdown: false,
      share_topic_breakdown: false,
      is_studying: false,
      is_paused: false,
      accumulated_ms: 0,
      last_resume_at: null,
      joined_at: new Date(baseNow).toISOString(),
      expires_at: new Date(baseNow + 45_000).toISOString(),
      updated_at: new Date(baseNow).toISOString(),
    });
    await viewer.fetchActiveDesks();
    expect(occupants.find((o) => o.userId === 'remote-stand')?.deskIndex).toBe(2);
    expect(avatars.find((a) => a.userId === 'remote-stand')).toBeUndefined();

    mocks.emit('broadcast:desk_state', {
      payload: {
        userId: 'remote-stand',
        deskIndex: null,
        sentAt: baseNow + 200,
        seq: 1,
        standAvatar: {
          displayName: 'Remote Stand',
          avatarColor: '#3b82f6',
          x: 1.08,
          z: -1.28,
          rotationY: 0.4,
          studyMode: 'book',
          isStudying: false,
          isPaused: false,
        },
      },
    });
    expect(occupants.find((o) => o.userId === 'remote-stand')).toBeUndefined();
    expect(avatars.find((a) => a.userId === 'remote-stand')).toEqual(
      expect.objectContaining({
        userId: 'remote-stand',
        deskIndex: null,
        x: 1.08,
        z: -1.28,
      })
    );

    // 2) An earlier-timestamped avatar_move (sent 10ms before leaveDesk desk_state) must still apply stand coordinates
    mocks.emit('broadcast:desk_state', {
      payload: {
        userId: 'remote-stand',
        deskIndex: null,
        sentAt: baseNow + 500,
        seq: 2,
      },
    });
    mocks.emit('broadcast:avatar_move', {
      payload: {
        userId: 'remote-stand',
        displayName: 'Remote Stand',
        avatarColor: '#3b82f6',
        x: -3.18,
        z: 1.92,
        rotationY: 1.1,
        isMoving: false,
        deskIndex: null,
        studyMode: 'book',
        isStudying: false,
        isPaused: false,
        ts: baseNow + 490,
      },
    });
    expect(avatars.find((a) => a.userId === 'remote-stand')).toEqual(
      expect.objectContaining({ x: -3.18, z: 1.92, deskIndex: null })
    );

    // 3) presence:leave never wipes an avatar while currentPresences still holds active metas for that uid
    mocks.emit('presence:leave', {
      key: 'remote-stand',
      currentPresences: [{ userId: 'remote-stand', phx_ref: 'new-ref' }],
      leftPresences: [{ userId: 'remote-stand', phx_ref: 'old-ref' }],
    });
    expect(avatars.find((a) => a.userId === 'remote-stand')).toBeDefined();

    // 4) If a seated peer loses DB row without a stand-up broadcast while still in presenceState, fetchActiveDesks un-hides them
    mocks.desks.set(1, {
      desk_index: 1,
      user_id: 'db-release-peer',
      display_name: 'DB Peer',
      avatar_color: '#f59e0b',
      study_mode: 'book',
      subject: '',
      topic: '',
      class_name: '',
      academic_year: '',
      institution_name: '',
      course_name: '',
      profile_bio: '',
      share_display_name: true,
      share_profile_details: false,
      share_live_status: false,
      share_study_timer: true,
      share_study_stats: false,
      share_weekly_stats: false,
      share_monthly_stats: false,
      share_subject_breakdown: false,
      share_topic_breakdown: false,
      is_studying: false,
      is_paused: false,
      accumulated_ms: 0,
      last_resume_at: null,
      joined_at: new Date(baseNow).toISOString(),
      expires_at: new Date(baseNow + 45_000).toISOString(),
      updated_at: new Date(baseNow).toISOString(),
    });
    mocks.setPresenceState({
      'db-release-peer': [
        {
          userId: 'db-release-peer',
          displayName: 'DB Peer',
          avatarColor: '#f59e0b',
          x: -1.08,
          z: -1.28,
          rotationY: 0,
          isMoving: false,
          deskIndex: 1,
          studyMode: 'book',
          isStudying: false,
          isPaused: false,
          ts: baseNow + 600,
        },
      ],
    });
    mocks.emit('presence:sync');
    await viewer.fetchActiveDesks();
    expect(avatars.find((a) => a.userId === 'db-release-peer')?.deskIndex).toBe(1);

    vi.setSystemTime(baseNow + 700);
    mocks.desks.delete(1);
    await viewer.fetchActiveDesks();
    expect(avatars.find((a) => a.userId === 'db-release-peer')?.deskIndex).toBeNull();

    // 5) Repeated forced publishAvatarState on stand-up does not duplicate channel.track when presence fields match
    mocks.trackSpy.mockClear();
    mocks.sendSpy.mockClear();
    viewer.publishAvatarState(
      {
        userId: 'viewer-user',
        displayName: 'Viewer',
        avatarColor: '#10b981',
        x: 0,
        z: 0.2,
        rotationY: Math.PI,
        isMoving: false,
        deskIndex: null,
        studyMode: 'book',
        isStudying: false,
        isPaused: false,
      },
      true
    );
    viewer.publishAvatarState(
      {
        userId: 'viewer-user',
        displayName: 'Viewer',
        avatarColor: '#10b981',
        x: 0,
        z: 0.2,
        rotationY: Math.PI,
        isMoving: false,
        deskIndex: null,
        studyMode: 'book',
        isStudying: false,
        isPaused: false,
      },
      true
    );
    expect(mocks.trackSpy).toHaveBeenCalledTimes(1);

    // leaveDesk includes standAvatar snapshot in desk_state broadcast
    await viewer.occupyDesk({
      userId: 'viewer-user',
      displayName: 'Viewer',
      avatarColor: '#10b981',
      deskIndex: 0,
      studyMode: 'book',
      subject: '',
      topic: '',
      className: '',
      academicYear: '',
      institutionName: '',
      courseName: '',
      profileBio: '',
      shareDisplayName: true,
      shareProfileDetails: false,
      shareLiveStatus: false,
      shareStudyTimer: true,
      shareStudyStats: false,
      shareWeeklyStats: false,
      shareMonthlyStats: false,
      shareSubjectBreakdown: false,
      shareTopicBreakdown: false,
      isStudying: false,
      isPaused: false,
      accumulatedMs: 0,
      lastResumeAt: null,
      joinedAt: Date.now(),
      lastHeartbeat: Date.now(),
    });
    mocks.sendSpy.mockClear();
    await viewer.leaveDesk(0, {
      displayName: 'Viewer',
      avatarColor: '#10b981',
      x: -3.18,
      z: -1.28,
      rotationY: Math.PI,
      studyMode: 'book',
      isStudying: false,
      isPaused: false,
    });
    expect(mocks.sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'broadcast',
        event: 'desk_state',
        payload: expect.objectContaining({
          userId: 'viewer-user',
          deskIndex: null,
          standAvatar: expect.objectContaining({ x: -3.18, z: -1.28 }),
        }),
      })
    );

    off();
    vi.useRealTimers();
  });

  it('keeps throttled presence-backed laptops visible longer and heals auth, sockets, and expired seats after a 10-hour sleep', async () => {
    vi.useFakeTimers();
    const baseNow = 1_770_000_000_000;
    vi.setSystemTime(baseNow);

    const client = new LibraryPresenceClient();
    let avatars: RemoteAvatarState[] = [];
    const statuses: string[] = [];
    const off = client.connect(
      'sleep-user',
      () => undefined,
      (s) => statuses.push(s),
      undefined,
      (nextAvatars) => { avatars = nextAvatars; }
    );

    // Presence-backed peer from another throttled laptop survives past 22s (up to 70s)
    mocks.setPresenceState({
      'throttled-laptop': [
        {
          userId: 'throttled-laptop',
          displayName: 'Throttled Laptop',
          avatarColor: '#3b82f6',
          x: 0.4,
          z: -1.1,
          rotationY: 0.2,
          isMoving: true,
          deskIndex: null,
          studyMode: 'book',
          isStudying: false,
          isPaused: false,
          ts: baseNow,
        },
      ],
    });
    mocks.emit('presence:sync');
    expect(avatars.find((a) => a.userId === 'throttled-laptop')).toBeDefined();

    // Advance 35s with presenceState held steady; pruneStaleAvatars must NOT evict the presence-backed peer
    for (let i = 0; i < 7; i++) {
      await vi.advanceTimersByTimeAsync(5_000);
    }
    expect(avatars.find((a) => a.userId === 'throttled-laptop')).toBeDefined();

    // Seat the local user, then simulate a 10-hour laptop sleep where the DB lease expired and WebSocket died
    await client.occupyDesk({
      userId: 'sleep-user',
      displayName: 'Sleep Student',
      avatarColor: '#10b981',
      deskIndex: 3,
      studyMode: 'lecture',
      subject: 'Math',
      topic: 'Calculus',
      className: '',
      academicYear: '',
      institutionName: '',
      courseName: '',
      profileBio: '',
      shareDisplayName: true,
      shareProfileDetails: false,
      shareLiveStatus: true,
      shareStudyTimer: true,
      shareStudyStats: false,
      shareWeeklyStats: false,
      shareMonthlyStats: false,
      shareSubjectBreakdown: false,
      shareTopicBreakdown: false,
      isStudying: true,
      isPaused: false,
      accumulatedMs: 120_000,
      lastResumeAt: baseNow + 35_000,
      joinedAt: baseNow,
      lastHeartbeat: baseNow + 35_000,
    });

    mocks.desks.delete(3);
    mocks.isConnectedSpy.mockReturnValue(false);
    mocks.refreshSessionSpy.mockClear();
    mocks.setAuthSpy.mockClear();
    mocks.realtimeConnectSpy.mockClear();
    mocks.sendSpy.mockClear();
    mocks.clearHandlers();

    const wakeTime = baseNow + 10 * 3_600_000;
    vi.setSystemTime(wakeTime);

    await Promise.all([client.refreshAfterResume(), client.refreshAfterResume()]);

    expect(mocks.refreshSessionSpy).toHaveBeenCalledTimes(1);
    expect(mocks.setAuthSpy).toHaveBeenCalledWith('token-refreshed');
    expect(mocks.realtimeConnectSpy).toHaveBeenCalled();
    expect(mocks.desks.get(3)?.user_id).toBe('sleep-user');
    expect(mocks.sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'broadcast', event: 'desk_state', payload: expect.objectContaining({ userId: 'sleep-user', deskIndex: 3 }) })
    );
    expect(mocks.sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'broadcast', event: 'room_sync_request', payload: expect.objectContaining({ requesterId: 'sleep-user' }) })
    );
    // Resume grace period prevents instant wake eviction of existing remote avatars
    expect(avatars.find((a) => a.userId === 'throttled-laptop')).toBeDefined();

    // Subsequent channel error triggers automatic recovery re-subscription
    mocks.isConnectedSpy.mockReturnValue(true);
    mocks.emitRoomStatus('CHANNEL_ERROR');
    expect(statuses[statuses.length - 1]).toBe('error');
    await vi.advanceTimersByTimeAsync(1_600);
    expect(statuses[statuses.length - 1]).toBe('connected');

    off();
    vi.useRealTimers();
  });

  it('never automatically re-sits after leaveDesk during in-flight reserve, failed release, or stale DB fetches', async () => {
    let releaseFailsOnce = false;
    let resolveInFlightReserve!: (v: unknown) => void;
    let holdNextReserve = false;

    type RpcImpl = (fn: string, args: Record<string, unknown>) => Promise<unknown>;
    const rpcMock = supabase!.rpc as unknown as {
      getMockImplementation: () => RpcImpl | undefined;
      mockImplementation: (impl: RpcImpl) => void;
    };
    const baseRpc = rpcMock.getMockImplementation()!;
    rpcMock.mockImplementation(async (fn: string, args: Record<string, unknown>) => {
      if (fn === 'reserve_library_desk' && holdNextReserve) {
        holdNextReserve = false;
        const inner = await baseRpc(fn, args);
        return await new Promise((resolve) => {
          resolveInFlightReserve = () => resolve(inner);
        });
      }
      if (fn === 'release_library_desk' && releaseFailsOnce) {
        releaseFailsOnce = false;
        return { data: null, error: { message: 'Temporary release timeout' } };
      }
      return await baseRpc(fn, args);
    });

    const latestOccupants: LibraryOccupant[][] = [];
    const client = new LibraryPresenceClient();
    const off = client.connect('standup-user', (occs) => {
      latestOccupants.push(occs);
    });
    try {
      await vi.waitFor(() => expect(latestOccupants.length).toBeGreaterThan(0));

      const payload = {
        userId: 'standup-user',
        displayName: 'Stand Student',
        avatarColor: '#10b981',
        deskIndex: 2,
        studyMode: 'book' as const,
        subject: '',
        topic: '',
        className: '',
        academicYear: '',
        institutionName: '',
        courseName: '',
        profileBio: '',
        shareDisplayName: true,
        shareProfileDetails: false,
        shareLiveStatus: false,
        shareStudyTimer: true,
        shareStudyStats: false,
        shareWeeklyStats: false,
        shareMonthlyStats: false,
        shareSubjectBreakdown: false,
        shareTopicBreakdown: false,
        isStudying: false,
        isPaused: false,
        accumulatedMs: 0,
        lastResumeAt: null,
        joinedAt: Date.now(),
        lastHeartbeat: Date.now(),
      };

      // 1. Sit at Desk 2, then experience a transient failure on release_library_desk
      await client.occupyDesk(payload);
      expect(client.hasActiveReservation()).toBe(true);
      expect(mocks.desks.get(2)?.user_id).toBe('standup-user');

      releaseFailsOnce = true;
      const releasedFirstAttempt = await client.leaveDesk(2);
      expect(releasedFirstAttempt).toBe(false);
      // Must stay standing locally and suppress stale DB rehydration instead of snapping back into Desk 2
      expect(client.hasActiveReservation()).toBe(false);
      const fetchedAfterFailedRelease = await client.fetchActiveDesks();
      expect(fetchedAfterFailedRelease.some((o) => o.isSelf)).toBe(false);
      expect(client.hasActiveReservation()).toBe(false);

      // Retry succeeds and clears Postgres cleanly
      const retryOk = await client.leaveDesk(2);
      expect(retryOk).toBe(true);
      expect(mocks.desks.has(2)).toBe(false);

      // 2. Sit again with slow in-flight reserve_library_desk, then stand up BEFORE reserve RPC resolves
      holdNextReserve = true;
      const pendingOccupy = client.occupyDesk(payload);
      await vi.waitFor(() => expect(typeof resolveInFlightReserve).toBe('function'));

      const stoodUpMidReserve = await client.leaveDesk(2);
      expect(stoodUpMidReserve).toBe(true);
      expect(client.hasActiveReservation()).toBe(false);

      // Now the older reserve_library_desk RPC returns: it must cancel cleanly and never re-seat
      resolveInFlightReserve(undefined);
      const occupyRes = await pendingOccupy;
      expect(occupyRes.acquired).toBe(false);
      expect(client.hasActiveReservation()).toBe(false);
      await vi.waitFor(() => expect(mocks.desks.has(2)).toBe(false));
    } finally {
      off();
      rpcMock.mockImplementation(baseRpc);
    }
  });
});
