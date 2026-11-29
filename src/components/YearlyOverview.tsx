import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { computeYearlyOverview } from '../lib/analytics';
import { cn, formatCurrency } from '../lib/utils';
import type { Trade } from '../types/trading';
import { SurfaceCard } from './ui/Primitives';

interface YearlyOverviewProps {
  trades: Trade[];
  onInspectMonth?: (year: number, monthIndex: number) => void;
}

export function YearlyOverview({ trades, onInspectMonth }: YearlyOverviewProps) {
  const defaultYear = useMemo(() => {
    if (trades.length > 0) {
      const latestMs = Math.max(...trades.map((t) => new Date(t.closeTime).getTime()));
      return new Date(latestMs).getFullYear();
    }
    return new Date().getFullYear();
  }, [trades]);

  const [selectedYear, setSelectedYear] = useState<number>(defaultYear);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);

  const overview = useMemo(
    () => computeYearlyOverview(trades, selectedYear),
    [trades, selectedYear]
  );

  // Highlight either user's clicked month or default to the latest active month for visual focus
  const effectiveSelectedMonth = useMemo(() => {
    if (selectedMonth !== null) return selectedMonth;
    const activeMonths = overview.months.filter((m) => m.trades > 0);
    if (activeMonths.length === 0) return null;
    return activeMonths[activeMonths.length - 1].monthIndex;
  }, [selectedMonth, overview.months]);

  const maxAbsPnl = useMemo(() => {
    const vals = overview.months.map((m) => Math.abs(m.netPnl));
    return Math.max(1, ...vals);
  }, [overview.months]);

  const inspectedMonth =
    effectiveSelectedMonth !== null ? overview.months[effectiveSelectedMonth] : null;

  const handleMonthClick = (monthIndex: number) => {
    setSelectedMonth((prev) => (prev === monthIndex ? null : monthIndex));
    onInspectMonth?.(overview.year, monthIndex);
  };

  return (
    <SurfaceCard className="overflow-hidden">
      {/* Header */}
      <div className="px-5 pt-5 pb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A]">
            Macro Summary
          </div>
          <div className="flex items-center gap-2.5 mt-0.5">
            <h3 className="font-heading text-xl text-[#1E1B18] tracking-[0.01em]">
              {overview.year} Performance Overview
            </h3>
            <div className="inline-flex items-center gap-0.5 ml-1">
              <button
                type="button"
                aria-label="Previous year"
                onClick={() => {
                  setSelectedYear((y) => y - 1);
                  setSelectedMonth(null);
                }}
                className="p-1.5 rounded-lg text-[#544D4A] hover:text-[#1E1B18] hover:bg-[#FBEBF0] transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next year"
                onClick={() => {
                  setSelectedYear((y) => y + 1);
                  setSelectedMonth(null);
                }}
                className="p-1.5 rounded-lg text-[#544D4A] hover:text-[#1E1B18] hover:bg-[#FBEBF0] transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <p className="text-xs text-[#544D4A]">
          A full-year view of consistency, activity and outcomes.
        </p>
      </div>

      {/* 4-Column Summary Strip (flat hairline dividers, single elevation) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-[#1E1B18]/12 divide-y lg:divide-y-0 lg:divide-x divide-[#1E1B18]/12 bg-[#FAF4EE]/60">
        <div className="px-5 py-4">
          <div className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A]">
            Yearly Net P&amp;L
          </div>
          <div
            className={cn(
              'font-mono text-xl sm:text-2xl font-bold tabular-nums mt-1.5',
              overview.yearlyNetPnl > 0
                ? 'text-[#1D6B4B]'
                : overview.yearlyNetPnl < 0
                  ? 'text-[#B9443A]'
                  : 'text-[#1E1B18]'
            )}
          >
            {formatCurrency(overview.yearlyNetPnl, { signed: true })}
          </div>
        </div>

        <div className="px-5 py-4 border-l border-[#1E1B18]/12 lg:border-l-0">
          <div className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A]">
            Total Trades
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-[#1E1B18] tabular-nums mt-1.5">
            {overview.totalTrades.toLocaleString('en-US')}
          </div>
          <div className="text-xs text-[#544D4A] mt-0.5 font-mono tabular-nums">
            {overview.activeMonths} Active {overview.activeMonths === 1 ? 'Month' : 'Months'}
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A]">
            Win Rate
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-[#1E1B18] tabular-nums mt-1.5">
            {overview.totalTrades > 0 ? `${overview.winRate.toFixed(1)}%` : '0.0%'}
          </div>
          <div className="text-xs text-[#544D4A] mt-0.5 font-mono tabular-nums">
            {overview.wins}W · {overview.losses}L
          </div>
        </div>

        <div className="px-5 py-4 border-l border-[#1E1B18]/12 lg:border-l-0">
          <div className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A]">
            Best Month
          </div>
          {overview.bestMonth ? (
            <>
              <div className="font-display text-xl sm:text-2xl font-bold text-[#1E1B18] tracking-tight mt-1.5 truncate">
                {overview.bestMonth.fullLabel}
              </div>
              <div
                className={cn(
                  'font-mono text-xs font-semibold tabular-nums mt-0.5',
                  overview.bestMonth.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
                )}
              >
                {formatCurrency(overview.bestMonth.netPnl, { signed: true })}
              </div>
            </>
          ) : (
            <div className="font-display text-xl sm:text-2xl font-semibold text-[#8B827E] mt-1.5">
              —
            </div>
          )}
        </div>
      </div>

      {/* 12-Month Trend Bar Strip */}
      <div className="px-5 py-4 border-b border-[#1E1B18]/12">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <span className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A]">
            12-Month Trend
          </span>
          <div className="flex items-center gap-2 text-xs text-[#544D4A]">
            {inspectedMonth && inspectedMonth.trades > 0 ? (
              <span className="font-mono tabular-nums">
                <strong className="font-display text-[#1E1B18]">{inspectedMonth.fullLabel}</strong>
                {' · '}
                <span className={inspectedMonth.netPnl >= 0 ? 'text-[#1D6B4B] font-semibold' : 'text-[#B9443A] font-semibold'}>
                  {formatCurrency(inspectedMonth.netPnl, { signed: true })}
                </span>
                {' · '}
                {inspectedMonth.trades} trades
              </span>
            ) : (
              <span>Select a month to inspect it</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2">
          {overview.months.map((m) => {
            const isSelected = effectiveSelectedMonth === m.monthIndex;
            const hasActivity = m.trades > 0;
            const barHeightPx = hasActivity
              ? Math.max(10, Math.round((Math.abs(m.netPnl) / maxAbsPnl) * 44))
              : 0;

            return (
              <button
                key={m.shortLabel}
                type="button"
                onClick={() => handleMonthClick(m.monthIndex)}
                title={
                  hasActivity
                    ? `${m.fullLabel}: ${formatCurrency(m.netPnl, { signed: true })} (${m.trades} trades)`
                    : `${m.fullLabel}: No activity`
                }
                className={cn(
                  'rounded-xl px-2 py-2.5 flex flex-col items-center justify-between gap-2 transition-colors duration-150 cursor-pointer border',
                  isSelected
                    ? 'bg-[#DCE1F2]/55 border-[#6E80B8]/55'
                    : 'bg-transparent border-transparent hover:bg-[#FBEBF0]/70 hover:border-[#1E1B18]/10'
                )}
              >
                <div className="h-12 w-full flex items-end justify-center pb-1 border-b border-[#1E1B18]/12">
                  {hasActivity ? (
                    <div
                      className={cn(
                        'w-2.5 rounded-t-md transition-all duration-200',
                        m.netPnl >= 0 ? 'bg-[#74B49B]' : 'bg-[#E88B7D]'
                      )}
                      style={{ height: `${barHeightPx}px` }}
                    />
                  ) : (
                    <span className="sr-only">No activity</span>
                  )}
                </div>

                <span
                  className={cn(
                    'font-display text-[11px] font-semibold tracking-[0.06em] whitespace-nowrap',
                    isSelected
                      ? hasActivity && m.netPnl >= 0
                        ? 'text-[#1D6B4B]'
                        : hasActivity && m.netPnl < 0
                          ? 'text-[#B9443A]'
                          : 'text-[#1E1B18]'
                      : hasActivity
                        ? 'text-[#1E1B18]'
                        : 'text-[#8B827E]'
                  )}
                >
                  {m.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 12-Month Breakdown Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-[#1E1B18]/12 bg-[#FAF4EE]/80 font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A]">
              <th className="py-3 px-5">Month</th>
              <th className="py-3 px-4 text-right">Trades</th>
              <th className="py-3 px-4 text-right">Win %</th>
              <th className="py-3 px-4 text-right">Avg Gain</th>
              <th className="py-3 px-4 text-right">Avg Loss</th>
              <th className="py-3 px-4 text-right">Biggest Gain</th>
              <th className="py-3 px-4 text-right">Biggest Loss</th>
              <th className="py-3 px-5 text-right">P&amp;L</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E1B18]/10 text-xs">
            {overview.months.map((m) => {
              const hasActivity = m.trades > 0;
              const isSelected = effectiveSelectedMonth === m.monthIndex;

              return (
                <tr
                  key={m.fullLabel}
                  onClick={() => handleMonthClick(m.monthIndex)}
                  className={cn(
                    'transition-colors cursor-pointer',
                    isSelected
                      ? 'bg-[#DCE1F2]/35'
                      : 'hover:bg-[#FBEBF0]/55'
                  )}
                >
                  <td className="py-3.5 px-5">
                    <div
                      className={cn(
                        'font-display text-xs font-semibold tracking-[0.05em]',
                        hasActivity ? 'text-[#1E1B18]' : 'text-[#544D4A]'
                      )}
                    >
                      {m.fullLabel}
                    </div>
                    <div className="font-mono text-[10px] text-[#8B827E] mt-0.5 tabular-nums">
                      {hasActivity
                        ? `${m.activeDays} active ${m.activeDays === 1 ? 'day' : 'days'} · ${m.wins}W / ${m.losses}L`
                        : 'NO ACTIVITY'}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#1E1B18]">
                    {hasActivity ? (
                      m.trades.toLocaleString('en-US')
                    ) : (
                      <span className="text-[#8B827E]">—</span>
                    )}
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#1E1B18]">
                    {hasActivity ? (
                      `${m.winRate.toFixed(1)}%`
                    ) : (
                      <span className="text-[#8B827E]">—</span>
                    )}
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {m.avgGain !== null ? (
                      <span className="text-[#1D6B4B] font-medium">
                        {formatCurrency(m.avgGain, { signed: true })}
                      </span>
                    ) : (
                      <span className="text-[#8B827E]">—</span>
                    )}
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {m.avgLoss !== null ? (
                      <span className="text-[#B9443A] font-medium">
                        {formatCurrency(m.avgLoss)}
                      </span>
                    ) : (
                      <span className="text-[#8B827E]">—</span>
                    )}
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {m.biggestGain !== null ? (
                      <span className="text-[#1D6B4B] font-medium">
                        {formatCurrency(m.biggestGain, { signed: true })}
                      </span>
                    ) : (
                      <span className="text-[#8B827E]">—</span>
                    )}
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {m.biggestLoss !== null ? (
                      <span className="text-[#B9443A] font-medium">
                        {formatCurrency(m.biggestLoss)}
                      </span>
                    ) : (
                      <span className="text-[#8B827E]">—</span>
                    )}
                  </td>

                  <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums">
                    {hasActivity ? (
                      <span className={m.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'}>
                        {formatCurrency(m.netPnl, { signed: true })}
                      </span>
                    ) : (
                      <span className="text-[#8B827E] font-normal">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </SurfaceCard>
  );
}
