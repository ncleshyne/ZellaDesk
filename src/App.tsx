import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { LogIn, Menu, Upload } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { CsvImportModal } from './components/CsvImportModal';
import { Sidebar, type AppRoute } from './components/Sidebar';
import { Button } from './components/ui/Primitives';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import {
  clearTradesInFirestore,
  createPlaybookInFirestore,
  createTagInFirestore,
  DEFAULT_STARTING_BALANCE,
  deletePlaybookInFirestore,
  deleteTradeInFirestore,
  ensureWorkspaceAndSeed,
  importTradesToFirestore,
  mergeTradesInFirestore,
  subscribeWorkspaceData,
  updateStartingBalanceInFirestore,
  updateTradeInFirestore,
  upsertDailyJournalInFirestore,
  type DailyJournalWithMeta,
  type TradeWithMeta,
} from './lib/firestoreService';
import {
  createGuestSeedState,
  importTradesInMemory,
  mergeTradesInMemory,
  upsertDailyJournalInMemory,
} from './lib/guestSession';
import type { NormalizedExecution } from './lib/tradeParser';
import { DailyJournalPage } from './pages/DailyJournalPage';
import { DashboardPage } from './pages/DashboardPage';
import { PlaybooksPage } from './pages/PlaybooksPage';
import { ReportsPage } from './pages/ReportsPage';
import { TradeDetailPage } from './pages/TradeDetailPage';
import { TradesPage } from './pages/TradesPage';
import type {
  DashboardFilters,
  JournalMood,
  Playbook,
  Tag,
  Trade,
} from './types/trading';

