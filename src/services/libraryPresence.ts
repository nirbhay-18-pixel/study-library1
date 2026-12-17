import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { CharacterAppearance, StudyMode } from '../types';
import { INITIAL_LIBRARY_DESKS, MAX_LIBRARY_DESKS } from '../utils/libraryLayout';
import {
  DEFAULT_CHARACTER_APPEARANCE,
  sanitizeCharacterAppearance,
} from '../utils/characterAppearance';

export const TOTAL_LIBRARY_DESKS = INITIAL_LIBRARY_DESKS;
export { MAX_LIBRARY_DESKS };

const LEASE_HEARTBEAT_MS = 20_000;
const PRESENCE_KEEPALIVE_MS = 8_000;
const OCCUPANCY_REFRESH_MS = 10_000;
const STALE_AVATAR_MS = 22_000;
const PRESENCE_BACKED_STALE_AVATAR_MS = 70_000;
const RESUME_GRACE_MS = 12_000;
const SLEEP_JUMP_THRESHOLD_MS = 20_000;
const STALE_OVERRIDE_MS = 35_000;
const SYNC_REPLY_THROTTLE_MS = 400;
const SYNC_REPLY_TTL_MS = 60_000;
const MOVE_THROTTLE_MS = 65;

/**
 * Schedules a recurring callback backed by an inline Web Worker when supported,
 * avoiding desktop/laptop background-tab setInterval throttling (60s+) that would
 * otherwise stall seat lease renewals and presence keepalives.
 */
export function createBackgroundInterval(fn: () => void, intervalMs: number): () => void {
  const safeMs = Math.max(250, Math.floor(intervalMs));
  if (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    try {
      const script = `
        var t = setInterval(function(){ postMessage(1); }, ${safeMs});
        addEventListener('message', function(e){
          if (e.data === 'stop' && t !== null) { clearInterval(t); t = null; }
        });
      `;
      const blob = new Blob([script], { type: 'application/javascript' });
      const workerUrl = URL.createObjectURL(blob);
      const worker = new Worker(workerUrl);
      let disposed = false;
      let fallbackId: ReturnType<typeof globalThis.setInterval> | null = null;
      worker.onmessage = () => {
        if (!disposed) fn();
      };
      worker.onerror = () => {
        worker.terminate();
        URL.revokeObjectURL?.(workerUrl);
        if (!disposed && fallbackId === null) {
          fallbackId = globalThis.setInterval(fn, safeMs);
        }
      };
      return () => {
        disposed = true;
        try {
          worker.postMessage('stop');
        } catch {
          // Ignore teardown post errors
        }
        worker.terminate();
        URL.revokeObjectURL?.(workerUrl);
        if (fallbackId !== null) {
          globalThis.clearInterval(fallbackId);
          fallbackId = null;
        }
      };
    } catch {
      // Fall back to main-thread interval if Blob Workers are disallowed
    }
  }
  const id = globalThis.setInterval(fn, safeMs);
  return () => globalThis.clearInterval(id);
}

export interface LibraryOccupant {
  userId: string;
  displayName: string;
  avatarColor: string;
  avatarAppearance?: CharacterAppearance;
  deskIndex: number;
  studyMode: StudyMode;
  subject: string;
  topic: string;
  className: string;
  academicYear: string;
  institutionName: string;
  courseName: string;
  profileBio: string;
  shareDisplayName: boolean;
  shareProfileDetails: boolean;
  shareLiveStatus: boolean;
  shareStudyTimer: boolean;
  shareStudyStats: boolean;
  shareWeeklyStats: boolean;
  shareMonthlyStats: boolean;
  shareSubjectBreakdown: boolean;
  shareTopicBreakdown: boolean;
  isStudying: boolean;
  isPaused: boolean;
  accumulatedMs: number;
  lastResumeAt: number | null;
  joinedAt: number;
  lastHeartbeat: number;
  isSelf?: boolean;
  isDemo?: boolean;
}

export interface RemoteAvatarState {
  userId: string;
  displayName: string;
  avatarColor: string;
  avatarAppearance?: CharacterAppearance;
  x: number;
  z: number;
  rotationY: number;
  isMoving: boolean;
  deskIndex: number | null;
  studyMode: StudyMode;
  isStudying: boolean;
  isPaused: boolean;
  doorOpen?: boolean;
  updatedAt: number;
}

export interface AvatarBroadcastPayload {
  userId: string;
  displayName: string;
  avatarColor: string;
  avatarAppearance?: CharacterAppearance;
  x: number;
  z: number;
  rotationY: number;
  isMoving: boolean;
  deskIndex: number | null;
  studyMode: StudyMode;
  isStudying: boolean;
  isPaused: boolean;
  doorOpen?: boolean;
  ts: number;
}

export interface StandAvatarSnapshot {
  displayName: string;
  avatarColor: string;
  avatarAppearance?: CharacterAppearance;
  x: number;
  z: number;
  rotationY: number;
  studyMode: StudyMode;
  isStudying: boolean;
  isPaused: boolean;
}

export const DEMO_OCCUPANTS: LibraryOccupant[] = [
  {
    userId: 'demo-1',
    displayName: 'Alex (Demo)',
    avatarColor: '#3b82f6',
    avatarAppearance: {
      ...DEFAULT_CHARACTER_APPEARANCE,
      expression: 'focused',
      hairStyle: 'parted',
      glasses: 'round',
    },
    deskIndex: 0,
    studyMode: 'book',
    subject: 'Physics',
    topic: 'Vector Algebra',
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
    isStudying: true,
    isPaused: false,
    accumulatedMs: 4_980_000,
    lastResumeAt: null,
    joinedAt: Date.now() - 4_980_000,
    lastHeartbeat: Date.now(),
    isDemo: true,
  },
  {
    userId: 'demo-2',
    displayName: 'Sam (Demo)',
    avatarColor: '#8b5cf6',
    avatarAppearance: {
      ...DEFAULT_CHARACTER_APPEARANCE,
      expression: 'tough',
      skinTone: '#C6885E',
      hairStyle: 'spiky',
      hairColor: '#1A181A',
      headwear: 'headphones',
    },
    deskIndex: 2,
    studyMode: 'lecture',
    subject: 'Mathematics',
    topic: 'Integration',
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
    isStudying: true,
    isPaused: false,
    accumulatedMs: 2_700_000,
    lastResumeAt: null,
    joinedAt: Date.now() - 2_700_000,
    lastHeartbeat: Date.now(),
    isDemo: true,
  },
  {
    userId: 'demo-3',
    displayName: 'Jordan (Demo)',
    avatarColor: '#f59e0b',
    avatarAppearance: {
      ...DEFAULT_CHARACTER_APPEARANCE,
      expression: 'happy',
      skinTone: '#9C6140',
      hairStyle: 'ponytail',
      hairColor: '#1A181A',
      glasses: 'square',
    },
    deskIndex: 5,
    studyMode: 'book',
    subject: 'General Study',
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
    isPaused: true,
    accumulatedMs: 3_600_000,
    lastResumeAt: null,
    joinedAt: Date.now() - 3_900_000,
    lastHeartbeat: Date.now(),
    isDemo: true,
  },
];

export function computeOccupantDuration(occupant: LibraryOccupant, now = Date.now()): number {
  // When live study status is private (isStudying masked to false), an active session
  // still carries lastResumeAt whenever shareStudyTimer is public.
  if (occupant.lastResumeAt !== null && (occupant.isStudying || !occupant.shareLiveStatus)) {
    return Math.max(0, occupant.accumulatedMs + Math.max(0, now - occupant.lastResumeAt));
  }
  return Math.max(0, occupant.accumulatedMs);
}

interface DeskRow {
  desk_index: number;
  user_id: string;
  display_name: string;
  avatar_color: string;
  avatar_appearance?: unknown;
  study_mode?: string;
  subject: string;
  topic: string;
  class_name: string;
  academic_year?: string;
  institution_name: string;
  course_name: string;
  profile_bio: string;
  share_display_name?: boolean;
  share_profile_details: boolean;
  share_live_status: boolean;
  share_study_timer?: boolean;
  share_study_stats: boolean;
  share_weekly_stats?: boolean;
  share_monthly_stats?: boolean;
  share_subject_breakdown: boolean;
  share_topic_breakdown?: boolean;
  is_studying: boolean;
  is_paused: boolean;
  accumulated_ms: number;
  last_resume_at: number | null;
  joined_at: string;
  expires_at: string;
  updated_at: string;
}

function sanitizeStudyMode(value: unknown): StudyMode {
  return value === 'lecture' ? 'lecture' : 'book';
}

function sanitizeColor(value: unknown): string {
  const s = String(value || '');
  return /^#[0-9a-f]{6}$/i.test(s) ? s : '#10b981';
}

export interface DeskBroadcastPayload {
  userId: string;
  deskIndex: number | null;
  displayName: string;
  avatarColor: string;
  avatarAppearance?: CharacterAppearance;
  studyMode: StudyMode;
  subject: string;
  topic: string;
  className: string;
  academicYear: string;
  institutionName: string;
  courseName: string;
  profileBio: string;
  shareDisplayName: boolean;
  shareProfileDetails: boolean;
  shareLiveStatus: boolean;
  shareStudyTimer: boolean;
  shareStudyStats: boolean;
  shareWeeklyStats: boolean;
  shareMonthlyStats: boolean;
  shareSubjectBreakdown: boolean;
  shareTopicBreakdown: boolean;
  isStudying: boolean;
  isPaused: boolean;
  accumulatedMs: number;
  elapsedMs: number;
  isRunningTimer: boolean;
  sentAt: number;
  seq: number;
  standAvatar?: StandAvatarSnapshot;
}

