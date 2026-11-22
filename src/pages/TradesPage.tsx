import { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ChevronRight,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { filterTrades } from '../lib/analytics';
import {
  cn,
  formatCurrency,
  formatDateTimeShort,
  formatPercent,
  formatPrice,
  formatRMultiple,
} from '../lib/utils';
import type { DashboardFilters, Trade, TradeStatus } from '../types/trading';
import { FilterBar } from '../components/FilterBar';
import { Button, SurfaceCard } from '../components/ui/Primitives';

interface TradesPageProps {
  trades: Trade[];
  filters: DashboardFilters;
  onFiltersChange: (next: DashboardFilters) => void;
  symbols: string[];
  setupTags: string[];
  onSelectTrade: (tradeId: string) => void;
  onOpenImport: () => void;
  onClearTrades: (scope: 'sample' | 'all') => Promise<void>;
}

type SortKey = 'closeTime' | 'netPnl' | 'netRoi' | 'rMultiple' | 'symbol';

export function TradesPage({
  trades,
  filters,
  onFiltersChange,
  symbols,
  setupTags,
  onSelectTrade,
  onOpenImport,
  onClearTrades,
}: TradesPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TradeStatus>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('closeTime');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const sampleTradesCount = useMemo(
    () => trades.filter((t) => /^trd_\d{3}$/.test(t.id)).length,
    [trades]
  );

  const referenceNow = useMemo(
    () => (trades.length > 0 ? new Date(trades[0].closeTime) : new Date()),
    [trades]
  );

  const displayedTrades = useMemo(() => {
    const base = filterTrades(trades, filters, referenceNow);
    const q = searchQuery.trim().toLowerCase();

    const filtered = base.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.symbol.toLowerCase().includes(q) ||
        t.setupTags.some((s) => s.toLowerCase().includes(q)) ||
        t.mistakeTags.some((m) => m.toLowerCase().includes(q)) ||
        t.broker.toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'closeTime') {
        cmp = new Date(a.closeTime).getTime() - new Date(b.closeTime).getTime();
      } else if (sortKey === 'symbol') {
        cmp = a.symbol.localeCompare(b.symbol);
      } else {
        cmp = a[sortKey] - b[sortKey];
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [trades, filters, referenceNow, searchQuery, statusFilter, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  return (
    <div className="space-y-4">
      <FilterBar
        filters={filters}
        onChange={onFiltersChange}
        symbols={symbols}
        setupTags={setupTags}
      />

      {/* Table Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#8B827E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ticker, setup, mistake..."
              className="bg-[#FFFDF9] border border-[#1E1B18]/20 rounded-xl pl-9 pr-3 py-2 text-xs text-[#1E1B18] placeholder:text-[#8B827E] w-[240px] focus:outline-none focus:ring-2 focus:ring-[#1E1B18]"
            />
          </div>

          <div className="flex items-center gap-1 bg-[#FFFDF9] border border-[#1E1B18]/15 rounded-xl p-1">
            {(['ALL', 'WIN', 'LOSS', 'BREAKEVEN'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={cn(
                  'px-2.5 py-1 font-display text-[11px] font-semibold uppercase tracking-[0.06em] rounded-lg transition-colors cursor-pointer whitespace-nowrap',
                  statusFilter === st
                    ? 'bg-[#1E1B18] text-[#FFFDF9]'
                    : 'text-[#544D4A] hover:text-[#1E1B18]'
                )}
              >
                {st === 'ALL' ? 'All Outcomes' : st === 'BREAKEVEN' ? 'Breakeven' : st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-xs font-mono text-[#544D4A] tabular-nums">
            {displayedTrades.length} trades shown
          </span>
          {trades.length > 0 && (
            <Button
              variant="danger"
              size="sm"
              onClick={() => setClearModalOpen(true)}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{sampleTradesCount > 0 ? 'Clear Sample Data' : 'Clear All'}</span>
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={onOpenImport}>
            <Upload className="w-3.5 h-3.5" />
            <span>Import CSV</span>
          </Button>
        </div>
      </div>

      {/* Trade Table */}
      <SurfaceCard className="overflow-hidden">
        {displayedTrades.length === 0 ? (
          <div className="py-16 text-center px-6">
            <p className="font-display text-sm font-semibold uppercase tracking-[0.04em] text-[#1E1B18]">
              No trades match your filters
            </p>
            <p className="text-xs text-[#544D4A] mt-1">
              Try clearing your filter criteria or import new broker executions via CSV.
            </p>
            <Button variant="primary" size="sm" className="mt-4" onClick={onOpenImport}>
              Import Trades
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E1B18]/15 bg-[#FBEBF0] font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-[#544D4A]">
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('closeTime')}
                      className="inline-flex items-center gap-1 hover:text-[#1E1B18] cursor-pointer uppercase"
                    >
                      Open Date/Time
                      <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('symbol')}
                      className="inline-flex items-center gap-1 hover:text-[#1E1B18] cursor-pointer uppercase"
                    >
                      Symbol
                      <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">Side</th>
                  <th className="py-3 px-4 whitespace-nowrap">Setup Tags</th>
                  <th className="py-3 px-4 whitespace-nowrap">Mistake Tags</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Entry</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Exit</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('netPnl')}
                      className="inline-flex items-center gap-1 hover:text-[#1E1B18] cursor-pointer uppercase"
                    >
                      Net P&amp;L
                      <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('netRoi')}
                      className="inline-flex items-center gap-1 hover:text-[#1E1B18] cursor-pointer uppercase"
                    >
                      Net ROI
                      <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('rMultiple')}
                      className="inline-flex items-center gap-1 hover:text-[#1E1B18] cursor-pointer uppercase"
                    >
                      R-Mult
                      <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E1B18]/10 text-xs">
                {displayedTrades.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => onSelectTrade(t.id)}
                    className="hover:bg-[#FAF4EE] transition-colors cursor-pointer group h-[44px]"
                  >
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={cn(
                          'inline-block font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md border',
                          t.status === 'WIN'
                            ? 'bg-[#DCECE1] text-[#1D6B4B] border-[#94BEA3]'
                            : t.status === 'LOSS'
                              ? 'bg-[#FCE0D8] text-[#B9443A] border-[#E8A598]'
                              : 'bg-[#DCE1F2]/70 text-[#544D4A] border-[#B4BEDE]'
                        )}
                      >
                        {t.status === 'BREAKEVEN' ? 'BE' : t.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#544D4A] tabular-nums whitespace-nowrap">
                      {formatDateTimeShort(t.openTime)}
                    </td>
                    <td className="py-2.5 px-4 font-display font-semibold tracking-[0.04em] text-[#1E1B18] whitespace-nowrap">
                      {t.symbol}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-4 font-mono font-semibold whitespace-nowrap',
                        t.side === 'LONG' ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
                      )}
                    >
                      {t.side}
                    </td>
                    <td className="py-2.5 px-4 max-w-[180px]">
                      {t.setupTags.length > 0 ? (
                        <span className="text-[#1E1B18] truncate block">
                          {t.setupTags.join(' · ')}
                        </span>
                      ) : (
                        <span className="text-[#8B827E]">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 max-w-[170px]">
                      {t.mistakeTags.length > 0 ? (
                        <span className="text-[#B9443A] truncate block">
                          {t.mistakeTags.join(' · ')}
                        </span>
                      ) : (
                        <span className="text-[#8B827E]">None</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-[#1E1B18] tabular-nums whitespace-nowrap">
                      {formatPrice(t.entryPrice, t.assetClass, t.symbol)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-[#1E1B18] tabular-nums whitespace-nowrap">
                      {formatPrice(t.exitPrice, t.assetClass, t.symbol)}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap',
                        t.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
                      )}
                    >
                      {formatCurrency(t.netPnl, { signed: true })}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap',
                        t.netRoi >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
                      )}
                    >
                      {formatPercent(t.netRoi)}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-4 text-right font-mono font-medium tabular-nums whitespace-nowrap',
                        t.rMultiple >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
                      )}
                    >
                      {formatRMultiple(t.rMultiple)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <ChevronRight className="w-4 h-4 text-[#8B827E] group-hover:text-[#1E1B18] inline-block transition-colors" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>

      {clearModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[#1E1B18]/35 backdrop-blur-xs"
            onClick={() => !clearing && setClearModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md bg-[#FFFDF9] border border-[#1E1B18]/20 rounded-2xl overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#1E1B18]/12 bg-[#FAF4EE]">
              <h3 className="font-display text-base font-semibold uppercase tracking-[0.04em] text-[#1E1B18]">
                Clear Trading Data
              </h3>
              <button
                onClick={() => !clearing && setClearModalOpen(false)}
                aria-label="Close dialog"
                className="p-1.5 rounded-xl text-[#544D4A] hover:text-[#1E1B18] hover:bg-[#FBEBF0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-[#544D4A] leading-relaxed">
              <p>
                Choose whether to remove only the pre-loaded sample trades (keeping any CSV trades you imported) or wipe your entire trade ledger.
              </p>
              <div className="space-y-2 pt-2">
                {sampleTradesCount > 0 && (
                  <button
                    disabled={clearing}
                    onClick={async () => {
                      setClearing(true);
                      try {
                        await onClearTrades('sample');
                        setClearModalOpen(false);
                      } finally {
                        setClearing(false);
                      }
                    }}
                    className="w-full text-left p-3.5 rounded-xl bg-[#FBEBF0]/60 hover:bg-[#FBEBF0] border border-[#1E1B18]/18 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <div className="font-display font-semibold text-[#1E1B18]">
                      Clear Sample Data Only ({sampleTradesCount} demo trades)
                    </div>
                    <div className="text-[11px] text-[#544D4A] mt-0.5">
                      Removes pre-seeded demo trades &amp; demo journal entries while preserving your imported trades.
                    </div>
                  </button>
                )}

                <button
                  disabled={clearing}
                  onClick={async () => {
                    setClearing(true);
                    try {
                      await onClearTrades('all');
                      setClearModalOpen(false);
                    } finally {
                      setClearing(false);
                    }
                  }}
                  className="w-full text-left p-3.5 rounded-xl bg-[#FCE0D8] hover:bg-[#FAD2C7] border border-[#E8A598] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <div className="font-display font-semibold text-[#B9443A]">
                    Clear All Trades &amp; Executions ({trades.length} total)
                  </div>
                  <div className="text-[11px] text-[#7D3C4E] mt-0.5">
                    Deletes all trades, executions, and journal entries for a completely blank account.
                  </div>
                </button>
              </div>
            </div>

            <div className="flex justify-end px-5 py-3.5 border-t border-[#1E1B18]/12 bg-[#FAF4EE]">
              <Button
                variant="ghost"
                size="sm"
                disabled={clearing}
                onClick={() => setClearModalOpen(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
