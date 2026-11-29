import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { buildMonthlyCalendar } from '../lib/analytics';
import { cn, formatCurrency } from '../lib/utils';
import type { Trade } from '../types/trading';
import { SurfaceCard } from './ui/Primitives';

interface PnlCalendarProps {
  trades: Trade[];
  onSelectDay: (dateKey: string) => void;
  focusMonth?: { year: number; month: number } | null;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function PnlCalendar({ trades, onSelectDay, focusMonth }: PnlCalendarProps) {
  // Anchor initial month to latest trade date (Nov 2026 in seed data)
  const initialDate = useMemo(() => {
    if (trades.length > 0) {
      const latestMs = Math.max(...trades.map((t) => new Date(t.closeTime).getTime()));
      const latest = new Date(latestMs);
      return { year: latest.getFullYear(), month: latest.getMonth() };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [trades.length === 0]);

  const [cursor, setCursor] = useState(initialDate);

  useEffect(() => {
    if (focusMonth) {
      setCursor({ year: focusMonth.year, month: focusMonth.month });
    }
  }, [focusMonth]);

  const weeks = useMemo(
    () => buildMonthlyCalendar(trades, cursor.year, cursor.month),
    [trades, cursor.year, cursor.month]
  );

  const monthTitle = new Date(cursor.year, cursor.month, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const monthlyTotals = useMemo(() => {
    let pnl = 0;
    let count = 0;
    let activeDays = 0;
    for (const w of weeks) {
      pnl = Number((pnl + w.weeklyPnl).toFixed(2));
      count += w.weeklyTrades;
      activeDays += w.tradingDays;
    }
    return { pnl, count, activeDays };
  }, [weeks]);

  const shiftMonth = (delta: number) => {
    const d = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
  };

  return (
    <SurfaceCard className="p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-3">
          <h3 className="font-heading text-lg tracking-[0.01em] text-[#1E1B18]">
            Monthly P&amp;L Calendar
          </h3>
          <span className="text-xs text-[#8B827E]">·</span>
          <span
            className={cn(
              'font-mono text-sm font-semibold tabular-nums',
              monthlyTotals.pnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
            )}
          >
            {formatCurrency(monthlyTotals.pnl, { signed: true })}
          </span>
          <span className="text-xs font-mono text-[#544D4A] tabular-nums">
            ({monthlyTotals.count} trades · {monthlyTotals.activeDays} active {monthlyTotals.activeDays === 1 ? 'day' : 'days'})
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
            className="p-2 rounded-xl bg-[#FFFDF9] border border-[#1E1B18]/18 text-[#544D4A] hover:text-[#1E1B18] hover:border-[#1E1B18]/40 cursor-pointer transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-display text-xs font-semibold uppercase tracking-[0.08em] text-[#1E1B18] min-w-[140px] text-center">
            {monthTitle}
          </span>
          <button
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
            className="p-2 rounded-xl bg-[#FFFDF9] border border-[#1E1B18]/18 text-[#544D4A] hover:text-[#1E1B18] hover:border-[#1E1B18]/40 cursor-pointer transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Calendar Grid (7 Days + Weekly Totals Column) */}
      <div className="overflow-x-auto">
        <div className="min-w-[780px]">
          <div className="grid grid-cols-8 gap-2 mb-2 font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A]">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="px-2 py-1 text-center">
                {wd}
              </div>
            ))}
            <div className="px-2 py-1 text-center text-[#1E1B18]">Weekly Total</div>
          </div>

          <div className="space-y-2">
            {weeks.map((week) => (
              <div key={week.weekIndex} className="grid grid-cols-8 gap-2">
                {week.days.map((day) => {
                  const hasTrades = day.tradeCount > 0;
                  const isProfit = hasTrades && day.netPnl > 0;
                  const isLoss = hasTrades && day.netPnl < 0;

                  return (
                    <button
                      key={day.dateKey}
                      onClick={() => onSelectDay(day.dateKey)}
                      className={cn(
                        'h-[84px] rounded-xl border p-2.5 flex flex-col justify-between text-left transition-colors duration-150 cursor-pointer',
                        !day.inCurrentMonth && 'opacity-40',
                        isProfit &&
                          'bg-[#DCECE1] border-[#94BEA3] hover:bg-[#CEE4D5]',
                        isLoss &&
                          'bg-[#FCE0D8] border-[#E8A598] hover:bg-[#FAD2C7]',
                        !hasTrades &&
                          'bg-[#FFFDF9] border-[#1E1B18]/12 hover:border-[#1E1B18]/30'
                      )}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="font-mono text-xs text-[#544D4A] tabular-nums">
                          {day.dayNumber}
                        </span>
                        {hasTrades && (
                          <span className="font-mono text-[10px] text-[#544D4A] tabular-nums">
                            {day.tradeCount}t
                          </span>
                        )}
                      </div>

                      {hasTrades ? (
                        <div>
                          <div
                            className={cn(
                              'font-mono text-xs font-semibold tabular-nums truncate',
                              isProfit
                                ? 'text-[#1D6B4B]'
                                : isLoss
                                  ? 'text-[#B9443A]'
                                  : 'text-[#544D4A]'
                            )}
                          >
                            {formatCurrency(day.netPnl, {
                              compact: Math.abs(day.netPnl) >= 100000,
                              signed: true,
                            })}
                          </div>
                          <div className="font-mono text-[10px] text-[#544D4A] tabular-nums mt-0.5">
                            {day.wins}W · {day.losses}L
                          </div>
                        </div>
                      ) : (
                        <span className="text-[10px] text-[#8B827E]">—</span>
                      )}
                    </button>
                  );
                })}

                {/* Weekly Summary Column */}
                <div
                  className={cn(
                    'h-[84px] rounded-xl border p-2.5 flex flex-col justify-between',
                    week.weeklyTrades === 0
                      ? 'border-[#B4BEDE]/60 bg-[#DCE1F2]/45'
                      : week.weeklyPnl >= 0
                        ? 'border-[#94BEA3] bg-[#DCECE1]/80'
                        : 'border-[#E8A598] bg-[#FCE0D8]/80'
                  )}
                >
                  <div className="flex items-center justify-between text-[11px] text-[#544D4A]">
                    <span className="font-display font-semibold uppercase tracking-[0.06em]">
                      Wk {week.weekIndex}
                    </span>
                    <span className="font-mono tabular-nums">{week.tradingDays}d</span>
                  </div>

                  {week.weeklyTrades > 0 ? (
                    <div>
                      <div
                        className={cn(
                          'font-mono text-xs font-bold tabular-nums truncate',
                          week.weeklyPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
                        )}
                      >
                        {formatCurrency(week.weeklyPnl, {
                          compact: Math.abs(week.weeklyPnl) >= 100000,
                          signed: true,
                        })}
                      </div>
                      <div className="font-mono text-[10px] text-[#544D4A] tabular-nums mt-0.5">
                        {week.weeklyTrades} trades
                      </div>
                    </div>
                  ) : (
                    <span className="text-[11px] text-[#8B827E]">No trades</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </SurfaceCard>
  );
}
