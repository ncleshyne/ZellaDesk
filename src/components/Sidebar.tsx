import React from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  LayoutDashboard,
  ListOrdered,
  Upload,
  X,
} from 'lucide-react';
import { cn } from '../lib/utils';

export type AppRoute = 'dashboard' | 'journal' | 'trades' | 'trade-detail' | 'playbooks' | 'reports';

interface SidebarProps {
  currentRoute: AppRoute;
  onNavigate: (path: string) => void;
  onOpenImport: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  totalTradesCount: number;
}

const NAV_ITEMS: {
  id: AppRoute;
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
  { id: 'journal', label: 'Daily Journal', path: '/journal', icon: CalendarDays },
  { id: 'trades', label: 'Trades', path: '/trades', icon: ListOrdered },
  { id: 'playbooks', label: 'Playbooks', path: '/playbooks', icon: BookOpen },
  { id: 'reports', label: 'Reports', path: '/reports', icon: BarChart3 },
];

export function Sidebar({
  currentRoute,
  onNavigate,
  onOpenImport,
  mobileOpen,
  onCloseMobile,
  totalTradesCount,
}: SidebarProps) {
  const effectiveRoute = currentRoute === 'trade-detail' ? 'trades' : currentRoute;

  const content = (
    <div className="flex flex-col h-full bg-[#FFFDF9] border-r border-[#1E1B18]/15 w-[240px] select-none">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-5 h-16 border-b border-[#1E1B18]/12 shrink-0">
        <button
          onClick={() => {
            onNavigate('/dashboard');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left cursor-pointer focus-visible:outline-none"
        >
          <div className="w-8 h-8 rounded-full bg-[#C2D9C9] border border-[#1E1B18] flex items-center justify-center shrink-0">
            <svg
              viewBox="0 0 24 24"
              className="w-4.5 h-4.5 text-[#1E1B18]"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polygon points="12 4 20 19 4 19" />
              <circle cx="12" cy="14" r="2.7" />
            </svg>
          </div>
          <span className="font-brand text-[22px] tracking-[0.01em] leading-none text-[#1E1B18] whitespace-nowrap">
            Delta Zero
          </span>
        </button>

        <button
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-xl text-[#544D4A] hover:text-[#1E1B18] hover:bg-[#FBEBF0]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Import Action */}
      <div className="px-4 pt-5 pb-3">
        <button
          onClick={() => {
            onOpenImport();
            onCloseMobile();
          }}
          className="w-full font-display flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#EAE090] hover:bg-[#E1D476] text-[#1E1B18] border border-[#1E1B18] text-xs font-semibold uppercase tracking-[0.08em] transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E1B18]"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Import Trades</span>
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = effectiveRoute === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onNavigate(item.path);
                onCloseMobile();
              }}
              className={cn(
                'w-full font-display flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs uppercase tracking-[0.08em] transition-colors duration-150 cursor-pointer whitespace-nowrap',
                isActive
                  ? 'bg-[#DCE1F2] text-[#1E1B18] font-semibold border border-[#1E1B18]/25'
                  : 'text-[#544D4A] font-medium hover:text-[#1E1B18] hover:bg-[#FBEBF0]/70 border border-transparent'
              )}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={cn(
                    'w-4 h-4 shrink-0',
                    isActive ? 'text-[#1E1B18]' : 'text-[#746B67]'
                  )}
                />
                <span>{item.label}</span>
              </span>
              {item.id === 'trades' && (
                <span className="font-mono text-[11px] text-[#544D4A] tabular-nums">
                  {totalTradesCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-[#1E1B18]/12 bg-[#FAF4EE]">
        <div className="flex items-center justify-between text-xs text-[#544D4A]">
          <span className="font-display uppercase tracking-wider text-[11px]">Account Equity</span>
          <span className="font-mono font-medium text-[#1E1B18] tabular-nums">$50,000 base</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">
        {content}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1E1B18]/30 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