export type DeskStateUpdates = Pick<
  LibraryOccupant,
  'studyMode' | 'subject' | 'topic' | 'isStudying' | 'isPaused' | 'accumulatedMs' | 'lastResumeAt'
> &
  Partial<
    Omit<
      LibraryOccupant,
      'userId' | 'deskIndex' | 'joinedAt' | 'lastHeartbeat' | 'isSelf' | 'isDemo'
    >
  >;

function sanitizeAvatarState(
  raw: Record<string, unknown>,
  now: number
): (RemoteAvatarState & { senderTs: number }) | null {
  const userId = typeof raw.userId === 'string' ? raw.userId : '';
  if (!userId) return null;
  const x = Number(raw.x);
  const z = Number(raw.z);
  const rotationY = Number(raw.rotationY);
  const deskIdxRaw = raw.deskIndex;
  const deskIndex =
    typeof deskIdxRaw === 'number' && Number.isInteger(deskIdxRaw) && deskIdxRaw >= 0 && deskIdxRaw < MAX_LIBRARY_DESKS
      ? deskIdxRaw
      : null;

  return {
    userId,
    displayName: String(raw.displayName || 'Student').slice(0, 48),
    avatarColor: sanitizeColor(raw.avatarColor),
    avatarAppearance: sanitizeCharacterAppearance(raw.avatarAppearance),
    x: Number.isFinite(x) ? Math.max(-5.2, Math.min(5.2, x)) : 0,
    z: Number.isFinite(z) ? Math.max(-8.2, Math.min(130, z)) : 0.2,
    rotationY: Number.isFinite(rotationY) ? rotationY : Math.PI,
    isMoving: Boolean(raw.isMoving),
    deskIndex,
    studyMode: sanitizeStudyMode(raw.studyMode),
    isStudying: Boolean(raw.isStudying),
    isPaused: Boolean(raw.isPaused),
    doorOpen: Boolean(raw.doorOpen),
    // Always measure avatar freshness on the receiver's local clock so sender/receiver clock skew cannot evict active players.
    updatedAt: now,
    senderTs: Number.isFinite(Number(raw.ts)) ? Number(raw.ts) : now,
  };
}

function sanitizeDeskBroadcast(
  raw: Record<string, unknown>,
  rxNow: number
): {
  occupant: LibraryOccupant | null;
  standAvatar?: RemoteAvatarState;
  userId: string;
  deskIndex: number | null;
  sentAt: number;
  seq: number;
} | null {
  const userId = typeof raw.userId === 'string' ? raw.userId : '';
  if (!userId) return null;

  const sentAt = Number.isFinite(Number(raw.sentAt)) ? Number(raw.sentAt) : rxNow;
  const seq = Number.isFinite(Number(raw.seq)) ? Number(raw.seq) : 0;
  const deskRaw = raw.deskIndex;
  if (deskRaw === null || deskRaw === undefined) {
    let standAvatar: RemoteAvatarState | undefined;
    if (raw.standAvatar && typeof raw.standAvatar === 'object') {
      const parsedStand = sanitizeAvatarState(
        {
          ...(raw.standAvatar as Record<string, unknown>),
          userId,
          deskIndex: null,
          isMoving: false,
          ts: sentAt,
        },
        rxNow
      );
      if (parsedStand) {
        const { senderTs: _senderTs, ...avatarOnly } = parsedStand;
        standAvatar = avatarOnly;
      }
    }
    return { occupant: null, standAvatar, userId, deskIndex: null, sentAt, seq };
  }

  const deskIndex = Number(deskRaw);
  if (!Number.isInteger(deskIndex) || deskIndex < 0 || deskIndex >= MAX_LIBRARY_DESKS) {
    return null;
  }

  const shareDisplayName = raw.shareDisplayName !== false;
  const shareProfileDetails = Boolean(raw.shareProfileDetails);
  const shareLiveStatus = Boolean(raw.shareLiveStatus);
  const shareStudyTimer = raw.shareStudyTimer !== false;
  const shareWeeklyStats = Boolean(raw.shareWeeklyStats ?? raw.shareStudyStats);
  const shareMonthlyStats = Boolean(raw.shareMonthlyStats ?? raw.shareStudyStats);
  const shareAnyStats = Boolean(raw.shareStudyStats || shareWeeklyStats || shareMonthlyStats);

  const accumulatedMs = Number.isFinite(Number(raw.accumulatedMs))
    ? Math.max(0, Number(raw.accumulatedMs))
    : 0;
  const elapsedMs = Number.isFinite(Number(raw.elapsedMs))
    ? Math.max(0, Number(raw.elapsedMs))
    : accumulatedMs;
  const isRunningTimer = Boolean(raw.isRunningTimer) && shareStudyTimer;

  // Anchor running timers to receiver clock using elapsedMs at transmission so remote timers match regardless of device clock skew.
  const baseAccumulatedMs = shareStudyTimer
    ? isRunningTimer
      ? accumulatedMs
      : elapsedMs
    : 0;
  const localResumeAt =
    shareStudyTimer && isRunningTimer
      ? rxNow - Math.max(0, elapsedMs - accumulatedMs)
      : null;

  return {
    userId,
    deskIndex,
    sentAt,
    seq,
    occupant: {
      userId,
      displayName: shareDisplayName ? String(raw.displayName || 'Student').slice(0, 48) : 'Anonymous Student',
      avatarColor: shareDisplayName ? sanitizeColor(raw.avatarColor) : '#64748b',
      avatarAppearance: shareDisplayName
        ? sanitizeCharacterAppearance(raw.avatarAppearance)
        : { ...DEFAULT_CHARACTER_APPEARANCE },
      deskIndex,
      studyMode: sanitizeStudyMode(raw.studyMode),
      subject: String(raw.subject || '').slice(0, 120),
      topic: String(raw.topic || '').slice(0, 160),
      className: shareProfileDetails ? String(raw.className || '').slice(0, 80) : '',
      academicYear: shareProfileDetails ? String(raw.academicYear || '').slice(0, 40) : '',
      institutionName: shareProfileDetails ? String(raw.institutionName || '').slice(0, 120) : '',
      courseName: shareProfileDetails ? String(raw.courseName || '').slice(0, 120) : '',
      profileBio: shareProfileDetails ? String(raw.profileBio || '').slice(0, 240) : '',
      shareDisplayName,
      shareProfileDetails,
      shareLiveStatus,
      shareStudyTimer,
      shareStudyStats: shareAnyStats,
      shareWeeklyStats,
      shareMonthlyStats,
      shareSubjectBreakdown: shareAnyStats && Boolean(raw.shareSubjectBreakdown),
      shareTopicBreakdown: shareAnyStats && Boolean(raw.shareTopicBreakdown ?? raw.shareSubjectBreakdown),
      isStudying: shareLiveStatus && Boolean(raw.isStudying),
      isPaused: shareLiveStatus && Boolean(raw.isPaused),
      accumulatedMs: baseAccumulatedMs,
      lastResumeAt: localResumeAt,
      joinedAt: rxNow,
      lastHeartbeat: rxNow,
      isSelf: false,
      isDemo: false,
    },
  };
}

export class LibraryPresenceClient {
  private channel: RealtimeChannel | null = null;
  private dbChannel: RealtimeChannel | null = null;
  private stopHeartbeatTimer: (() => void) | null = null;
  private stopKeepaliveTimer: (() => void) | null = null;
  private stopRefreshTimer: (() => void) | null = null;
  private stopPruneTimer: (() => void) | null = null;
  private reconnectTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private followUpSyncTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private currentPayload: Omit<LibraryOccupant, 'isSelf' | 'isDemo'> | null = null;
  private activeUserId: string | null = null;
  private onUpdate: ((occupants: LibraryOccupant[]) => void) | null = null;
  private onAvatarsUpdate: ((avatars: RemoteAvatarState[]) => void) | null = null;
  private onStatusChange: ((status: 'connected' | 'disconnected' | 'error') => void) | null = null;
  private onLeaseLost: (() => void) | null = null;

  private isSubscribed = false;
  private hasTrackedPresence = false;
  private channelGeneration = 0;
  private reconnectAttempt = 0;
  private lastHealthTickAt = 0;
  private pendingSleepDurationMs = 0;
  private lastAuthCheckAt = 0;
  private resumeGraceUntil = 0;
  private activeResumePromise: Promise<void> | null = null;
  private pendingResume = false;
  private lastResumeCoalesceAt = 0;
  private lastMoveBroadcastAt = 0;
  private lastSyncReplyByRequester = new Map<string, number>();
  private broadcastSeq = 0;
  private lastPresenceState: Omit<AvatarBroadcastPayload, 'ts'> | null = null;
  private remoteAvatars = new Map<string, RemoteAvatarState>();
  private remoteAvatarMoveTs = new Map<string, number>();
  private remoteAvatarDeskTs = new Map<string, number>();
  private remotePresenceIds = new Set<string>();
  private dbOccupants = new Map<string, LibraryOccupant>();
  private liveDeskOverrides = new Map<
    string,
    { occupant: LibraryOccupant | null; sentAt: number; seq: number; receivedAt: number }
  >();
  private activeReservePromise: Promise<void> | null = null;
  private leaseRenewalPromise: Promise<boolean> | null = null;
  private pendingLeaseSync = false;
  private isLeavingDesk = false;
  private suppressSelfRehydrate = false;
  private seatActionEpoch = 0;
  private fetchSeq = 0;
  private lastOccupants: LibraryOccupant[] = [];
  private skewedResumeAnchors = new Map<string, { rawResumeAt: number; effectiveResumeAt: number }>();

  hasActiveReservation(): boolean {
    return this.currentPayload !== null;
  }

  private isNewerDeskSignal(userId: string, sentAt: number, seq: number): boolean {
    const existing = this.liveDeskOverrides.get(userId);
    if (!existing) return true;
    if (sentAt !== existing.sentAt) return sentAt > existing.sentAt;
    return seq >= existing.seq;
  }