function parseRoute(pathname: string): { route: AppRoute; tradeId: string | null } {
  if (pathname.startsWith('/trades/')) {
    const id = decodeURIComponent(pathname.slice('/trades/'.length));
    if (id) return { route: 'trade-detail', tradeId: id };
  }
  if (pathname === '/trades') return { route: 'trades', tradeId: null };
  if (pathname === '/journal') return { route: 'journal', tradeId: null };
  if (pathname === '/playbooks') return { route: 'playbooks', tradeId: null };
  if (pathname === '/reports') return { route: 'reports', tradeId: null };
  return { route: 'dashboard', tradeId: null };
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() => {
    const p = window.location.pathname;
    return p === '/' ? '/dashboard' : p;
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isGuest, setIsGuest] = useState(false);

  const [trades, setTrades] = useState<TradeWithMeta[]>([]);
  const [playbooks, setPlaybooks] = useState<Playbook[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [dailyJournals, setDailyJournals] = useState<DailyJournalWithMeta[]>([]);
  const [startingBalance, setStartingBalance] = useState<number>(DEFAULT_STARTING_BALANCE);
  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [filters, setFilters] = useState<DashboardFilters>({
    dateRange: 'ALL',
    symbol: 'ALL',
    setupTag: 'ALL',
    side: 'ALL',
  });

  if (fatalError) {
    throw fatalError;
  }

  const navigate = useCallback((nextPath: string) => {
    window.history.pushState({}, '', nextPath);
    setPathname(nextPath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPop = () => {
      const p = window.location.pathname;
      setPathname(p === '/' ? '/dashboard' : p);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setIsGuest(false);
        setLoading(true);
      } else {
        setTrades([]);
        setPlaybooks([]);
        setTags([]);
        setDailyJournals([]);
        setStartingBalance(DEFAULT_STARTING_BALANCE);
        setLoading(false);
      }
    });
    return () => unsub();
  }, []);

  const handleEnterGuestMode = useCallback(() => {
    const seed = createGuestSeedState();
    setTrades(seed.trades);
    setPlaybooks(seed.playbooks);
    setTags(seed.tags);
    setDailyJournals(seed.dailyJournals);
    setStartingBalance(seed.startingBalance);
    setLoading(false);
    setIsGuest(true);
  }, []);

  const handleExitGuestOrSignOut = useCallback(() => {
    if (isGuest && !user) {
      setIsGuest(false);
      setTrades([]);
      setPlaybooks([]);
      setTags([]);
      setDailyJournals([]);
      setStartingBalance(DEFAULT_STARTING_BALANCE);
      navigate('/dashboard');
      return;
    }
    void signOutUser();
  }, [isGuest, user, navigate]);

  const handleGuestSignIn = useCallback(async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = (err as Error).message || '';
      if (!msg.includes('popup-closed-by-user')) {
        setFatalError(err as Error);
      }
    }
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;

    let active = true;
    let unsubWorkspace: (() => void) | null = null;
    let tradesLoaded = false;

    ensureWorkspaceAndSeed(user.uid)
      .then(() => {
        if (!active) return;
        unsubWorkspace = subscribeWorkspaceData(user.uid, {
          onTrades: (nextTrades) => {
            if (!active) return;
            setTrades(nextTrades);
            if (!tradesLoaded) {
              tradesLoaded = true;
              setLoading(false);
            }
          },
          onPlaybooks: (nextPlaybooks) => {
            if (active) setPlaybooks(nextPlaybooks);
          },
          onTags: (nextTags) => {
            if (active) setTags(nextTags);
          },
          onDailyJournals: (nextJournals) => {
            if (active) setDailyJournals(nextJournals);
          },
          onStartingBalance: (nextBalance) => {
            if (active) setStartingBalance(nextBalance);
          },
          onError: (err) => {
            if (active) {
              setLoading(false);
              setFatalError(err);
            }
          },
        });
      })
      .catch((err) => {
        if (active) {
          setLoading(false);
          setFatalError(err as Error);
        }
      });

    return () => {
      active = false;
      if (unsubWorkspace) unsubWorkspace();
    };
  }, [authReady, user]);

  const { route, tradeId } = useMemo(() => parseRoute(pathname), [pathname]);

  const activeTrade = useMemo(
    () => (tradeId ? trades.find((t) => t.id === tradeId) || null : null),
    [trades, tradeId]
  );

  const symbols = useMemo(
    () => Array.from(new Set(trades.map((t) => t.symbol))).sort(),
    [trades]
  );

  const setupTags = useMemo(() => {
    const set = new Set<string>();
    for (const tag of tags) {
      if (tag.type === 'SETUP') set.add(tag.name);
    }
    for (const t of trades) {
      for (const s of t.setupTags) set.add(s);
    }
    return Array.from(set).sort();
  }, [tags, trades]);

  const totalNetPnl = useMemo(
    () => Number(trades.reduce((sum, t) => sum + t.netPnl, 0).toFixed(2)),
    [trades]
  );

  const currentEquity = useMemo(
    () => Number((startingBalance + totalNetPnl).toFixed(2)),
    [startingBalance, totalNetPnl]
  );

  const handleUpdateStartingBalance = useCallback(
    async (nextBalance: number) => {
      const safeBalance = Number(
        Math.min(1000000000, Math.max(0, Number(nextBalance) || 0)).toFixed(2)
      );
      setStartingBalance(safeBalance);
      if (isGuest && !user) {
        return;
      }
      if (!user) return;
      await updateStartingBalanceInFirestore(user.uid, safeBalance);
    },
    [isGuest, user]
  );

  const handleImportTrades = async (payload: {
    trades: Trade[];
    rawExecutions: NormalizedExecution[];
    appliedSetupTag: string;
  }) => {
    if (isGuest && !user) {
      const { nextTrades, nextTags, result } = importTradesInMemory(
        trades,
        tags,
        payload
      );
      setTrades(nextTrades);
      setTags(nextTags);
      return result;
    }
    if (!user) throw new Error('Please sign in first.');
    return importTradesToFirestore(user.uid, trades, tags, payload);
  };

  const handleUpdateTrade = async (
    id: string,
    payload: {
      playbookId?: string | null;
      setupTags?: string[];
      mistakeTags?: string[];
      rating?: number;
      journal?: {
        preMarketPlan: string;
        executionReview: string;
        psychologicalState: string;
        mood: JournalMood;
        screenshots: string[];
        checklistCompleted: string[];
      };
    }
  ) => {
    if (isGuest && !user) {
      setTrades((prev) =>
        prev.map((t) => {
          if (t.id !== id) return t;
          return {
            ...t,
            playbookId:
              payload.playbookId === undefined ? t.playbookId : payload.playbookId,
            setupTags: payload.setupTags ?? t.setupTags,
            mistakeTags: payload.mistakeTags ?? t.mistakeTags,
            rating: payload.rating ?? t.rating,
            journal: payload.journal
              ? {
                  id: t.journal?.id || `jrn_${t.id}`,
                  tradeId: t.id,
                  date: t.journal?.date || t.closeTime.slice(0, 10),
                  preMarketPlan: payload.journal.preMarketPlan,
                  executionReview: payload.journal.executionReview,
                  psychologicalState: payload.journal.psychologicalState,
                  mood: payload.journal.mood,
                  screenshots: payload.journal.screenshots.slice(0, 5),
                  checklistCompleted: payload.journal.checklistCompleted,
                  updatedAt: new Date().toISOString(),
                }
              : t.journal,
          };
        })
      );
      return;
    }
    if (!user) return;
    const target = trades.find((t) => t.id === id);
    if (!target) return;
    await updateTradeInFirestore(user.uid, target, payload);
  };

  const handleCreateTag = async (name: string, type: 'SETUP' | 'MISTAKE') => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (tags.some((t) => t.name === trimmed && t.type === type)) return;
    if (isGuest && !user) {
      setTags((prev) =>
        [
          ...prev,
          {
            id: `tag_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            name: trimmed.slice(0, 64),
            type,
            color: type === 'SETUP' ? '#6366F1' : '#EF4444',
          },
        ].sort((a, b) =>
          a.type === b.type
            ? a.name.localeCompare(b.name)
            : a.type.localeCompare(b.type)
        )
      );
      return;
    }
    if (!user) return;
    await createTagInFirestore(user.uid, name, type);
  };

  const handleCreatePlaybook = async (pb: Omit<Playbook, 'id' | 'createdAt'>) => {
    if (isGuest && !user) {
      const pbId = `pb_${Date.now().toString(36)}`;
      setPlaybooks((prev) => [
        ...prev,
        {
          id: pbId,
          name: pb.name.trim(),
          description: pb.description.trim(),
          marketType: pb.marketType.trim() || 'All Markets',
          timeframe: pb.timeframe.trim() || '5m / 15m',
          rules: pb.rules,
          createdAt: new Date().toISOString(),
        },
      ]);
      if (!tags.some((t) => t.name === pb.name.trim() && t.type === 'SETUP')) {
        setTags((prev) => [
          ...prev,
          {
            id: `tag_pb_${Date.now().toString(36)}`,
            name: pb.name.trim(),
            type: 'SETUP',
            color: '#6366F1',
          },
        ]);
      }
      return;
    }
    if (!user) return;
    await createPlaybookInFirestore(user.uid, pb, tags);
  };

  const handleDeletePlaybook = async (id: string) => {
    if (isGuest && !user) {
      setPlaybooks((prev) => prev.filter((pb) => pb.id !== id));
      return;
    }
    if (!user) return;
    await deletePlaybookInFirestore(user.uid, id);
  };

  const handleSaveDailyJournal = async (
    date: string,
    payload: {
      preMarketPlan: string;
      executionReview: string;
      psychologicalState: string;
      mood: JournalMood;
    }
  ) => {
    if (isGuest && !user) {
      setDailyJournals((prev) => upsertDailyJournalInMemory(prev, date, payload));
      return;
    }
    if (!user) return;
    await upsertDailyJournalInFirestore(user.uid, date, dailyJournals, payload);
  };

  const handleClearTrades = async (scope: 'sample' | 'all') => {
    if (isGuest && !user) {
      if (scope === 'all') {
        setTrades([]);
        setDailyJournals([]);
      } else {
        setTrades((prev) =>
          prev.filter((t) => !(Boolean(t.isSample) || /^trd_\d{3}$/.test(t.id)))
        );
        setDailyJournals((prev) =>
          prev.filter(
            (dj) => !(Boolean(dj.isSample) || /^daily_2026-/.test(dj.id))
          )
        );
      }
      return;
    }
    if (!user) return;
    await clearTradesInFirestore(user.uid, trades, dailyJournals, scope);
  };

  const handleDeleteTrade = async (id: string) => {
    if (isGuest && !user) {
      setTrades((prev) => prev.filter((t) => t.id !== id));
      navigate('/trades');
      return;
    }
    if (!user) return;
    await deleteTradeInFirestore(user.uid, id);
    navigate('/trades');
  };

  const handleMergeTrades = async (tradeIds: string[]) => {
    if (isGuest && !user) {
      setTrades((prev) => mergeTradesInMemory(prev, tradeIds));
      return;
    }
    if (!user) return;
    await mergeTradesInFirestore(user.uid, trades, tradeIds);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F1E9F6] text-[#241E2B] flex items-center justify-center p-6">
        <div className="font-brand text-2xl tracking-[0.01em] text-[#241E2B] animate-pulse">
          Delta Zero
        </div>
      </div>
    );
  }

  if (!user && !isGuest) {
    return <AuthScreen onContinueAsGuest={handleEnterGuestMode} />;
  }

  const headerTitle =
    route === 'dashboard'
      ? 'Performance Dashboard'
      : route === 'journal'
        ? 'Daily Journal'
        : route === 'trades'
          ? 'Trade Log'
          : route === 'trade-detail'
            ? activeTrade
              ? `Trade Replay / ${activeTrade.symbol}`
              : 'Trade Replay'
            : route === 'playbooks'
              ? 'Playbooks'
              : 'Reports & Analytics';

  return (
    <div className="min-h-screen bg-[#F1E9F6] text-[#241E2B] flex">
      <Sidebar
        currentRoute={route}
        onNavigate={navigate}
        onOpenImport={() => setImportModalOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        totalTradesCount={trades.length}
        startingBalance={startingBalance}
        currentEquity={currentEquity}
        totalNetPnl={totalNetPnl}
        onUpdateStartingBalance={handleUpdateStartingBalance}
        isGuest={isGuest && !user}
        userDisplayName={user?.displayName}
        userEmail={user?.email}
        onSignOut={handleExitGuestOrSignOut}
        onGuestSignIn={() => void handleGuestSignIn()}
      />

      <div className="flex-1 min-w-0 flex flex-col bg-[#D2EBEF]">
        {/* Top Bar */}
        <header className="h-[72px] px-6 border-b border-[#241E2B]/12 bg-[#FFFDF9] backdrop-blur-xs sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-xl text-[#564E63] hover:text-[#241E2B] hover:bg-[#FCF9FD]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-heading text-xl tracking-[0.01em] text-[#241E2B] truncate">
              {headerTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isGuest && !user && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleGuestSignIn()}
                className="hidden sm:inline-flex"
                title="Guest session is temporary and erases when closed"
              >
                <LogIn className="w-3.5 h-3.5 text-[#241E2B]" />
                <span>Sign in to Save</span>
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setImportModalOpen(true)}
            >
              <Upload className="w-3.5 h-3.5 text-[#241E2B]" />
              <span>Import CSV / XLSX</span>
            </Button>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 p-5 lg:p-6 max-w-[1600px] w-full mx-auto bg-[#D2EBEF]">
          {loading ? (
            <div className="space-y-5">
              <div className="h-12 bg-[#FCF9FD] border border-[#241E2B]/12 rounded-2xl animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-[148px] bg-[#FCF9FD] border border-[#241E2B]/12 rounded-2xl animate-pulse"
                  />
                ))}
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="h-[340px] bg-[#FCF9FD] border border-[#241E2B]/12 rounded-2xl animate-pulse" />
                <div className="h-[340px] bg-[#FCF9FD] border border-[#241E2B]/12 rounded-2xl animate-pulse" />
              </div>
            </div>
          ) : route === 'dashboard' ? (
            <DashboardPage
              trades={trades}
              startingBalance={startingBalance}
              filters={filters}
              onFiltersChange={setFilters}
              symbols={symbols}
              setupTags={setupTags}
              onSelectTrade={(id) => navigate(`/trades/${id}`)}
            />
          ) : route === 'trades' ? (
            <TradesPage
              trades={trades}
              filters={filters}
              onFiltersChange={setFilters}
              symbols={symbols}
              setupTags={setupTags}
              onSelectTrade={(id) => navigate(`/trades/${id}`)}
              onOpenImport={() => setImportModalOpen(true)}
              onClearTrades={handleClearTrades}
              onMergeTrades={handleMergeTrades}
            />
          ) : route === 'trade-detail' ? (
            activeTrade ? (
              <TradeDetailPage
                trade={activeTrade}
                playbooks={playbooks}
                tags={tags}
                onBack={() => navigate('/trades')}
                onUpdateTrade={handleUpdateTrade}
                onCreateTag={handleCreateTag}
                onDeleteTrade={handleDeleteTrade}
              />
            ) : (
              <div className="bg-[#FCF9FD] border border-[#241E2B]/15 rounded-2xl p-12 text-center">
                <p className="text-sm text-[#564E63]">Trade record not found.</p>
                <Button
                  variant="primary"
                  size="sm"
                  className="mt-4"
                  onClick={() => navigate('/trades')}
                >
                  Return to Trade Log
                </Button>
              </div>
            )
          ) : route === 'playbooks' ? (
            <PlaybooksPage
              playbooks={playbooks}
              trades={trades}
              onCreatePlaybook={handleCreatePlaybook}
              onDeletePlaybook={handleDeletePlaybook}
              onFilterByPlaybook={(setupName) => {
                setFilters((f) => ({ ...f, setupTag: setupName }));
                navigate('/trades');
              }}
            />
          ) : route === 'journal' ? (
            <DailyJournalPage
              trades={trades}
              dailyJournals={dailyJournals}
              onSaveDailyJournal={handleSaveDailyJournal}
              onSelectTrade={(id) => navigate(`/trades/${id}`)}
            />
          ) : (
            <ReportsPage
              trades={trades}
              filters={filters}
              onFiltersChange={setFilters}
              symbols={symbols}
              setupTags={setupTags}
            />
          )}
        </main>
      </div>

      <CsvImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        playbooks={playbooks}
        setupTags={setupTags}
        onImportConfirm={handleImportTrades}
      />
    </div>
  );
}
