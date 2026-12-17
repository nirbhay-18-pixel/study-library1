import { create } from 'zustand';
import type { User } from '@supabase/supabase-js';
import { v4 as uuidv4 } from 'uuid';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { UserPreferences } from '../types';
import {
  getAllSessions,
  getPendingPreferences,
  getPendingSyncItems,
  getUserPreferences,
  migrateGuestSessionsToUser,
  saveUserPreferences,
} from '../db/database';
import { registerProfileSyncListener, syncWithCloud } from '../services/syncService';
import { releaseAllActiveCampusTickets } from '../campus/rooms';
import { useStudyStore } from './useStudyStore';
import {
  DEFAULT_CHARACTER_APPEARANCE,
  sanitizeCharacterAppearance,
} from '../utils/characterAppearance';

export const AVATAR_COLORS = [
  '#10b981', '#3b82f6', '#8b5cf6', '#f59e0b',
  '#ef4444', '#ec4899', '#06b6d4', '#6366f1',
];

function createDefaultPreferences(userId: string, displayName = 'Student'): UserPreferences {
  const now = Date.now();
  return {
    id: uuidv4(),
    userId,
    displayName,
    avatarColor: AVATAR_COLORS[0],
    avatarAppearance: { ...DEFAULT_CHARACTER_APPEARANCE },
    reducedGraphics: false,
    disable3D: false,
    leaderboardOptIn: true,
    shareDisplayName: true,
    shareProfileDetails: false,
    shareLiveStatus: false,
    shareStudyTimer: true,
    shareSubjectTopic: false,
    shareWeeklyStats: false,
    shareMonthlyStats: false,
    shareStudyStats: false,
    shareSubjectBreakdown: false,
    shareTopicBreakdown: false,
    className: '',
    academicYear: '',
    institutionName: '',
    courseName: '',
    profileBio: '',
    theme: 'system',
    syncStatus: userId.startsWith('guest-') ? 'synced' : 'pending',
    createdAt: now,
    updatedAt: now,
  };
}

export function applyTheme(theme: UserPreferences['theme']): void {
  if (typeof document === 'undefined') return;
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && prefersDark));
}

interface AuthState {
  user: User | null;
  profile: UserPreferences | null;
  isAuthLoading: boolean;
  authError: string | null;
  guestSessionsAvailable: number;
  initializeAuth: () => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<boolean>;
  signIn: (email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  updateProfile: (updates: Partial<UserPreferences>) => Promise<void>;
  setProfileFromSync: (prefs: UserPreferences) => void;
  migrateGuestData: () => Promise<number>;
  clearAuthError: () => void;
}

let authSubscription: { unsubscribe: () => void } | null = null;
let authInitializationInFlight: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  profile: null,
  isAuthLoading: true,
  authError: null,
  guestSessionsAvailable: 0,