  private buildMergedOccupants(now = Date.now()): LibraryOccupant[] {
    const merged = new Map<string, LibraryOccupant>(this.dbOccupants);
    const overriddenDesks = new Set<number>();

    for (const [uid, override] of Array.from(this.liveDeskOverrides.entries())) {
      if (uid === this.activeUserId) {
        this.liveDeskOverrides.delete(uid);
        continue;
      }

      const hasDbRow = this.dbOccupants.has(uid);
      const isOnlineInPresence = this.remotePresenceIds.has(uid) || this.remoteAvatars.has(uid);
      const ageMs = now - override.receivedAt;

      if (override.occupant === null) {
        if (!hasDbRow && ageMs > 4_000) {
          this.liveDeskOverrides.delete(uid);
          continue;
        }
        if (ageMs > STALE_OVERRIDE_MS && !isOnlineInPresence) {
          this.liveDeskOverrides.delete(uid);
          continue;
        }
        merged.delete(uid);
        continue;
      }

      const dbRow = this.dbOccupants.get(uid);
      if (!hasDbRow && ageMs > STALE_OVERRIDE_MS && !isOnlineInPresence) {
        this.liveDeskOverrides.delete(uid);
        continue;
      }
      if (dbRow && dbRow.deskIndex !== override.occupant.deskIndex && ageMs > 15_000) {
        // Long-expired broadcast override should yield to authoritative DB seat if they differ.
        this.liveDeskOverrides.delete(uid);
        continue;
      }

      overriddenDesks.add(override.occupant.deskIndex);
      merged.set(uid, override.occupant);
    }

    // Remove any stale DB-only occupant colliding on a desk just claimed by a live broadcast.
    for (const [uid, occ] of Array.from(merged.entries())) {
      if (
        uid !== this.activeUserId &&
        !this.liveDeskOverrides.has(uid) &&
        overriddenDesks.has(occ.deskIndex)
      ) {
        merged.delete(uid);
      }
    }

    const result = Array.from(merged.values());
    this.lastOccupants = result;
    return result;
  }

  private emitMergedOccupants(): LibraryOccupant[] {
    const occupants = this.buildMergedOccupants();
    this.onUpdate?.(occupants);
    return occupants;
  }

