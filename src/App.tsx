import { Component, lazy, Suspense, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { useStudyStore } from './stores/useStudyStore';
import { useAuthStore, applyTheme } from './stores/useAuthStore';
import { startAutoSync } from './services/syncService';
import StudyTimer from './components/StudyTimer';
import Navigation from './components/Navigation';
import StatusBar from './components/StatusBar';
import WelcomeScreen from './components/WelcomeScreen';
import { isSupabaseConfigured } from './lib/supabase';
import { BookOpen, GraduationCap, Loader2, Settings } from 'lucide-react';

// Lazy load secondary tabs, modal, and 3D library to keep initial load fast
const Dashboard = lazy(() => import('./components/Dashboard'));
const History = lazy(() => import('./components/History'));
const AccountModal = lazy(() => import('./components/AccountModal'));
const Campus = lazy(() => import('./campus/Campus'));

type Tab = 'timer' | 'dashboard' | 'history' | 'library';
type EntryMode = 'loading' | 'welcome' | 'guest' | 'signed-in';


class LibraryTabErrorBoundary extends Component<{
  children: ReactNode;
}, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    console.error('StudyHub library tab failed to load.', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div role="alert" className="mx-auto flex h-full min-h-[440px] max-w-xl flex-col items-center justify-center gap-3 px-6 text-center">
          <div className="text-base font-semibold text-gray-800 dark:text-gray-100">The campus could not be opened</div>
          <p className="text-sm text-gray-500 dark:text-gray-400">The rest of StudyHub is still available. Reload the page to retry the library.</p>
          <button type="button" onClick={() => window.location.reload()} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">Reload StudyHub</button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>(()=>location.hash.startsWith('#room=')?'library':'timer');
  const [hasOpenedLibrary, setHasOpenedLibrary] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [entryMode, setEntryMode] = useState<EntryMode>('loading');

  useEffect(() => {
    if (activeTab === 'library') setHasOpenedLibrary(true);
  }, [activeTab]);

  const { initialize, isLoading } = useStudyStore();
  const { initializeAuth, profile, user } = useAuthStore();

  useEffect(() => {
    let cancelled = false;
    let stopSync: (() => void) | undefined;

    const boot = async () => {
      await initializeAuth();
      await initialize();
      if (!cancelled) {
        const signedInUser = useAuthStore.getState().user;
        let guestWasChosen = false;
        try { guestWasChosen = window.sessionStorage.getItem('studyhub-entry-choice') === 'guest'; } catch { /* session storage may be unavailable */ }
        if (signedInUser) {
          try { window.sessionStorage.removeItem('studyhub-entry-choice'); } catch { /* ignore storage restrictions */ }
          setEntryMode('signed-in');
        } else if (isSupabaseConfigured && !guestWasChosen) {
          setEntryMode('welcome');
        } else {
          setEntryMode('guest');
        }
        stopSync = startAutoSync();
      }
    };

    void boot();

    // Listen to OS theme changes when set to 'system'
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemTheme = () => {
      const currentTheme = useAuthStore.getState().profile?.theme || 'system';
      if (currentTheme === 'system') {
        applyTheme('system');
      }
    };
    mediaQuery.addEventListener('change', handleSystemTheme);

    return () => {
      cancelled = true;
      stopSync?.();
      mediaQuery.removeEventListener('change', handleSystemTheme);
    };
  }, [initialize, initializeAuth]);

  useEffect(() => {
    if (user) {
      try { window.sessionStorage.removeItem('studyhub-entry-choice'); } catch { /* ignore storage restrictions */ }
      setEntryMode('signed-in');
    } else if (entryMode === 'signed-in') {
      setEntryMode('welcome');
    }
  }, [user, entryMode]);

  const continueAsGuest = () => {
    try { window.sessionStorage.setItem('studyhub-entry-choice', 'guest'); } catch { /* guest mode still works without session storage */ }
    setEntryMode('guest');
  };

  if (isLoading || entryMode === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-amber-50 to-orange-50 dark:from-gray-900 dark:to-gray-800">
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center animate-pulse">
            <GraduationCap size={32} className="text-white" />
          </div>
          <p className="text-gray-600 dark:text-gray-300 font-medium">Loading your study space...</p>
        </div>
      </div>
    );
  }

  if (entryMode === 'welcome') {
    return (
      <WelcomeScreen
        onContinueAsGuest={continueAsGuest}
        onAuthenticated={() => setEntryMode('signed-in')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex flex-col">
      {/* Header */}
      <header className="bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800 sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-4 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shadow-xs">
              <BookOpen size={18} className="text-white" />
            </div>
            <h1 className="text-lg font-bold text-gray-800 dark:text-gray-100">StudyHub</h1>
          </div>

          <button
            type="button"
            onClick={() => setIsAccountOpen(true)}
            aria-label="Open account and preferences"
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200/70 dark:border-gray-700 transition"
          >
            <span
              className="w-5 h-5 rounded-full text-white text-[11px] font-bold flex items-center justify-center"
              style={{ backgroundColor: profile?.avatarColor || '#10b981' }}
            >
              {(profile?.displayName || 'S').charAt(0).toUpperCase()}
            </span>
            <span className="text-xs font-medium text-gray-700 dark:text-gray-200 max-w-[100px] truncate hidden sm:inline">
              {profile?.displayName || 'Student'}
            </span>
            <Settings size={14} className="text-gray-400" />
          </button>
        </div>
        <StatusBar />
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-20 overflow-y-auto">
        {activeTab === 'timer' && <StudyTimer />}
        {activeTab === 'dashboard' && (
          <Suspense fallback={<div className="flex items-center justify-center py-16"><Loader2 size={24} className="animate-spin text-emerald-500" /></div>}>
            <Dashboard />
          </Suspense>
        )}
        {activeTab === 'history' && (
          <Suspense fallback={<div className="flex items-center justify-center py-16"><Loader2 size={24} className="animate-spin text-emerald-500" /></div>}>
            <History />
          </Suspense>
        )}
        {hasOpenedLibrary && (
          <div
            className={activeTab === 'library' ? 'h-[calc(100vh-145px)]' : 'hidden'}
            aria-hidden={activeTab !== 'library'}
          >
            <LibraryTabErrorBoundary>
              <Suspense
                fallback={
                  <div className="flex items-center justify-center h-full">
                    <div className="text-center">
                      <Loader2 size={32} className="animate-spin text-emerald-500 mx-auto mb-3" />
                      <p className="text-gray-500 dark:text-gray-400 text-sm">
                        Loading campus...
                      </p>
                    </div>
                  </div>
                }
              >
                <Campus key={user?.id || 'guest'}
                  isActive={activeTab === 'library'}
                  onExitToApp={() => setActiveTab('timer')}
                />
              </Suspense>
            </LibraryTabErrorBoundary>
          </div>
        )}
      </main>

      {/* Bottom Navigation */}
      <Navigation activeTab={activeTab} onTabChange={setActiveTab} />

      {/* Account, Theme, Privacy & Backup Modal */}
      {isAccountOpen && (
        <Suspense fallback={null}>
          <AccountModal isOpen={isAccountOpen} onClose={() => setIsAccountOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