  initializeAuth: async () => {
    if (authInitializationInFlight) return authInitializationInFlight;
    authInitializationInFlight = (async () => {
      const studyStore = useStudyStore.getState();
      const loadOrCreatePreferences = async (userId: string, fallbackName = 'Student') => {
        let prefs = await getUserPreferences(userId);
        if (!prefs) {
          prefs = createDefaultPreferences(userId, fallbackName);
          await saveUserPreferences(prefs);
        } else if (!prefs.avatarAppearance) {
          prefs = {
            ...prefs,
            avatarAppearance: { ...DEFAULT_CHARACTER_APPEARANCE },
          };
          await saveUserPreferences(prefs);
        }
        applyTheme(prefs.theme);
        return prefs;
      };

      if (!isSupabaseConfigured || !supabase) {
        const prefs = await loadOrCreatePreferences(studyStore.guestUserId, 'Guest Student');
        await studyStore.switchUser(studyStore.guestUserId);
        set({ user: null, profile: prefs, isAuthLoading: false });
        return;
      }

      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        const sessionUser = data.session?.user ?? null;

        if (sessionUser) {
          const fallbackName =
            (sessionUser.user_metadata?.display_name as string | undefined) ||
            sessionUser.email?.split('@')[0] || 'Student';
          const prefs = await loadOrCreatePreferences(sessionUser.id, fallbackName);
          const guestSessions = await getAllSessions(studyStore.guestUserId);
          await studyStore.switchUser(sessionUser.id);
          set({
            user: sessionUser,
            profile: prefs,
            guestSessionsAvailable: guestSessions.length,
            isAuthLoading: false,
          });
        } else {
          const prefs = await loadOrCreatePreferences(studyStore.guestUserId, 'Guest Student');
          await studyStore.switchUser(studyStore.guestUserId);
          set({ user: null, profile: prefs, guestSessionsAvailable: 0, isAuthLoading: false });
        }

        // Register one listener only. Keep network work outside the auth callback; it is
        // deferred so Supabase's auth event processing is not blocked by app requests.
        if (!authSubscription) {
          const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
            queueMicrotask(() => {
              void (async () => {
                const currentStudy = useStudyStore.getState();
                const currentAuth = get();
                if (nextSession?.user) {
                  const nextUser = nextSession.user;
                  // Supabase emits SIGNED_IN / TOKEN_REFRESHED when a browser tab regains
                  // visibility or refreshes a token for the already-active user. Never call
                  // switchUser() in that case, or App.tsx will flash isLoading=true and
                  // unmount the 3D Library (releasing the user's seat and resetting position).
                  if (currentStudy.userId === nextUser.id && currentAuth.user?.id === nextUser.id) {
                    if (event === 'USER_UPDATED' || currentAuth.user.email !== nextUser.email) {
                      set({ user: nextUser });
                    }
                    if (event !== 'TOKEN_REFRESHED') {
                      void syncWithCloud(false);
                    }
                    return;
                  }
                  const fallbackName =
                    (nextUser.user_metadata?.display_name as string | undefined) ||
                    nextUser.email?.split('@')[0] || 'Student';
                  const prefs = await loadOrCreatePreferences(nextUser.id, fallbackName);
                  const guestSessions = await getAllSessions(currentStudy.guestUserId);
                  await currentStudy.switchUser(nextUser.id);
                  set({ user: nextUser, profile: prefs, guestSessionsAvailable: guestSessions.length });
                  void syncWithCloud(false);
                } else {
                  if (currentStudy.userId === currentStudy.guestUserId && currentAuth.user === null) {
                    return;
                  }
                  const prefs = await loadOrCreatePreferences(currentStudy.guestUserId, 'Guest Student');
                  await currentStudy.switchUser(currentStudy.guestUserId);
                  set({ user: null, profile: prefs, guestSessionsAvailable: 0 });
                }
              })().catch((error) => {
                console.error('Failed to process authentication change:', error);
                set({ authError: 'Your account changed, but local data could not be loaded. Reload StudyHub.' });
              });
            });
          });
          authSubscription = listener.subscription;
        }

        if (sessionUser) {
          void syncWithCloud(false);
        }
      } catch (error) {
        console.error('Auth initialization error:', error);
        const prefs = await loadOrCreatePreferences(studyStore.guestUserId, 'Guest Student');
        await studyStore.switchUser(studyStore.guestUserId);
        set({ user: null, profile: prefs, isAuthLoading: false });
      }
    })().finally(() => {
      authInitializationInFlight = null;
    });
    return authInitializationInFlight;
  },

  signUp: async (email, password, displayName) => {
    if (!supabase) {
      set({ authError: 'Cloud accounts are not configured. Local study tracking still works.' });
      return false;
    }
    set({ authError: null });
    const cleanName = displayName.trim().slice(0, 60) || 'Student';
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: cleanName } },
    });
    if (error) {
      set({ authError: error.message });
      return false;
    }

    if (data.user) {
      const studyStore = useStudyStore.getState();
      const guestProfile = get().profile;
      const canCarryGuestProfile = Boolean(
        guestProfile && guestProfile.userId === studyStore.guestUserId
      );
      const base = canCarryGuestProfile && guestProfile
        ? guestProfile
        : createDefaultPreferences(data.user.id, cleanName);
      const prefs: UserPreferences = {
        ...base,
        id: uuidv4(),
        userId: data.user.id,
        displayName: cleanName,
        // Explicit choices made in guest settings carry over; all sharing defaults remain OFF.
        shareStudyStats: Boolean(base.shareWeeklyStats || base.shareMonthlyStats),
        shareSubjectBreakdown: Boolean((base.shareWeeklyStats || base.shareMonthlyStats) && base.shareSubjectBreakdown),
        shareTopicBreakdown: Boolean((base.shareWeeklyStats || base.shareMonthlyStats) && base.shareTopicBreakdown),
        syncStatus: 'pending',
        syncError: undefined,
        createdAt: Date.now(),
        updatedAt: Math.max(Date.now(), (base.updatedAt || 0) + 1),
      };
      await saveUserPreferences(prefs);
      set({ profile: prefs });
      if (data.session) {
        void syncWithCloud(true);
      }
    }
    return true;
  },

  signIn: async (email, password) => {
    if (!supabase) {
      set({ authError: 'Cloud accounts are not configured in this environment.' });
      return false;
    }
    set({ authError: null });
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      set({ authError: error.message });
      return false;
    }
    return true;
  },

  signOut: async () => {
    const currentUserId = get().user?.id;
    if (supabase && currentUserId && navigator.onLine) {
      // Release active shared library seat and campus room leases before clearing auth JWT.
      const { error: releaseError } = await supabase.rpc('release_library_desk', {
        p_expected_user_id: currentUserId,
        p_desk_index: null,
      });
      if (releaseError) console.warn('Shared seat will expire automatically after sign-out:', releaseError.message);
      await releaseAllActiveCampusTickets();
    }
    if (supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) set({ authError: error.message });
    }
    const studyStore = useStudyStore.getState();
    await studyStore.switchUser(studyStore.guestUserId);
    const prefs = await getUserPreferences(studyStore.guestUserId);
    if (prefs) applyTheme(prefs.theme);
    set({ user: null, profile: prefs ?? null, guestSessionsAvailable: 0 });
  },

  updateProfile: async (updates) => {
    const { profile, user } = get();
    const store = useStudyStore.getState();
    const userId = user?.id || store.userId;
    const isGuest = userId.startsWith('guest-');
    const base = profile || createDefaultPreferences(userId);
    const nextWeekly = Boolean(updates.shareWeeklyStats ?? base.shareWeeklyStats);
    const nextMonthly = Boolean(updates.shareMonthlyStats ?? base.shareMonthlyStats);
    const nextAnyStats = nextWeekly || nextMonthly;
    const next: UserPreferences = {
      ...base,
      ...updates,
      displayName: (updates.displayName ?? base.displayName).trim().slice(0, 60) || 'Student',
      avatarColor: updates.avatarColor ?? base.avatarColor,
      avatarAppearance: sanitizeCharacterAppearance(
        updates.avatarAppearance ?? base.avatarAppearance
      ),
      className: (updates.className ?? base.className ?? '').trim().slice(0, 80),
      academicYear: (updates.academicYear ?? base.academicYear ?? '').trim().slice(0, 40),
      institutionName: (updates.institutionName ?? base.institutionName ?? '').trim().slice(0, 120),
      courseName: (updates.courseName ?? base.courseName ?? '').trim().slice(0, 100),
      profileBio: (updates.profileBio ?? base.profileBio ?? '').trim().slice(0, 180),
      shareWeeklyStats: nextWeekly,
      shareMonthlyStats: nextMonthly,
      shareStudyStats: nextAnyStats,
      // Subject/topic breakdowns are always subordinate to aggregate study-stat consent.
      shareSubjectBreakdown: nextAnyStats && Boolean(updates.shareSubjectBreakdown ?? base.shareSubjectBreakdown),
      shareTopicBreakdown: nextAnyStats && Boolean(updates.shareTopicBreakdown ?? base.shareTopicBreakdown),
      // Never allow UI-provided ownership fields to change the current profile identity.
      id: base.id,
      userId,
      syncStatus: isGuest ? 'synced' : 'pending',
      syncError: undefined,
      // Strictly increasing version prevents same-millisecond edits being mistaken for old data.
      updatedAt: Math.max(Date.now(), (Number.isFinite(base.updatedAt) ? base.updatedAt : 0) + 1),
    };

    await saveUserPreferences(next);
    applyTheme(next.theme);
    set({ profile: next });

    if (!isGuest && supabase && navigator.onLine) {
      if (updates.leaderboardOptIn === false) {
        const { error: releaseError } = await supabase.rpc('release_library_desk', {
          p_expected_user_id: userId,
          p_desk_index: null,
        });
        if (releaseError) {
          console.warn('Could not immediately release the shared library seat after opting out:', releaseError.message);
        }
      } else if (updates.shareSubjectTopic === false) {
        const { error: redactError } = await supabase.rpc('redact_library_desk_subject', {
          p_expected_user_id: userId,
        });
        if (redactError) {
          console.warn('Could not immediately redact shared subject/topic information:', redactError.message);
        }
      }
    }

    if (!isGuest) {
      const [pending, pendingPrefs] = await Promise.all([
        getPendingSyncItems(userId),
        getPendingPreferences(userId),
      ]);
      const count = pending.length + (pendingPrefs ? 1 : 0);
      store.setSyncState(store.isOnline ? 'pending' : 'offline', { pendingCount: count, error: null });
      if (store.isOnline && navigator.onLine) {
        void syncWithCloud(true);
      }
    }
  },

  setProfileFromSync: (prefs) => {
    applyTheme(prefs.theme);
    set({ profile: prefs });
  },

  migrateGuestData: async () => {
    const { user } = get();
    if (!user) return 0;
    const studyStore = useStudyStore.getState();
    const count = await migrateGuestSessionsToUser(studyStore.guestUserId, user.id);
    await studyStore.loadSessions();
    set({ guestSessionsAvailable: 0 });
    void syncWithCloud(true);
    return count;
  },

  clearAuthError: () => set({ authError: null }),
}));

registerProfileSyncListener((prefs) => {
  useAuthStore.getState().setProfileFromSync(prefs);
});