  private canBroadcast(): boolean {
    if (!this.channel || !this.activeUserId) return false;
    return this.isSubscribed || typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  private clearRemoteAvatar(uid: string): boolean {
    this.remoteAvatarMoveTs.delete(uid);
    this.remoteAvatarDeskTs.delete(uid);
    return this.remoteAvatars.delete(uid);
  }

  private broadcastDeskState(
    deskIndex: number | null,
    payloadOverride?: Omit<LibraryOccupant, 'isSelf' | 'isDemo'>,
    standAvatar?: StandAvatarSnapshot
  ): void {
    if (!this.canBroadcast() || !this.channel || !this.activeUserId) return;
    const txNow = Date.now();
    this.broadcastSeq += 1;
    const seq = this.broadcastSeq;

    if (deskIndex === null || !payloadOverride) {
      void this.channel.send({
        type: 'broadcast',
        event: 'desk_state',
        payload: {
          userId: this.activeUserId,
          deskIndex: null,
          sentAt: txNow,
          seq,
          ...(standAvatar ? { standAvatar } : {}),
        } satisfies Partial<DeskBroadcastPayload> & { userId: string; deskIndex: null; sentAt: number; seq: number },
      });
      return;
    }

    const shareName = payloadOverride.shareDisplayName;
    const shareDetails = payloadOverride.shareProfileDetails;
    const shareLive = payloadOverride.shareLiveStatus;
    const shareTimer = payloadOverride.shareStudyTimer;
    const isRunningTimer =
      shareTimer &&
      payloadOverride.lastResumeAt !== null &&
      (payloadOverride.isStudying || !shareLive);
    const elapsedMs = shareTimer ? computeOccupantDuration(payloadOverride, txNow) : 0;

    const payload: DeskBroadcastPayload = {
      userId: this.activeUserId,
      deskIndex,
      displayName: shareName ? payloadOverride.displayName : 'Anonymous Student',
      avatarColor: shareName ? payloadOverride.avatarColor : '#64748b',
      avatarAppearance: shareName
        ? payloadOverride.avatarAppearance
        : { ...DEFAULT_CHARACTER_APPEARANCE },
      studyMode: payloadOverride.studyMode,
      subject: payloadOverride.subject,
      topic: payloadOverride.topic,
      className: shareDetails ? payloadOverride.className : '',
      academicYear: shareDetails ? payloadOverride.academicYear : '',
      institutionName: shareDetails ? payloadOverride.institutionName : '',
      courseName: shareDetails ? payloadOverride.courseName : '',
      profileBio: shareDetails ? payloadOverride.profileBio : '',
      shareDisplayName: shareName,
      shareProfileDetails: shareDetails,
      shareLiveStatus: shareLive,
      shareStudyTimer: shareTimer,
      shareStudyStats: payloadOverride.shareStudyStats,
      shareWeeklyStats: payloadOverride.shareWeeklyStats,
      shareMonthlyStats: payloadOverride.shareMonthlyStats,
      shareSubjectBreakdown: payloadOverride.shareSubjectBreakdown,
      shareTopicBreakdown: payloadOverride.shareTopicBreakdown,
      isStudying: shareLive && payloadOverride.isStudying,
      isPaused: shareLive && payloadOverride.isPaused,
      accumulatedMs: shareTimer ? payloadOverride.accumulatedMs : 0,
      elapsedMs,
      isRunningTimer,
      sentAt: txNow,
      seq,
    };

    void this.channel.send({
      type: 'broadcast',
      event: 'desk_state',
      payload,
    });
  }

  private respondToRoomSyncRequest(requesterId?: string): void {
    if (!this.channel || !this.isSubscribed || !this.activeUserId) return;
    const now = Date.now();
    const key = requesterId || '*';
    const lastReply = this.lastSyncReplyByRequester.get(key) ?? 0;
    if (now - lastReply < SYNC_REPLY_THROTTLE_MS) return;
    this.lastSyncReplyByRequester.set(key, now);

    if (this.currentPayload) {
      this.broadcastDeskState(this.currentPayload.deskIndex, this.currentPayload);
    }
    if (this.lastPresenceState) {
      const presenceSnapshot = { ...this.lastPresenceState, ts: now };
      void this.channel.track(presenceSnapshot);
      void this.channel.send({
        type: 'broadcast',
        event: 'avatar_move',
        payload: presenceSnapshot,
      });
    }
  }

  async fetchActiveDesks(): Promise<LibraryOccupant[]> {
    if (!supabase || !this.activeUserId) return [];
    const requestUserId = this.activeUserId;
    const startedSeatEpoch = this.seatActionEpoch;
    const seq = ++this.fetchSeq;
    const fetchStartedAt = Date.now();
    const { data, error } = await supabase
      .from('library_desks')
      .select('*')
      .gt('expires_at', new Date().toISOString());

    if (error) {
      if (this.activeUserId === requestUserId && seq === this.fetchSeq) {
        this.onStatusChange?.('error');
      }
      return this.activeUserId === requestUserId ? this.lastOccupants : [];
    }

    if (this.activeUserId !== requestUserId) return [];
    // Discard slower out-of-order responses so older snapshots cannot rewind timers or seats.
    if (seq !== this.fetchSeq) return this.lastOccupants;

    const fetchNow = Date.now();
    const activeRemoteResumeIds = new Set<string>();
    const rows = (Array.isArray(data) ? data : []) as DeskRow[];
    const hasRawSelfRow = rows.some((row) => row?.user_id === requestUserId);
    const ignoreStaleSelfRow =
      this.isLeavingDesk ||
      this.seatActionEpoch !== startedSeatEpoch ||
      (!this.currentPayload && this.suppressSelfRehydrate);

    if (
      this.suppressSelfRehydrate &&
      !this.isLeavingDesk &&
      this.seatActionEpoch === startedSeatEpoch &&
      !hasRawSelfRow
    ) {
      // Postgres cleanly confirmed our seat row is gone after standing up.
      this.suppressSelfRehydrate = false;
    }

    const occupants = rows
      .filter(
        (row) =>
          Boolean(row && typeof row.user_id === 'string' && row.user_id.length > 0) &&
          Number.isInteger(row.desk_index) &&
          row.desk_index >= 0 &&
          row.desk_index < MAX_LIBRARY_DESKS &&
          !(ignoreStaleSelfRow && row.user_id === requestUserId)
      )
      .map((row) => {
        const joinedAt = new Date(row.joined_at).getTime();
        const updatedAt = new Date(row.updated_at).getTime();
        const rawResumeAt = row.last_resume_at === null ? null : Number(row.last_resume_at);
        let effectiveResumeAt =
          rawResumeAt !== null && Number.isFinite(rawResumeAt) ? rawResumeAt : null;
        const shareLiveStatus = Boolean(row.share_live_status);
        const shareStudyTimer = row.share_study_timer ?? true;
        const isStudying = Boolean(row.is_studying);
        const isSelf = row.user_id === requestUserId;

        if (!isSelf) {
          const isRunningTimer = effectiveResumeAt !== null && (isStudying || !shareLiveStatus);
          if (isRunningTimer && effectiveResumeAt !== null) {
            activeRemoteResumeIds.add(row.user_id);
            const prevAnchor = this.skewedResumeAnchors.get(row.user_id);
            if (prevAnchor && prevAnchor.rawResumeAt === effectiveResumeAt) {
              effectiveResumeAt = prevAnchor.effectiveResumeAt;
            } else if (effectiveResumeAt > fetchNow) {
              // Remote clock is ahead of the viewer's clock: anchor at first observation
              // time so the timer ticks upward smoothly instead of freezing until catch-up.
              this.skewedResumeAnchors.set(row.user_id, {
                rawResumeAt: effectiveResumeAt,
                effectiveResumeAt: fetchNow,
              });
              effectiveResumeAt = fetchNow;
            } else {
              this.skewedResumeAnchors.delete(row.user_id);
            }
          }
        }

        const shareWeekly = Boolean(row.share_weekly_stats ?? row.share_study_stats);
        const shareMonthly = Boolean(row.share_monthly_stats ?? row.share_study_stats);
        const shareAnyStats = Boolean(row.share_study_stats || shareWeekly || shareMonthly);
        return {
          userId: row.user_id,
          displayName: String(row.display_name || 'Student').slice(0, 48),
          avatarColor: sanitizeColor(row.avatar_color),
          avatarAppearance: sanitizeCharacterAppearance(row.avatar_appearance),
          deskIndex: row.desk_index,
          studyMode: sanitizeStudyMode(row.study_mode),
          subject: String(row.subject || '').slice(0, 120),
          topic: String(row.topic || '').slice(0, 160),
          className: String(row.class_name || '').slice(0, 80),
          academicYear: String(row.academic_year || '').slice(0, 40),
          institutionName: String(row.institution_name || '').slice(0, 120),
          courseName: String(row.course_name || '').slice(0, 120),
          profileBio: String(row.profile_bio || '').slice(0, 240),
          shareDisplayName: row.share_display_name ?? true,
          shareProfileDetails: Boolean(row.share_profile_details),
          shareLiveStatus,
          shareStudyTimer,
          shareStudyStats: shareAnyStats,
          shareWeeklyStats: shareWeekly,
          shareMonthlyStats: shareMonthly,
          shareSubjectBreakdown: Boolean(row.share_subject_breakdown),
          shareTopicBreakdown: Boolean(row.share_topic_breakdown ?? row.share_subject_breakdown),
          isStudying,
          isPaused: Boolean(row.is_paused),
          accumulatedMs: Number.isFinite(Number(row.accumulated_ms))
            ? Math.max(0, Number(row.accumulated_ms))
            : 0,
          lastResumeAt: effectiveResumeAt,
          joinedAt: Number.isFinite(joinedAt) ? joinedAt : fetchNow,
          lastHeartbeat: Number.isFinite(updatedAt) ? updatedAt : fetchNow,
          isSelf,
          isDemo: false,
        };
      });

    for (const uid of Array.from(this.skewedResumeAnchors.keys())) {
      if (!activeRemoteResumeIds.has(uid)) {
        this.skewedResumeAnchors.delete(uid);
      }
    }

    const prevDbOccupants = this.dbOccupants;
    this.dbOccupants = new Map(occupants.map((occ) => [occ.userId, occ]));

    let releasedAvatarChanged = false;
    for (const [uid, prevOcc] of prevDbOccupants.entries()) {
      if (uid === requestUserId || this.dbOccupants.has(uid)) continue;
      if (!this.remotePresenceIds.has(uid)) continue;
      const override = this.liveDeskOverrides.get(uid);
      if (override && override.occupant !== null) continue;
      const existingAvatar = this.remoteAvatars.get(uid);
      const prevDeskTs = this.remoteAvatarDeskTs.get(uid) ?? -1;
      if (existingAvatar && existingAvatar.deskIndex === prevOcc.deskIndex && prevDeskTs < fetchStartedAt) {
        this.remoteAvatars.set(uid, {
          ...existingAvatar,
          deskIndex: null,
          isStudying: false,
          isPaused: false,
          updatedAt: fetchNow,
        });
        releasedAvatarChanged = true;
      }
    }

    const mergedOccupants = this.buildMergedOccupants(fetchNow);
    const ownRow = occupants.find((occ) => occ.isSelf);
    if (ownRow && !this.currentPayload && !this.isLeavingDesk && !this.suppressSelfRehydrate) {
      // Hydrate local reservation state when returning/reloading into an already-occupied seat
      // so subsequent timer start/pause updates and heartbeat renewals sync normally.
      const { isSelf: _isSelf, isDemo: _isDemo, ...hydrated } = ownRow;
      this.currentPayload = hydrated;
    }
    if (
      this.currentPayload &&
      !ownRow &&
      !this.leaseRenewalPromise &&
      !this.activeReservePromise &&
      !this.isLeavingDesk
    ) {
      // Background tab throttling or an expired lease should attempt transparent
      // renewal/reacquisition rather than treating the seat as lost.
      void this.renewCurrentLease();
    }
    if (releasedAvatarChanged) this.emitAvatars();
    this.onUpdate?.(mergedOccupants);
    return mergedOccupants;
  }

  private emitAvatars(): void {
    this.onAvatarsUpdate?.(Array.from(this.remoteAvatars.values()));
  }

  private pruneStaleAvatars(now = Date.now()): void {
    // Detect browser sleep/freeze before pruning so long-idle tabs grant peers a sync grace window.
    if (this.lastHealthTickAt > 0 && now - this.lastHealthTickAt > SLEEP_JUMP_THRESHOLD_MS) {
      this.pendingSleepDurationMs = Math.max(this.pendingSleepDurationMs, now - this.lastHealthTickAt);
      this.lastHealthTickAt = now;
      this.resumeGraceUntil = Math.max(this.resumeGraceUntil, now + RESUME_GRACE_MS);
      void this.refreshAfterResume();
    }

    for (const [requesterKey, replyTs] of Array.from(this.lastSyncReplyByRequester.entries())) {
      if (now - replyTs > SYNC_REPLY_TTL_MS) {
        this.lastSyncReplyByRequester.delete(requesterKey);
      }
    }

    if (now >= this.resumeGraceUntil) {
      let avatarsChanged = false;
      for (const [uid, avatar] of this.remoteAvatars.entries()) {
        const staleLimit = this.remotePresenceIds.has(uid)
          ? PRESENCE_BACKED_STALE_AVATAR_MS
          : STALE_AVATAR_MS;
        if (now - avatar.updatedAt > staleLimit) {
          if (this.clearRemoteAvatar(uid)) avatarsChanged = true;
        }
      }
      if (avatarsChanged) this.emitAvatars();
    }

    const prevOverrideCount = this.liveDeskOverrides.size;
    if (prevOverrideCount > 0) {
      const prevMerged = this.lastOccupants;
      const nextMerged = this.buildMergedOccupants(now);
      if (
        this.liveDeskOverrides.size !== prevOverrideCount ||
        nextMerged.length !== prevMerged.length
      ) {
        this.onUpdate?.(nextMerged);
      }
    }
  }

  private syncAvatarsFromPresence(): void {
    if (!this.channel || !this.activeUserId) return;
    const state = this.channel.presenceState<Record<string, unknown>>();
    const now = Date.now();
    const seenIds = new Set<string>();
    const previousPresenceIds = this.remotePresenceIds;
    let occupantsChanged = false;

    for (const key of Object.keys(state)) {
      const entries = state[key];
      if (!Array.isArray(entries) || entries.length === 0) continue;
      const latest = entries[entries.length - 1];
      const parsedWithTs = sanitizeAvatarState(latest, now);
      if (!parsedWithTs || parsedWithTs.userId === this.activeUserId) continue;
      const { senderTs, ...parsed } = parsedWithTs;
      seenIds.add(parsed.userId);
      const existing = this.remoteAvatars.get(parsed.userId);
      const prevMoveTs = this.remoteAvatarMoveTs.get(parsed.userId);
      const prevDeskTs = this.remoteAvatarDeskTs.get(parsed.userId);
      const keepFresherMove = existing !== undefined && prevMoveTs !== undefined && prevMoveTs > senderTs;
      const keepFresherDesk = existing !== undefined && prevDeskTs !== undefined && prevDeskTs > senderTs;

      if (!keepFresherMove) this.remoteAvatarMoveTs.set(parsed.userId, senderTs);
      if (!keepFresherDesk) this.remoteAvatarDeskTs.set(parsed.userId, senderTs);

      if (existing) {
        this.remoteAvatars.set(parsed.userId, {
          userId: parsed.userId,
          displayName: keepFresherDesk ? existing.displayName : parsed.displayName,
          avatarColor: keepFresherDesk ? existing.avatarColor : parsed.avatarColor,
          avatarAppearance: keepFresherDesk ? existing.avatarAppearance : parsed.avatarAppearance,
          x: keepFresherMove ? existing.x : parsed.x,
          z: keepFresherMove ? existing.z : parsed.z,
          rotationY: keepFresherMove ? existing.rotationY : parsed.rotationY,
          isMoving: keepFresherMove ? existing.isMoving : parsed.isMoving,
          deskIndex: keepFresherDesk ? existing.deskIndex : parsed.deskIndex,
          studyMode: keepFresherDesk ? existing.studyMode : parsed.studyMode,
          isStudying: keepFresherDesk ? existing.isStudying : parsed.isStudying,
          isPaused: keepFresherDesk ? existing.isPaused : parsed.isPaused,
          updatedAt: now,
        });
      } else {
        this.remoteAvatars.set(parsed.userId, parsed);
      }

      if (!keepFresherDesk && parsed.deskIndex === null && parsed.isMoving) {
        const override = this.liveDeskOverrides.get(parsed.userId);
        const shouldClearSeat =
          (!override || senderTs > override.sentAt) &&
          (this.dbOccupants.has(parsed.userId) || (override !== undefined && override.occupant !== null));
        if (shouldClearSeat) {
          this.liveDeskOverrides.set(parsed.userId, {
            occupant: null,
            sentAt: senderTs,
            seq: 0,
            receivedAt: now,
          });
          occupantsChanged = true;
        }
      }
    }

    for (const uid of Array.from(this.remoteAvatars.keys())) {
      if (!seenIds.has(uid)) {
        const avatar = this.remoteAvatars.get(uid);
        const droppedFromPresence = previousPresenceIds.has(uid);
        if (droppedFromPresence && (!avatar || now - avatar.updatedAt > 1_500)) {
          this.clearRemoteAvatar(uid);
        }
      }
    }
    this.remotePresenceIds = seenIds;

    this.emitAvatars();
    if (occupantsChanged) this.emitMergedOccupants();
  }

  private getRealtimeClient(): {
    isConnected?: () => boolean;
    connect?: () => void;
    setAuth?: (token?: string | null) => Promise<void> | void;
  } | null {
    if (!supabase) return null;
    const client = (supabase as unknown as {
      realtime?: {
        isConnected?: () => boolean;
        connect?: () => void;
        setAuth?: (token?: string | null) => Promise<void> | void;
      };
    }).realtime;
    return client ?? null;
  }

  private getAuthClient(): {
    getSession?: () => Promise<{ data?: { session?: { access_token?: string; expires_at?: number } | null } }>;
    refreshSession?: () => Promise<{ data?: { session?: { access_token?: string; expires_at?: number } | null } }>;
  } | null {
    if (!supabase) return null;
    const auth = (supabase as unknown as {
      auth?: {
        getSession?: () => Promise<{ data?: { session?: { access_token?: string; expires_at?: number } | null } }>;
        refreshSession?: () => Promise<{ data?: { session?: { access_token?: string; expires_at?: number } | null } }>;
      };
    }).auth;
    return auth ?? null;
  }

  private async ensureFreshAuth(forceRefresh = false): Promise<void> {
    const auth = this.getAuthClient();
    const realtime = this.getRealtimeClient();
    if (!auth && !realtime) return;

    const now = Date.now();
    this.lastAuthCheckAt = now;
    try {
      let accessToken: string | undefined;
      if (auth?.getSession) {
        const res = await auth.getSession();
        let session = res?.data?.session ?? null;
        const expiresAtMs =
          typeof session?.expires_at === 'number' ? session.expires_at * 1000 : null;
        const nearExpiry = expiresAtMs !== null && expiresAtMs - now < 90_000;
        if (auth.refreshSession && (forceRefresh || nearExpiry || (session === null && forceRefresh))) {
          const refreshed = await auth.refreshSession();
          if (refreshed?.data?.session) {
            session = refreshed.data.session;
          }
        }
        accessToken = session?.access_token;
      } else if (forceRefresh && auth?.refreshSession) {
        const refreshed = await auth.refreshSession();
        accessToken = refreshed?.data?.session?.access_token;
      }

      if (realtime?.setAuth) {
        await realtime.setAuth(accessToken ?? null);
      }
    } catch {
      // Keep running with existing session/token on transient refresh errors
    }
  }

  private clearRecoveryTimers(): void {
    if (this.reconnectTimer !== null) {
      globalThis.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.followUpSyncTimer !== null) {
      globalThis.clearTimeout(this.followUpSyncTimer);
      this.followUpSyncTimer = null;
    }
  }

  private async teardownChannels(waitForUnsubscribe: boolean): Promise<void> {
    const prevChannel = this.channel;
    const prevDbChannel = this.dbChannel;
    this.channel = null;
    this.dbChannel = null;
    this.isSubscribed = false;
    this.hasTrackedPresence = false;

    const cleanupOne = async (ch: RealtimeChannel | null) => {
      if (!ch || !supabase) return;
      const maybeTeardown = (ch as unknown as { teardown?: () => void }).teardown;
      try {
        const removePromise = Promise.resolve(supabase.removeChannel(ch));
        if (waitForUnsubscribe) {
          const status = await Promise.race([
            removePromise,
            new Promise<string>((resolve) => globalThis.setTimeout(() => resolve('timeout'), 800)),
          ]);
          if (status !== 'ok') {
            maybeTeardown?.call(ch);
          }
        } else {
          void removePromise.catch(() => undefined);
        }
      } catch {
        maybeTeardown?.call(ch);
      }
    };

    if (waitForUnsubscribe) {
      await Promise.all([cleanupOne(prevChannel), cleanupOne(prevDbChannel)]);
    } else {
      void cleanupOne(prevChannel);
      void cleanupOne(prevDbChannel);
    }
  }

  private scheduleFollowUpSync(delayMs = 1_200): void {
    if (this.followUpSyncTimer !== null) {
      globalThis.clearTimeout(this.followUpSyncTimer);
    }
    const targetUserId = this.activeUserId;
    const targetGen = this.channelGeneration;
    this.followUpSyncTimer = globalThis.setTimeout(() => {
      this.followUpSyncTimer = null;
      if (
        !this.activeUserId ||
        this.activeUserId !== targetUserId ||
        this.channelGeneration !== targetGen ||
        !this.channel ||
        !this.isSubscribed
      ) {
        return;
      }
      if (this.currentPayload) {
        this.broadcastDeskState(this.currentPayload.deskIndex, this.currentPayload);
      }
      if (this.lastPresenceState) {
        const snapshot = { ...this.lastPresenceState, ts: Date.now() };
        void this.channel.send({
          type: 'broadcast',
          event: 'avatar_move',
          payload: snapshot,
        });
      }
      void this.channel.send({
        type: 'broadcast',
        event: 'room_sync_request',
        payload: { requesterId: this.activeUserId, ts: Date.now() },
      });
    }, delayMs);
  }

  private scheduleChannelRecovery(delayMs?: number): void {
    if (!this.activeUserId || !supabase || this.reconnectTimer !== null) return;
    const backoff = delayMs ?? Math.min(10_000, 1_500 * Math.pow(2, this.reconnectAttempt));
    const expectedUserId = this.activeUserId;
    const expectedGen = this.channelGeneration;
    this.reconnectTimer = globalThis.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.activeUserId !== expectedUserId || this.channelGeneration !== expectedGen) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.reconnectAttempt = Math.min(4, this.reconnectAttempt + 1);
        this.scheduleChannelRecovery();
        return;
      }
      this.reconnectAttempt = Math.min(4, this.reconnectAttempt + 1);
      void this.recoverRealtimeChannels();
    }, backoff);
  }

  private async recoverRealtimeChannels(skipAuthRefresh = false): Promise<void> {
    if (!this.activeUserId || !supabase) return;
    const expectedUserId = this.activeUserId;
    this.clearRecoveryTimers();
    this.resumeGraceUntil = Math.max(this.resumeGraceUntil, Date.now() + RESUME_GRACE_MS);

    if (!skipAuthRefresh) {
      await this.ensureFreshAuth(true);
      if (this.activeUserId !== expectedUserId) return;
    }

    const realtime = this.getRealtimeClient();
    if (realtime?.connect && realtime.isConnected?.() === false) {
      try {
        realtime.connect();
      } catch {
        // Channel subscribe below will trigger connect/recovery retry if needed
      }
    }

    await this.teardownChannels(true);
    if (this.activeUserId !== expectedUserId) return;

    this.bindAndSubscribeChannels(expectedUserId);
  }

  private bindAndSubscribeChannels(userId: string): void {
    if (!supabase || this.activeUserId !== userId) return;
    const generation = ++this.channelGeneration;

    const channel = supabase.channel('studyhub-library-room-v1', {
      config: {
        private: false,
        presence: { key: userId },
        broadcast: { self: false },
      },
    });
    this.channel = channel;

    const dbChannel = supabase.channel('studyhub-library-desks-db-v1');
    this.dbChannel = dbChannel;
    dbChannel
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'library_desks' },
        () => {
          if (generation !== this.channelGeneration || this.activeUserId !== userId) return;
          void this.fetchActiveDesks();
        }
      )
      .subscribe();

    let hasSubscribedOnce = false;
    channel
      .on('presence', { event: 'sync' }, () => {
        if (generation !== this.channelGeneration || this.activeUserId !== userId) return;
        this.syncAvatarsFromPresence();
      })
      .on('presence', { event: 'leave' }, ({ key, currentPresences, leftPresences }) => {
        if (generation !== this.channelGeneration || this.activeUserId !== userId) return;
        if (!Array.isArray(leftPresences)) return;
        // Phoenix Presence emits `leave` for the old phx_ref on every `track()` state update;
        // only remove the avatar when no active presences remain for that user.
        if (Array.isArray(currentPresences) && currentPresences.length > 0) return;
        let changed = false;
        for (const left of leftPresences) {
          const uid =
            typeof left?.userId === 'string'
              ? left.userId
              : typeof key === 'string' && key && leftPresences.length === 1
              ? key
              : null;
          if (!uid) continue;
          this.remotePresenceIds.delete(uid);
          if (this.clearRemoteAvatar(uid)) changed = true;
        }
        if (changed) this.emitAvatars();
      })
      .on('broadcast', { event: 'avatar_move' }, ({ payload }) => {
        if (generation !== this.channelGeneration) return;
        if (!payload || typeof payload !== 'object' || !this.activeUserId) return;
        const rxNow = Date.now();
        const parsedWithTs = sanitizeAvatarState(payload as Record<string, unknown>, rxNow);
        if (!parsedWithTs || parsedWithTs.userId === this.activeUserId) return;
        const { senderTs, ...parsed } = parsedWithTs;
        const prevMoveTs = this.remoteAvatarMoveTs.get(parsed.userId);
        if (prevMoveTs !== undefined && prevMoveTs > senderTs) return;

        this.remoteAvatarMoveTs.set(parsed.userId, senderTs);
        const existing = this.remoteAvatars.get(parsed.userId);
        const prevDeskTs = this.remoteAvatarDeskTs.get(parsed.userId);
        const keepFresherDesk = existing !== undefined && prevDeskTs !== undefined && prevDeskTs > senderTs;
        if (keepFresherDesk && existing) {
          this.remoteAvatars.set(parsed.userId, {
            ...existing,
            x: parsed.x,
            z: parsed.z,
            rotationY: parsed.rotationY,
            isMoving: parsed.isMoving,
            doorOpen: parsed.doorOpen,
            updatedAt: rxNow,
          });
        } else {
          this.remoteAvatarDeskTs.set(parsed.userId, senderTs);
          this.remoteAvatars.set(parsed.userId, parsed);
        }
        this.emitAvatars();

        if (!keepFresherDesk && parsed.deskIndex === null) {
          const override = this.liveDeskOverrides.get(parsed.userId);
          const shouldClearSeat =
            (!override || senderTs > override.sentAt) &&
            (this.dbOccupants.has(parsed.userId) || (override !== undefined && override.occupant !== null));
          if (shouldClearSeat) {
            this.liveDeskOverrides.set(parsed.userId, {
              occupant: null,
              sentAt: senderTs,
              seq: 0,
              receivedAt: rxNow,
            });
            this.emitMergedOccupants();
          }
        }
      })
      .on('broadcast', { event: 'desk_state' }, ({ payload }) => {
        if (generation !== this.channelGeneration) return;
        if (!payload || typeof payload !== 'object' || !this.activeUserId) return;
        const rxNow = Date.now();
        const parsed = sanitizeDeskBroadcast(payload as Record<string, unknown>, rxNow);
        if (!parsed || parsed.userId === this.activeUserId) return;
        if (!this.isNewerDeskSignal(parsed.userId, parsed.sentAt, parsed.seq)) return;

        this.liveDeskOverrides.set(parsed.userId, {
          occupant: parsed.occupant,
          sentAt: parsed.sentAt,
          seq: parsed.seq,
          receivedAt: rxNow,
        });

        const existingAvatar = this.remoteAvatars.get(parsed.userId);
        const prevDeskTs = this.remoteAvatarDeskTs.get(parsed.userId) ?? -1;
        if (parsed.sentAt >= prevDeskTs) {
          this.remoteAvatarDeskTs.set(parsed.userId, parsed.sentAt);
          if (parsed.occupant && existingAvatar) {
            this.remoteAvatars.set(parsed.userId, {
              ...existingAvatar,
              displayName: parsed.occupant.displayName,
              avatarColor: parsed.occupant.avatarColor,
              avatarAppearance: parsed.occupant.avatarAppearance,
              deskIndex: parsed.occupant.deskIndex,
              studyMode: parsed.occupant.studyMode,
              isStudying: parsed.occupant.isStudying,
              isPaused: parsed.occupant.isPaused,
              updatedAt: rxNow,
            });
            this.emitAvatars();
          } else if (parsed.occupant === null && parsed.standAvatar) {
            const prevMoveTs = this.remoteAvatarMoveTs.get(parsed.userId) ?? -1;
            const useStandCoords = !existingAvatar || parsed.sentAt >= prevMoveTs;
            this.remoteAvatars.set(parsed.userId, {
              ...parsed.standAvatar,
              x: useStandCoords ? parsed.standAvatar.x : existingAvatar.x,
              z: useStandCoords ? parsed.standAvatar.z : existingAvatar.z,
              rotationY: useStandCoords ? parsed.standAvatar.rotationY : existingAvatar.rotationY,
              isMoving: useStandCoords ? false : existingAvatar.isMoving,
              deskIndex: null,
              updatedAt: rxNow,
            });
            this.emitAvatars();
          } else if (parsed.occupant === null && existingAvatar) {
            this.remoteAvatars.set(parsed.userId, {
              ...existingAvatar,
              deskIndex: null,
              isStudying: false,
              isPaused: false,
              updatedAt: rxNow,
            });
            this.emitAvatars();
          }
        }

        this.emitMergedOccupants();
      })
      .on('broadcast', { event: 'room_sync_request' }, ({ payload }) => {
        if (generation !== this.channelGeneration) return;
        if (!payload || typeof payload !== 'object' || !this.activeUserId) return;
        const requesterId = (payload as Record<string, unknown>).requesterId;
        if (requesterId === this.activeUserId) return;
        this.respondToRoomSyncRequest(typeof requesterId === 'string' ? requesterId : undefined);
      })
      .subscribe((status) => {
        if (generation !== this.channelGeneration || this.activeUserId !== userId) return;
        if (status === 'SUBSCRIBED') {
          this.isSubscribed = true;
          this.reconnectAttempt = 0;
          if (this.reconnectTimer !== null) {
            globalThis.clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
          }
          this.hasTrackedPresence = false;
          if (hasSubscribedOnce) {
            this.resumeGraceUntil = Math.max(this.resumeGraceUntil, Date.now() + RESUME_GRACE_MS);
          }
          this.onStatusChange?.('connected');
          if (this.currentPayload) {
            this.broadcastDeskState(this.currentPayload.deskIndex, this.currentPayload);
            void this.renewCurrentLease();
          } else if (hasSubscribedOnce) {
            void this.fetchActiveDesks();
          }
          hasSubscribedOnce = true;
          if (this.lastPresenceState) {
            const snapshot = { ...this.lastPresenceState, ts: Date.now() };
            this.hasTrackedPresence = true;
            void channel.track(snapshot);
            void channel.send({
              type: 'broadcast',
              event: 'avatar_move',
              payload: snapshot,
            });
          }
          void channel.send({
            type: 'broadcast',
            event: 'room_sync_request',
            payload: { requesterId: userId, ts: Date.now() },
          });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          this.isSubscribed = false;
          this.hasTrackedPresence = false;
          this.onStatusChange?.('error');
          this.scheduleChannelRecovery();
        } else if (status === 'CLOSED') {
          this.isSubscribed = false;
          this.hasTrackedPresence = false;
          this.onStatusChange?.('disconnected');
          this.scheduleChannelRecovery();
        }
      });
  }

  connect(
    userId: string,
    onUpdate: (occupants: LibraryOccupant[]) => void,
    onStatusChange?: (status: 'connected' | 'disconnected' | 'error') => void,
    onLeaseLost?: () => void,
    onAvatarsUpdate?: (avatars: RemoteAvatarState[]) => void
  ): () => void {
    if (!isSupabaseConfigured || !supabase) {
      onStatusChange?.('disconnected');
      return () => undefined;
    }

    const startNow = Date.now();
    this.activeUserId = userId;
    this.onUpdate = onUpdate;
    this.onAvatarsUpdate = onAvatarsUpdate ?? null;
    this.onStatusChange = onStatusChange ?? null;
    this.onLeaseLost = onLeaseLost ?? null;
    this.remoteAvatars.clear();
    this.remoteAvatarMoveTs.clear();
    this.remoteAvatarDeskTs.clear();
    this.remotePresenceIds.clear();
    this.dbOccupants.clear();
    this.liveDeskOverrides.clear();
    this.skewedResumeAnchors.clear();
    this.lastOccupants = [];
    this.fetchSeq = 0;
    this.broadcastSeq = 0;
    this.lastSyncReplyByRequester.clear();
    this.activeReservePromise = null;
    this.leaseRenewalPromise = null;
    this.pendingLeaseSync = false;
    this.isLeavingDesk = false;
    this.suppressSelfRehydrate = false;
    this.seatActionEpoch = 0;
    this.isSubscribed = false;
    this.hasTrackedPresence = false;
    this.reconnectAttempt = 0;
    this.lastHealthTickAt = startNow;
    this.pendingSleepDurationMs = 0;
    this.lastAuthCheckAt = startNow;
    this.resumeGraceUntil = 0;
    this.activeResumePromise = null;
    this.pendingResume = false;
    this.lastResumeCoalesceAt = 0;

    this.bindAndSubscribeChannels(userId);
    void this.fetchActiveDesks();

    const handleSleepJump = (now: number): boolean => {
      const elapsed = this.lastHealthTickAt > 0 ? now - this.lastHealthTickAt : 0;
      const slept = elapsed > SLEEP_JUMP_THRESHOLD_MS;
      this.lastHealthTickAt = now;
      if (slept) {
        this.pendingSleepDurationMs = Math.max(this.pendingSleepDurationMs, elapsed);
        this.resumeGraceUntil = Math.max(this.resumeGraceUntil, now + RESUME_GRACE_MS);
        void this.refreshAfterResume();
        return true;
      }
      return false;
    };

    this.stopHeartbeatTimer = createBackgroundInterval(() => {
      const now = Date.now();
      handleSleepJump(now);
      if (now - this.lastAuthCheckAt > 1_800_000) {
        void this.ensureFreshAuth(false);
      }
      if (this.currentPayload) void this.renewCurrentLease();
    }, LEASE_HEARTBEAT_MS);

    this.stopKeepaliveTimer = createBackgroundInterval(() => {
      const now = Date.now();
      if (handleSleepJump(now)) return;
      const realtime = this.getRealtimeClient();
      if (realtime?.isConnected?.() === false) {
        try {
          realtime.connect?.();
        } catch {
          // Handled cleanly by scheduled channel recovery
        }
        if (!this.isSubscribed) {
          this.scheduleChannelRecovery(500);
        }
        return;
      }
      if (!this.isSubscribed || !this.channel) {
        if (this.activeUserId) this.scheduleChannelRecovery(1_000);
        return;
      }
      if (this.lastPresenceState) {
        const snapshot = { ...this.lastPresenceState, ts: now };
        this.hasTrackedPresence = true;
        void this.channel.track(snapshot);
        void this.channel.send({
          type: 'broadcast',
          event: 'avatar_move',
          payload: snapshot,
        });
      }
      if (this.currentPayload) {
        this.broadcastDeskState(this.currentPayload.deskIndex, this.currentPayload);
      }
    }, PRESENCE_KEEPALIVE_MS);

    this.stopRefreshTimer = createBackgroundInterval(() => {
      void this.fetchActiveDesks();
    }, OCCUPANCY_REFRESH_MS);

    this.stopPruneTimer = createBackgroundInterval(() => {
      const now = Date.now();
      this.pruneStaleAvatars(now);
      this.lastHealthTickAt = now;
    }, 5_000);

    const handleBeforeUnload = () => {
      if (this.channel) void this.channel.untrack();
      void this.leaveDesk();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      this.stopHeartbeatTimer?.();
      this.stopKeepaliveTimer?.();
      this.stopRefreshTimer?.();
      this.stopPruneTimer?.();
      this.stopHeartbeatTimer = null;
      this.stopKeepaliveTimer = null;
      this.stopRefreshTimer = null;
      this.stopPruneTimer = null;
      this.clearRecoveryTimers();
      this.channelGeneration += 1;
      if (this.channel) {
        try {
          void this.channel.untrack();
        } catch {
          // Ignore disconnect untrack errors on teardown
        }
      }
      void this.leaveDesk();
      void this.teardownChannels(false);
      this.lastPresenceState = null;
      this.remoteAvatars.clear();
      this.remoteAvatarMoveTs.clear();
      this.remoteAvatarDeskTs.clear();
      this.remotePresenceIds.clear();
      this.dbOccupants.clear();
      this.liveDeskOverrides.clear();
      this.skewedResumeAnchors.clear();
      this.lastOccupants = [];
      this.lastSyncReplyByRequester.clear();
      this.activeReservePromise = null;
      this.leaseRenewalPromise = null;
      this.activeResumePromise = null;
      this.pendingResume = false;
      this.pendingLeaseSync = false;
      this.activeUserId = null;
      this.onUpdate = null;
      this.onAvatarsUpdate = null;
      this.onStatusChange = null;
      this.onLeaseLost = null;
    };
  }

  publishAvatarState(state: Omit<AvatarBroadcastPayload, 'ts'>, force = false): void {
    if (!this.activeUserId || state.userId !== this.activeUserId) return;
    const prev = this.lastPresenceState;
    this.lastPresenceState = state;

    if (!this.channel) return;

    const now = Date.now();
    const presenceChangedSignificantly =
      !prev ||
      prev.deskIndex !== state.deskIndex ||
      prev.studyMode !== state.studyMode ||
      prev.isStudying !== state.isStudying ||
      prev.isPaused !== state.isPaused ||
      Boolean(prev.doorOpen) !== Boolean(state.doorOpen) ||
      prev.displayName !== state.displayName ||
      prev.avatarColor !== state.avatarColor ||
      JSON.stringify(prev.avatarAppearance ?? null) !== JSON.stringify(state.avatarAppearance ?? null);
    const moveStateChanged = presenceChangedSignificantly || prev.isMoving !== state.isMoving;

    if (this.isSubscribed && (presenceChangedSignificantly || !this.hasTrackedPresence)) {
      this.hasTrackedPresence = true;
      void this.channel.track({ ...state, ts: now });
    }

    if (!this.isSubscribed && (!force || !this.canBroadcast())) return;
    if (!force && !moveStateChanged && now - this.lastMoveBroadcastAt < MOVE_THROTTLE_MS) {
      return;
    }

    this.lastMoveBroadcastAt = now;
    void this.channel.send({
      type: 'broadcast',
      event: 'avatar_move',
      payload: { ...state, ts: now },
    });
  }

  async occupyDesk(
    payload: Omit<LibraryOccupant, 'isSelf' | 'isDemo'>
  ): Promise<{ acquired: boolean; error?: string }> {
    if (!supabase || !isSupabaseConfigured) return { acquired: false, error: 'Cloud library is not configured.' };
    if (!this.activeUserId || payload.userId !== this.activeUserId) {
      return { acquired: false, error: 'Sign in again before reserving a desk.' };
    }
    if (!Number.isInteger(payload.deskIndex) || payload.deskIndex < 0 || payload.deskIndex >= MAX_LIBRARY_DESKS) {
      return { acquired: false, error: `This room supports up to ${MAX_LIBRARY_DESKS} desks.` };
    }

    const requestUserId = this.activeUserId;
    const existingOccupant = this.buildMergedOccupants().find(
      (occ) => occ.deskIndex === payload.deskIndex && occ.userId !== payload.userId
    );
    if (existingOccupant) {
      return { acquired: false, error: `Desk ${payload.deskIndex + 1} is already occupied.` };
    }

    this.isLeavingDesk = false;
    this.suppressSelfRehydrate = false;
    this.pendingLeaseSync = false;
    const actionEpoch = ++this.seatActionEpoch;

    const previousPayload = this.currentPayload;
    const previousPresenceState = this.lastPresenceState;
    const optimisticNow = Date.now();
    this.currentPayload = { ...payload, lastHeartbeat: optimisticNow };
    if (this.lastPresenceState) {
      this.lastPresenceState = {
        ...this.lastPresenceState,
        displayName: payload.displayName,
        avatarColor: payload.avatarColor,
        avatarAppearance: payload.avatarAppearance,
        deskIndex: payload.deskIndex,
        studyMode: payload.studyMode,
        isStudying: payload.isStudying,
        isPaused: payload.isPaused,
        isMoving: false,
      };
      if (this.channel && this.isSubscribed) {
        this.hasTrackedPresence = true;
        void this.channel.track({ ...this.lastPresenceState, ts: optimisticNow });
      }
    }
    this.broadcastDeskState(payload.deskIndex, this.currentPayload);

    let resolveReserve!: () => void;
    const reserveBarrier = new Promise<void>((resolve) => {
      resolveReserve = resolve;
    });
    this.activeReservePromise = reserveBarrier;

    const rollbackOptimisticSeat = () => {
      if (
        this.activeUserId !== requestUserId ||
        this.seatActionEpoch !== actionEpoch ||
        this.isLeavingDesk ||
        this.currentPayload?.deskIndex !== payload.deskIndex
      ) {
        return;
      }
      this.currentPayload = previousPayload;
      if (previousPresenceState) {
        this.lastPresenceState = previousPresenceState;
        if (this.channel && this.isSubscribed) {
          this.hasTrackedPresence = true;
          void this.channel.track({ ...previousPresenceState, ts: Date.now() });
        }
      }
      this.broadcastDeskState(previousPayload ? previousPayload.deskIndex : null, previousPayload ?? undefined);
    };

    try {
      const { data, error } = await supabase.rpc('reserve_library_desk', {
        p_expected_user_id: requestUserId,
        p_desk_index: payload.deskIndex,
        p_study_mode: payload.studyMode,
        p_subject: payload.subject,
        p_topic: payload.topic,
        p_is_studying: payload.isStudying,
        p_is_paused: payload.isPaused,
        p_accumulated_ms: payload.accumulatedMs,
        p_last_resume_at: payload.lastResumeAt,
      });
      if (error) {
        rollbackOptimisticSeat();
        return { acquired: false, error: error.message };
      }

      const result = Array.isArray(data) ? data[0] : data;
      if (result?.acquired !== true) {
        rollbackOptimisticSeat();
        // Refresh in the background; don't make the UI wait for a second network round trip.
        void this.fetchActiveDesks();
        return { acquired: false, error: `Desk ${payload.deskIndex + 1} is already occupied.` };
      }

      if (
        this.activeUserId !== requestUserId ||
        this.seatActionEpoch !== actionEpoch ||
        this.isLeavingDesk ||
        !this.currentPayload ||
        this.currentPayload.deskIndex !== payload.deskIndex
      ) {
        if (requestUserId && supabase) {
          void supabase.rpc('release_library_desk', {
            p_expected_user_id: requestUserId,
            p_desk_index: payload.deskIndex,
          });
        }
        return { acquired: false, error: 'Desk reservation was cancelled.' };
      }

      this.currentPayload = { ...this.currentPayload, lastHeartbeat: Date.now() };
      // Reconciliation runs in the background while peers already see the live desk_state broadcast.
      void this.fetchActiveDesks();
      return { acquired: true };
    } catch (err) {
      rollbackOptimisticSeat();
      throw err;
    } finally {
      if (this.activeReservePromise === reserveBarrier) {
        this.activeReservePromise = null;
      }
      resolveReserve();
    }
  }

  async syncCurrentSessionState(updates: DeskStateUpdates): Promise<boolean> {
    if (!this.currentPayload) return false;
    this.currentPayload = { ...this.currentPayload, ...updates, lastHeartbeat: Date.now() };
    this.broadcastDeskState(this.currentPayload.deskIndex, this.currentPayload);
    if (this.leaseRenewalPromise) {
      // An older renewal/sync RPC is already in flight with a stale payload snapshot;
      // mark for one immediate follow-up sync so timer Start/Pause/Mode edits are never dropped.
      this.pendingLeaseSync = true;
    }
    return this.renewCurrentLease();
  }

  /**
   * Re-synchronizes auth tokens, WebSocket/channel health, active seat lease,
   * and Realtime presence immediately after background throttling, tab switch,
   * long device sleep (hours), or network restoration.
   */
  async refreshAfterResume(): Promise<void> {
    if (!supabase || !this.activeUserId) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && !this.currentPayload) {
      return;
    }

    const now = Date.now();
    this.resumeGraceUntil = Math.max(this.resumeGraceUntil, now + RESUME_GRACE_MS);

    if (this.activeResumePromise) {
      if (now - this.lastResumeCoalesceAt >= 500) {
        this.pendingResume = true;
        this.lastResumeCoalesceAt = now;
      }
      return this.activeResumePromise;
    }

    if (now - this.lastResumeCoalesceAt < 250 && this.isSubscribed) {
      return;
    }
    this.lastResumeCoalesceAt = now;

    const runResume = async (): Promise<void> => {
      do {
        this.pendingResume = false;
        const userId = this.activeUserId;
        if (!supabase || !userId) return;

        const cycleNow = Date.now();
        const rawElapsed = this.lastHealthTickAt > 0 ? cycleNow - this.lastHealthTickAt : 0;
        const sleptMs = Math.max(this.pendingSleepDurationMs, rawElapsed);
        this.pendingSleepDurationMs = 0;
        this.lastHealthTickAt = cycleNow;
        this.resumeGraceUntil = Math.max(this.resumeGraceUntil, cycleNow + RESUME_GRACE_MS);

        const needAuthRefresh = sleptMs > 60_000 || cycleNow - this.lastAuthCheckAt > 1_200_000;
        const alreadyForceRefreshed = sleptMs > 60_000;
        if (sleptMs > 30_000 || needAuthRefresh) {
          await this.ensureFreshAuth(alreadyForceRefreshed);
          if (this.activeUserId !== userId) return;
        }

        const realtime = this.getRealtimeClient();
        const adapter = (
          this.channel as unknown as {
            channelAdapter?: { isJoined?: () => boolean; isClosed?: () => boolean };
          } | null
        )?.channelAdapter;
        const channelNotJoined =
          adapter?.isClosed?.() === true || adapter?.isJoined?.() === false;
        const needsChannelHeal =
          !this.channel ||
          !this.isSubscribed ||
          realtime?.isConnected?.() === false ||
          channelNotJoined ||
          sleptMs > 60_000;

        if (needsChannelHeal) {
          if (this.currentPayload) {
            await this.renewCurrentLease(true);
          } else {
            await this.fetchActiveDesks();
          }
          if (this.activeUserId !== userId) return;
          await this.recoverRealtimeChannels(alreadyForceRefreshed);
          if (this.activeUserId !== userId) return;
          this.scheduleFollowUpSync(1_200);
        } else {
          if (this.currentPayload) {
            this.broadcastDeskState(this.currentPayload.deskIndex, this.currentPayload);
            await this.renewCurrentLease(true);
          } else {
            await this.fetchActiveDesks();
          }
          if (this.activeUserId !== userId) return;
          if (this.channel && this.isSubscribed) {
            if (this.lastPresenceState) {
              const snapshot = { ...this.lastPresenceState, ts: Date.now() };
              this.hasTrackedPresence = true;
              void this.channel.track(snapshot);
              void this.channel.send({
                type: 'broadcast',
                event: 'avatar_move',
                payload: snapshot,
              });
            }
            void this.channel.send({
              type: 'broadcast',
              event: 'room_sync_request',
              payload: { requesterId: userId, ts: Date.now() },
            });
            if (sleptMs > 15_000) {
              this.scheduleFollowUpSync(1_200);
            }
          }
        }
      } while (this.pendingResume && this.activeUserId);
    };

    const operation = runResume();
    this.activeResumePromise = operation.finally(() => {
      if (this.activeResumePromise === operation) {
        this.activeResumePromise = null;
      }
    });
    return this.activeResumePromise;
  }

  private renewCurrentLease(forceFollowUp = false): Promise<boolean> {
    // Heartbeats, tab focus, and online events can happen together. Serialize lease
    // requests so an older response cannot undo a newer seat state.
    if (this.leaseRenewalPromise) {
      if (forceFollowUp) {
        this.pendingLeaseSync = true;
      }
      return this.leaseRenewalPromise;
    }
    const operation = this.performLeaseRenewal();
    this.leaseRenewalPromise = operation.finally(() => {
      this.leaseRenewalPromise = null;
    });
    return this.leaseRenewalPromise;
  }

  private async performLeaseRenewal(): Promise<boolean> {
    while (true) {
      if (this.activeReservePromise) {
        await this.activeReservePromise;
      }
      this.pendingLeaseSync = false;
      const payload = this.currentPayload;
      const requestUserId = this.activeUserId;
      const renewEpoch = this.seatActionEpoch;
      if (!supabase || !payload || !requestUserId || this.isLeavingDesk) return false;

      const args = {
        p_expected_user_id: requestUserId,
        p_desk_index: payload.deskIndex,
        p_study_mode: payload.studyMode,
        p_subject: payload.subject,
        p_topic: payload.topic,
        p_is_studying: payload.isStudying,
        p_is_paused: payload.isPaused,
        p_accumulated_ms: payload.accumulatedMs,
        p_last_resume_at: payload.lastResumeAt,
      };

      const { data, error } = await supabase.rpc('renew_library_desk', args);

      // An RPC/network error is not proof that the seat was lost. Keep the local
      // reservation and let the next heartbeat/focus event retry instead of standing
      // the character up on a temporary connection hiccup.
      if (error) {
        this.pendingLeaseSync = false;
        this.onStatusChange?.('error');
        return false;
      }

      // The user may have manually left or selected another desk while this request
      // was in flight. Never restore a reservation after that local action.
      if (
        this.activeUserId !== requestUserId ||
        this.seatActionEpoch !== renewEpoch ||
        !this.currentPayload ||
        this.currentPayload.deskIndex !== payload.deskIndex ||
        this.isLeavingDesk
      ) {
        this.pendingLeaseSync = false;
        return false;
      }

      if (data === true) {
        this.currentPayload = { ...this.currentPayload, lastHeartbeat: Date.now() };
        this.onStatusChange?.('connected');
        if (this.pendingLeaseSync) continue;
        await this.fetchActiveDesks();
        if (this.pendingLeaseSync) continue;
        return true;
      }

      // The lease may have expired while the browser throttled a background tab.
      // Try to reacquire the same desk atomically. If it is still free, the student
      // remains seated; if another student took it, we report a real lease loss.
      const { data: reserveData, error: reserveError } = await supabase.rpc(
        'reserve_library_desk',
        args
      );
      if (reserveError) {
        this.pendingLeaseSync = false;
        this.onStatusChange?.('error');
        return false;
      }

      const reserveResult = Array.isArray(reserveData) ? reserveData[0] : reserveData;
      if (
        this.activeUserId !== requestUserId ||
        this.seatActionEpoch !== renewEpoch ||
        !this.currentPayload ||
        this.currentPayload.deskIndex !== payload.deskIndex ||
        this.isLeavingDesk
      ) {
        if (reserveResult?.acquired === true && requestUserId && supabase) {
          void supabase.rpc('release_library_desk', {
            p_expected_user_id: requestUserId,
            p_desk_index: payload.deskIndex,
          });
        }
        this.pendingLeaseSync = false;
        return false;
      }

      if (reserveResult?.acquired === true) {
        const now = Date.now();
        this.currentPayload = { ...this.currentPayload, lastHeartbeat: now };
        this.onStatusChange?.('connected');
        this.broadcastDeskState(this.currentPayload.deskIndex, this.currentPayload);
        if (this.lastPresenceState && this.channel && this.isSubscribed) {
          this.lastPresenceState = {
            ...this.lastPresenceState,
            deskIndex: this.currentPayload.deskIndex,
            studyMode: this.currentPayload.studyMode,
            isStudying: this.currentPayload.isStudying,
            isPaused: this.currentPayload.isPaused,
            isMoving: false,
          };
          const snapshot = { ...this.lastPresenceState, ts: now };
          this.hasTrackedPresence = true;
          void this.channel.track(snapshot);
          void this.channel.send({
            type: 'broadcast',
            event: 'avatar_move',
            payload: snapshot,
          });
        }
        if (this.pendingLeaseSync) continue;
        await this.fetchActiveDesks();
        if (this.pendingLeaseSync) continue;
        return true;
      }

      this.pendingLeaseSync = false;
      this.currentPayload = null;
      this.broadcastDeskState(null);
      this.onLeaseLost?.();
      await this.fetchActiveDesks();
      return false;
    }
  }

  async leaveDesk(
    fallbackDeskIndex?: number,
    standAvatar?: StandAvatarSnapshot
  ): Promise<boolean> {
    // After a page refresh currentPayload may not be hydrated yet, so accept the
    // selected desk from the UI as a safe fallback for releasing this user's seat.
    const previousPayload = this.currentPayload;
    const deskIndex = previousPayload?.deskIndex ?? fallbackDeskIndex ?? null;
    const leaveEpoch = ++this.seatActionEpoch;
    const requestUserId = this.activeUserId;
    this.isLeavingDesk = true;
    this.suppressSelfRehydrate = true;
    this.pendingLeaseSync = false;
    this.currentPayload = null;
    if (this.lastPresenceState) {
      this.lastPresenceState = {
        ...this.lastPresenceState,
        deskIndex: null,
        isMoving: false,
      };
    }
    if (requestUserId) {
      this.dbOccupants.delete(requestUserId);
      this.liveDeskOverrides.delete(requestUserId);
      this.emitMergedOccupants();
    }
    if (deskIndex !== null || previousPayload) {
      this.broadcastDeskState(null, undefined, standAvatar);
    }
    if (!supabase || !requestUserId || deskIndex === null) {
      this.isLeavingDesk = false;
      return true;
    }

    try {
      const { error } = await supabase.rpc('release_library_desk', {
        p_expected_user_id: requestUserId,
        p_desk_index: deskIndex,
      });
      if (error) {
        // Never restore currentPayload when leaving failed transiently; keep local user
        // standing and let the background retry clean up the server row.
        this.onStatusChange?.('error');
        return false;
      }

      return true;
    } finally {
      if (this.seatActionEpoch === leaveEpoch) {
        this.isLeavingDesk = false;
      }
      // Reconcile once release has settled (after isLeavingDesk is cleared) so any
      // out-of-order pre-release fetches are cleanly superseded.
      void this.fetchActiveDesks();
    }
  }
}
