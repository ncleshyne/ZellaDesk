import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, Upload } from 'lucide-react';
import { CsvImportModal } from './components/CsvImportModal';
import { Sidebar, type AppRoute } from './components/Sidebar';
import { Button } from './components/ui/Primitives';
import type { NormalizedExecution } from './lib/tradeParser';
import { DailyJournalPage } from './pages/DailyJournalPage';
import { DashboardPage } from './pages/DashboardPage';
import { PlaybooksPage } from './pages/PlaybooksPage';
import { ReportsPage } from './pages/ReportsPage';
import { TradeDetailPage } from './pages/TradeDetailPage';
import { TradesPage } from './pages/TradesPage';
import type {
  DashboardFilters,
  JournalEntry,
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

  const [trades, setTrades] = useState<Trade[]>([]);
  const [playbooks, setPlaybooks] = useState<Playbook[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [dailyJournals, setDailyJournals] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState<DashboardFilters>({
    dateRange: 'ALL',
    symbol: 'ALL',
    setupTag: 'ALL',
    side: 'ALL',
  });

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
    let active = true;
    fetch('/api/bootstrap')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setTrades(data.trades || []);
        setPlaybooks(data.playbooks || []);
        setTags(data.tags || []);
        setDailyJournals(data.dailyJournals || []);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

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

  const handleImportTrades = async (payload: {
    trades: Trade[];
    rawExecutions: NormalizedExecution[];
    appliedSetupTag: string;
  }) => {
    const res = await fetch('/api/trades/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Import failed');
    }
    const data = await res.json();
    setTrades(data.trades);
    if (Array.isArray(data.tags)) {
      setTags(data.tags);
    }
    return {
      importedCount: Number(data.importedCount ?? 0),
      skippedDuplicates: Number(data.skippedDuplicates ?? 0),
      rawExecutionsSaved: Number(data.rawExecutionsSaved ?? 0),
    };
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
    const res = await fetch(`/api/trades/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const updated: Trade = await res.json();
      setTrades((prev) => prev.map((t) => (t.id === id ? updated : t)));
    }
  };

  const handleCreateTag = async (name: string, type: 'SETUP' | 'MISTAKE') => {
    const res = await fetch('/api/tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, type }),
    });
    if (res.ok) {
      const created: Tag = await res.json();
      setTags((prev) =>
        prev.some((t) => t.name === created.name && t.type === created.type)
          ? prev
          : [...prev, created]
      );
    }
  };

  const handleCreatePlaybook = async (pb: Omit<Playbook, 'id' | 'createdAt'>) => {
    const res = await fetch('/api/playbooks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pb),
    });
    if (res.ok) {
      const created: Playbook = await res.json();
      setPlaybooks((prev) => [...prev, created]);
    }
  };

  const handleDeletePlaybook = async (id: string) => {
    const res = await fetch(`/api/playbooks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setPlaybooks((prev) => prev.filter((p) => p.id !== id));
    }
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
    const res = await fetch(`/api/daily-journals/${encodeURIComponent(date)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const updated: JournalEntry = await res.json();
      setDailyJournals((prev) => {
        const exists = prev.some((j) => j.date === date);
        return exists
          ? prev.map((j) => (j.date === date ? updated : j))
          : [updated, ...prev];
      });
    }
  };

  const handleClearTrades = async (scope: 'sample' | 'all') => {
    const res = await fetch(`/api/trades?scope=${scope}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const data = await res.json();
      setTrades(data.trades || []);
      setDailyJournals(data.dailyJournals || []);
    }
  };

  const handleDeleteTrade = async (id: string) => {
    const res = await fetch(`/api/trades/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setTrades((prev) => prev.filter((t) => t.id !== id));
      navigate('/trades');
    }
  };

  const handleMergeTrades = async (tradeIds: string[]) => {
    const res = await fetch('/api/trades/merge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tradeIds }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Unable to merge selected trades.');
    }
    if (Array.isArray(data.trades)) {
      setTrades(data.trades);
    }
  };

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
    <div className="min-h-screen bg-[#FBEBF0] text-[#1E1B18] flex">
      <Sidebar
        currentRoute={route}
        onNavigate={navigate}
        onOpenImport={() => setImportModalOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        totalTradesCount={trades.length}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-16 px-6 border-b border-[#1E1B18]/12 bg-[#FBEBF0]/95 backdrop-blur-xs sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-xl text-[#544D4A] hover:text-[#1E1B18] hover:bg-[#FFFDF9]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-sm font-semibold uppercase tracking-[0.12em] text-[#1E1B18] truncate">
              {headerTitle}
            </h1>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setImportModalOpen(true)}
          >
            <Upload className="w-3.5 h-3.5 text-[#1E1B18]" />
            <span>Import CSV</span>
          </Button>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 p-5 lg:p-6 max-w-[1600px] w-full mx-auto">
          {loading ? (
            <div className="space-y-5">
              <div className="h-12 bg-[#FFFDF9] border border-[#1E1B18]/12 rounded-2xl animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-[148px] bg-[#FFFDF9] border border-[#1E1B18]/12 rounded-2xl animate-pulse"
                  />
                ))}
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="h-[340px] bg-[#FFFDF9] border border-[#1E1B18]/12 rounded-2xl animate-pulse" />
                <div className="h-[340px] bg-[#FFFDF9] border border-[#1E1B18]/12 rounded-2xl animate-pulse" />
              </div>
            </div>
          ) : route === 'dashboard' ? (
            <DashboardPage
              trades={trades}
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
              <div className="bg-[#FFFDF9] border border-[#1E1B18]/15 rounded-2xl p-12 text-center">
                <p className="text-sm text-[#544D4A]">Trade record not found.</p>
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
