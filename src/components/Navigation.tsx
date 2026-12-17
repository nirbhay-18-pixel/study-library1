import { Timer, BarChart3, History, BookOpen } from 'lucide-react';

type Tab = 'timer' | 'dashboard' | 'history' | 'library';

interface NavigationProps {
  activeTab: Tab;
  onTabChange: (tab: Tab) => void;
}

export default function Navigation({ activeTab, onTabChange }: NavigationProps) {
  const tabs = [
    { id: 'timer' as Tab, icon: Timer, label: 'Study' },
    { id: 'dashboard' as Tab, icon: BarChart3, label: 'Stats' },
    { id: 'history' as Tab, icon: History, label: 'History' },
    { id: 'library' as Tab, icon: BookOpen, label: 'Campus' },
  ];

  return (
    <nav
      aria-label="Primary Navigation"
      className="fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-gray-900/95 backdrop-blur-xs border-t border-gray-200 dark:border-gray-800 z-50 safe-area-bottom"
    >
      <div className="flex items-center justify-around max-w-2xl mx-auto">
        {tabs.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => onTabChange(id)}
            aria-current={activeTab === id ? 'page' : undefined}
            className={`flex flex-col items-center py-2 px-4 min-w-[68px] transition-colors ${
              activeTab === id
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300'
            }`}
          >
            <Icon size={22} strokeWidth={activeTab === id ? 2.5 : 2} />
            <span className="text-[11px] mt-0.5 font-medium">{label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
