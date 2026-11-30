import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownUp,
  ChevronRight,
  Layers,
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
  onMergeTrades: (tradeIds: string[]) => Promise<void>;
}

type SortKey = 'closeTime' | 'netPnl' | 'netRoi' | 'rMultiple' | 'symbol';

function countEntryLegs(trade: Trade): number {
  return trade.executions.filter(
    (ex) =>
      ex.direction === 'IN' ||
      (!ex.direction &&
        ((trade.side === 'LONG' && ex.side === 'BUY') ||
          (trade.side === 'SHORT' && ex.side === 'SELL')))
  ).length;
}

export function TradesPage({
  trades,
  filters,
  onFiltersChange,
  symbols,
  setupTags,
  onSelectTrade,
  onOpenImport,
  onClearTrades,
  onMergeTrades,
}: TradesPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TradeStatus>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('closeTime');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [merging, setMerging] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);

  const sampleTradesCount = useMemo(
    () => trades.filter((t) => Boolean(t.isSample) || /^trd_\d{3}$/.test(t.id)).length,
    [trades]
  );

  const referenceNow = useMemo(() => {
    if (trades.length > 0) {
      const maxMs = Math.max(...trades.map((t) => new Date(t.closeTime).getTime()));
      return new Date(maxMs);
    }
    return new Date();
  }, [trades]);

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

  const selectedTrades = useMemo(
    () => selectedIds.map((id) => trades.find((t) => t.id === id)).filter((t): t is Trade => Boolean(t)),
    [selectedIds, trades]
  );

  const canMerge = useMemo(() => {
    if (selectedTrades.length < 2) return false;
    const sym = selectedTrades[0].symbol.toUpperCase();
    const side = selectedTrades[0].side;
    return selectedTrades.every((t) => t.symbol.toUpperCase() === sym && t.side === side);
  }, [selectedTrades]);

  const toggleRowSelection = (id: string) => {
    setMergeError(null);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const allVisibleSelected =
    displayedTrades.length > 0 &&
    displayedTrades.every((t) => selectedIds.includes(t.id));

  const toggleSelectAllVisible = () => {
    setMergeError(null);
    if (allVisibleSelected) {
      const visibleSet = new Set(displayedTrades.map((t) => t.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const merged = new Set(selectedIds);
      for (const t of displayedTrades) merged.add(t.id);
      setSelectedIds(Array.from(merged));
    }
  };

  const handleMergeClick = async () => {
    if (!canMerge || merging) return;
    setMerging(true);
    setMergeError(null);
    try {
      await onMergeTrades(selectedTrades.map((t) => t.id));
      setSelectedIds([]);
    } catch (err) {
      setMergeError((err as Error).message || 'Unable to merge trades.');
    } finally {
      setMerging(false);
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
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <div className="relative w-full sm:w-auto">
            <Search className="w-4 h-4 text-[#847B92] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ticker, setup, mistake..."
              className="bg-[#FCF9FD] border border-[#241E2B]/20 rounded-xl pl-9 pr-3 py-2 text-xs text-[#241E2B] placeholder:text-[#847B92] w-full sm:w-[240px] focus:outline-none focus:ring-2 focus:ring-[#241E2B]"
            />
          </div>

          <div className="flex items-center gap-1 bg-[#FCF9FD] border border-[#241E2B]/15 rounded-xl p-1 overflow-x-auto max-w-full">
            {(['ALL', 'WIN', 'LOSS', 'BREAKEVEN'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={cn(
                  'px-2.5 py-1 font-display text-[11px] font-semibold uppercase tracking-[0.06em] rounded-lg transition-colors cursor-pointer whitespace-nowrap',
                  statusFilter === st
                    ? 'bg-[#241E2B] text-[#FCF9FD]'
                    : 'text-[#564E63] hover:text-[#241E2B]'
                )}
              >
                {st === 'ALL' ? 'All Outcomes' : st === 'BREAKEVEN' ? 'Breakeven' : st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-xs font-mono text-[#564E63] tabular-nums">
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

      {/* Selection / Merge Bar */}
      {(selectedTrades.length > 0 || mergeError) && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FCF9FD] border border-[#241E2B]/18 rounded-2xl px-4 py-2.5 shadow-[0_2px_10px_rgba(30,27,24,0.04)]">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <Layers className="w-4 h-4 text-[#241E2B]" />
            <span className="font-mono font-semibold text-[#241E2B] tabular-nums">
              {selectedTrades.length} selected
            </span>
            {selectedTrades.length === 1 && (
              <span className="text-[#564E63]">
                Select 1+ more trades with the same symbol &amp; side to merge into a Martingale basket.
              </span>
            )}
            {selectedTrades.length >= 2 && !canMerge && (
              <span className="inline-flex items-center gap-1.5 text-[#8C5A16] bg-[#FAF0D5] border border-[#DFCF9F] rounded-lg px-2.5 py-1 font-medium">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                Select trades with same symbol &amp; side to merge
              </span>
            )}
            {mergeError && (
              <span className="inline-flex items-center gap-1.5 text-[#A93B4E] bg-[#FDDEE4] border border-[#DFADB6] rounded-lg px-2.5 py-1 font-medium">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {mergeError}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {selectedTrades.length >= 2 && canMerge && (
              <Button
                variant="primary"
                size="sm"
                disabled={merging}
                onClick={handleMergeClick}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>
                  {merging ? 'Merging...' : `Merge into 1 Trade (${selectedTrades.length})`}
                </span>
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              disabled={merging}
              onClick={() => {
                setSelectedIds([]);
                setMergeError(null);
              }}
            >
              Clear
            </Button>
          </div>
        </div>
      )}

      {/* Trade Table */}
      <SurfaceCard className="overflow-hidden">
        {displayedTrades.length === 0 ? (
          <div className="py-16 text-center px-6">
            <p className="font-display text-sm font-semibold uppercase tracking-[0.04em] text-[#241E2B]">
              No trades match your filters
            </p>
            <p className="text-xs text-[#564E63] mt-1">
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
                <tr className="border-b border-[#241E2B]/15 bg-[#F1E9F6] font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-[#564E63]">
                  <th className="py-3 pl-4 pr-2 w-9">
                    <input
                      type="checkbox"
                      aria-label="Select all visible trades"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      className="accent-[#241E2B] rounded cursor-pointer align-middle"
                    />
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('closeTime')}
                      className="inline-flex items-center gap-1 hover:text-[#241E2B] cursor-pointer uppercase"
                    >
                      Open Date/Time
                      <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('symbol')}
                      className="inline-flex items-center gap-1 hover:text-[#241E2B] cursor-pointer uppercase"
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
                      className="inline-flex items-center gap-1 hover:text-[#241E2B] cursor-pointer uppercase"
                    >
                      Net P&amp;L
                      <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('netRoi')}
                      className="inline-flex items-center gap-1 hover:text-[#241E2B] cursor-pointer uppercase"
                    >
                      Net ROI
                      <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('rMultiple')}
                      className="inline-flex items-center gap-1 hover:text-[#241E2B] cursor-pointer uppercase"
                    >
                      R-Mult
                      <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#241E2B]/10 text-xs">
                {displayedTrades.map((t) => {
                  const entryLegs = countEntryLegs(t);
                  const isSelected = selectedIds.includes(t.id);
                  return (
                  <tr
                    key={t.id}
                    onClick={() => onSelectTrade(t.id)}
                    className={cn(
                      'hover:bg-[#F6E7EC] transition-colors cursor-pointer group h-[44px]',
                      isSelected && 'bg-[#D9D8EA]/25'
                    )}
                  >
                    <td
                      className="py-2.5 pl-4 pr-2 w-9"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select ${t.symbol} trade`}
                        checked={isSelected}
                        onChange={() => toggleRowSelection(t.id)}
                        className="accent-[#241E2B] rounded cursor-pointer align-middle"
                      />
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={cn(
                          'inline-block font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md border',
                          t.status === 'WIN'
                            ? 'bg-[#DCEBE6] text-[#1D6B4B] border-[#9BC3B5]'
                            : t.status === 'LOSS'
                              ? 'bg-[#FDDEE4] text-[#A93B4E] border-[#DFADB6]'
                              : 'bg-[#D9D8EA]/70 text-[#564E63] border-[#B7B3D2]'
                        )}
                      >
                        {t.status === 'BREAKEVEN' ? 'BE' : t.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#564E63] tabular-nums whitespace-nowrap">
                      {formatDateTimeShort(t.openTime)}
                    </td>
                    <td className="py-2.5 px-4 font-display font-semibold tracking-[0.04em] text-[#241E2B] whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span>{t.symbol}</span>
                        {entryLegs > 1 && (
                          <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-[#D9D8EA] border border-[#241E2B]/20 text-[#241E2B] tracking-normal">
                            {entryLegs} pos
                          </span>
                        )}
                      </div>
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-4 font-mono font-semibold whitespace-nowrap',
                        t.side === 'LONG' ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                      )}
                    >
                      {t.side}
                    </td>
                    <td className="py-2.5 px-4 max-w-[180px]">
                      {t.setupTags.length > 0 ? (
                        <span className="text-[#241E2B] truncate block">
                          {t.setupTags.join(' · ')}
                        </span>
                      ) : (
                        <span className="text-[#847B92]">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 max-w-[170px]">
                      {t.mistakeTags.length > 0 ? (
                        <span className="text-[#A93B4E] truncate block">
                          {t.mistakeTags.join(' · ')}
                        </span>
                      ) : (
                        <span className="text-[#847B92]">None</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-[#241E2B] tabular-nums whitespace-nowrap">
                      {formatPrice(t.entryPrice, t.assetClass, t.symbol)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-[#241E2B] tabular-nums whitespace-nowrap">
                      {formatPrice(t.exitPrice, t.assetClass, t.symbol)}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap',
                        t.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                      )}
                    >
                      {formatCurrency(t.netPnl, { signed: true })}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap',
                        t.netRoi >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                      )}
                    >
                      {formatPercent(t.netRoi)}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-4 text-right font-mono font-medium tabular-nums whitespace-nowrap',
                        t.rMultiple >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                      )}
                    >
                      {formatRMultiple(t.rMultiple)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <ChevronRight className="w-4 h-4 text-[#847B92] group-hover:text-[#241E2B] inline-block transition-colors" />
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>

      {clearModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[#241E2B]/35 backdrop-blur-xs"
            onClick={() => !clearing && setClearModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md bg-[#FCF9FD] border border-[#241E2B]/20 rounded-2xl overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#241E2B]/12 bg-[#F6E7EC]">
              <h3 className="font-heading text-lg tracking-[0.01em] text-[#241E2B]">
                Clear Trading Data
              </h3>
              <button
                onClick={() => !clearing && setClearModalOpen(false)}
                aria-label="Close dialog"
                className="p-1.5 rounded-xl text-[#564E63] hover:text-[#241E2B] hover:bg-[#F1E9F6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-[#564E63] leading-relaxed">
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
                    className="w-full text-left p-3.5 rounded-xl bg-[#F1E9F6]/60 hover:bg-[#F1E9F6] border border-[#241E2B]/18 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <div className="font-display font-semibold text-[#241E2B]">
                      Clear Sample Data Only ({sampleTradesCount} demo trades)
                    </div>
                    <div className="text-[11px] text-[#564E63] mt-0.5">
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
                  className="w-full text-left p-3.5 rounded-xl bg-[#FDDEE4] hover:bg-[#F2C7D8] border border-[#DFADB6] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <div className="font-display font-semibold text-[#A93B4E]">
                    Clear All Trades &amp; Executions ({trades.length} total)
                  </div>
                  <div className="text-[11px] text-[#6D4E77] mt-0.5">
                    Deletes all trades, executions, and journal entries for a completely blank account.
                  </div>
                </button>
              </div>
            </div>

            <div className="flex justify-end px-5 py-3.5 border-t border-[#241E2B]/12 bg-[#F6E7EC]">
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
