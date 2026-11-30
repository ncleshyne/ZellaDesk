import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  Check,
  LayoutDashboard,
  ListOrdered,
  LogIn,
  LogOut,
  Pencil,
  Upload,
  X,
} from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { BrandLogo } from './BrandLogo';

export type AppRoute = 'dashboard' | 'journal' | 'trades' | 'trade-detail' | 'playbooks' | 'reports';

interface SidebarProps {
  currentRoute: AppRoute;
  onNavigate: (path: string) => void;
  onOpenImport: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  totalTradesCount: number;
  startingBalance: number;
  currentEquity: number;
  totalNetPnl: number;
  onUpdateStartingBalance: (nextBalance: number) => Promise<void> | void;
  isGuest?: boolean;
  userDisplayName?: string | null;
  userEmail?: string | null;
  onSignOut?: () => void;
  onGuestSignIn?: () => void;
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
  startingBalance,
  currentEquity,
  totalNetPnl,
  onUpdateStartingBalance,
  isGuest,
  userDisplayName,
  userEmail,
  onSignOut,
  onGuestSignIn,
}: SidebarProps) {
  const effectiveRoute = currentRoute === 'trade-detail' ? 'trades' : currentRoute;
  const [editingBalance, setEditingBalance] = useState(false);
  const [balanceInput, setBalanceInput] = useState(() => String(startingBalance));
  const [savingBalance, setSavingBalance] = useState(false);

  useEffect(() => {
    if (!editingBalance) {
      setBalanceInput(String(startingBalance));
    }
  }, [startingBalance, editingBalance]);

  const handleSaveBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(balanceInput);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000000000) return;
    setSavingBalance(true);
    try {
      await onUpdateStartingBalance(Number(parsed.toFixed(2)));
      setEditingBalance(false);
    } finally {
      setSavingBalance(false);
    }
  };

  const content = (
    <div className="relative overflow-hidden flex flex-col h-full bg-[#F1E9F6] border-r border-[#241E2B]/15 w-[240px] select-none">
      {/* Sidebar Background Image */}
      <img
        src="/assets/aistudio/d.jpeg"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-[#FCF9FD]/42 via-[#F6E7EC]/20 to-[#E6E4F1]/45 pointer-events-none"
      />

      <div className="relative z-10 flex flex-col h-full">
        {/* Brand Header */}
        <div className="flex items-center justify-between gap-2 px-4 h-[72px] border-b border-[#241E2B]/12 bg-[#FFFDF9] backdrop-blur-xs shrink-0">
          <button
            onClick={() => {
              onNavigate('/dashboard');
              onCloseMobile();
            }}
            aria-label="Delta Zero Dashboard"
            className="flex items-center min-w-0 text-left cursor-pointer focus-visible:outline-none"
          >
            <BrandLogo size="sm" />
          </button>

          <button
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="lg:hidden p-1.5 rounded-xl text-[#564E63] hover:text-[#241E2B] hover:bg-[#F6E7EC] shrink-0"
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
            className="w-full font-display flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAF0D5]/95 hover:bg-[#F3E3B6] text-[#241E2B] border border-[#241E2B] text-xs font-semibold uppercase tracking-[0.08em] transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 shadow-[0_1px_4px_rgba(36,30,43,0.06)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#241E2B]"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Trades</span>
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-2 space-y-1.5 overflow-y-auto" aria-label="Primary Navigation">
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
                  'w-full font-display flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs uppercase tracking-[0.08em] transition-colors duration-150 cursor-pointer whitespace-nowrap backdrop-blur-xs',
                  isActive
                    ? 'bg-[#FCF9FD]/92 text-[#241E2B] font-semibold border border-[#241E2B]/22 shadow-[0_1px_4px_rgba(36,30,43,0.08)]'
                    : 'bg-[#FCF9FD]/45 text-[#241E2B] font-semibold hover:bg-[#FCF9FD]/72 border border-[#FCF9FD]/30'
                )}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={cn(
                      'w-4 h-4 shrink-0',
                      isActive ? 'text-[#241E2B]' : 'text-[#564E63]'
                    )}
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'trades' && (
                  <span className="font-mono text-[11px] text-[#564E63] tabular-nums">
                    {totalTradesCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Account Footer */}
        <div className="p-4 border-t border-[#241E2B]/12 bg-[#FFFDF9] backdrop-blur-xs space-y-2.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs text-[#564E63]">
              <span className="font-display uppercase tracking-wider text-[11px]">Account Equity</span>
              <span className="font-mono font-bold text-[#241E2B] tabular-nums">
                {formatCurrency(currentEquity)}
              </span>
            </div>

            {editingBalance ? (
              <form onSubmit={handleSaveBalance} className="flex items-center gap-1 pt-0.5">
                <span className="font-mono text-[11px] text-[#564E63]">$</span>
                <input
                  type="number"
                  min={0}
                  max={1000000000}
                  step="any"
                  value={balanceInput}
                  onChange={(e) => setBalanceInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setBalanceInput(String(startingBalance));
                      setEditingBalance(false);
                    }
                  }}
                  aria-label="Starting account balance"
                  autoFocus
                  className="w-full min-w-0 px-1.5 py-0.5 text-[11px] font-mono tabular-nums bg-[#FCF9FD] border border-[#241E2B]/25 rounded-md text-[#241E2B] focus:outline-none focus:border-[#241E2B]"
                />
                <button
                  type="submit"
                  disabled={savingBalance}
                  aria-label="Save starting balance"
                  title="Save starting balance"
                  className="p-1 rounded-md text-[#1D6B4B] hover:bg-[#DDF0E7] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={savingBalance}
                  onClick={() => {
                    setBalanceInput(String(startingBalance));
                    setEditingBalance(false);
                  }}
                  aria-label="Cancel editing starting balance"
                  title="Cancel"
                  className="p-1 rounded-md text-[#564E63] hover:bg-[#FDDEE4] hover:text-[#A93B4E] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                <button
                  type="button"
                  onClick={() => {
                    setBalanceInput(String(startingBalance));
                    setEditingBalance(true);
                  }}
                  title="Edit starting balance"
                  aria-label="Edit starting balance"
                  className="inline-flex items-center gap-1 text-[#564E63] hover:text-[#241E2B] transition-colors cursor-pointer group"
                >
                  <span>Base {formatCurrency(startingBalance)}</span>
                  <Pencil className="w-2.5 h-2.5 opacity-60 group-hover:opacity-100" />
                </button>
                <span
                  className={cn(
                    'font-medium',
                    totalNetPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                  )}
                >
                  {formatCurrency(totalNetPnl, { signed: true })}
                </span>
              </div>
            )}
          </div>
          {isGuest ? (
            <div className="space-y-2 pt-2 border-t border-[#241E2B]/10">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#241E2B] truncate">
                    Guest Mode
                  </div>
                  <div className="text-[10px] text-[#564E63] truncate">
                    Erases on close • Not saved
                  </div>
                </div>
                {onSignOut && (
                  <button
                    onClick={onSignOut}
                    title="Exit Guest Mode"
                    aria-label="Exit Guest Mode"
                    className="p-1.5 rounded-lg text-[#564E63] hover:text-[#A93B4E] hover:bg-[#FDDEE4] transition-colors cursor-pointer shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {onGuestSignIn && (
                <button
                  onClick={onGuestSignIn}
                  className="w-full font-display flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#D9D8EA] hover:bg-[#CEC1DB] text-[#241E2B] border border-[#241E2B]/22 text-[11px] font-semibold uppercase tracking-[0.06em] transition-colors cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign in to Save</span>
                </button>
              )}
            </div>
          ) : (
            onSignOut && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#241E2B]/10">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#241E2B] truncate">
                    {userDisplayName || 'Trader'}
                  </div>
                  {userEmail && (
                    <div className="text-[10px] text-[#564E63] truncate">{userEmail}</div>
                  )}
                </div>
                <button
                  onClick={onSignOut}
                  title="Sign out"
                  aria-label="Sign out"
                  className="p-1.5 rounded-lg text-[#564E63] hover:text-[#A93B4E] hover:bg-[#FDDEE4] transition-colors cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            )
          )}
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
            className="fixed inset-0 bg-[#241E2B]/30 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
