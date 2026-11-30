import { useMemo, useState } from 'react';
import { computeDashboardMetrics, filterTrades } from '../lib/analytics';
import { toDateKey } from '../lib/utils';
import type { DashboardFilters, Trade } from '../types/trading';
import { DashboardChartsRow } from '../components/DashboardChartsRow';
import { DayTradesDrawer } from '../components/DayTradesDrawer';
import { FilterBar } from '../components/FilterBar';
import { KpiSummaryRow } from '../components/KpiSummaryRow';
import { PnlCalendar } from '../components/PnlCalendar';
import { YearlyOverview } from '../components/YearlyOverview';

interface DashboardPageProps {
  trades: Trade[];
  startingBalance?: number;
  filters: DashboardFilters;
  onFiltersChange: (next: DashboardFilters) => void;
  symbols: string[];
  setupTags: string[];
  onSelectTrade: (tradeId: string) => void;
}

export function DashboardPage({
  trades,
  startingBalance = 50000,
  filters,
  onFiltersChange,
  symbols,
  setupTags,
  onSelectTrade,
}: DashboardPageProps) {
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [calendarFocusMonth, setCalendarFocusMonth] = useState<{
    year: number;
    month: number;
  } | null>(null);

  const referenceNow = useMemo(() => {
    if (trades.length > 0) {
      const maxMs = Math.max(...trades.map((t) => new Date(t.closeTime).getTime()));
      return new Date(maxMs);
    }
    return new Date();
  }, [trades]);

  const filteredTrades = useMemo(
    () => filterTrades(trades, filters, referenceNow),
    [trades, filters, referenceNow]
  );

  const metrics = useMemo(
    () => computeDashboardMetrics(filteredTrades, startingBalance),
    [filteredTrades, startingBalance]
  );

  const drawerTrades = useMemo(() => {
    if (!selectedDay) return [];
    return filteredTrades.filter((t) => toDateKey(t.closeTime) === selectedDay);
  }, [filteredTrades, selectedDay]);

  return (
    <div className="space-y-5">
      <FilterBar
        filters={filters}
        onChange={onFiltersChange}
        symbols={symbols}
        setupTags={setupTags}
      />

      <KpiSummaryRow metrics={metrics} />

      <DashboardChartsRow metrics={metrics} />

      <PnlCalendar
        trades={filteredTrades}
        onSelectDay={setSelectedDay}
        focusMonth={calendarFocusMonth}
      />

      <YearlyOverview
        trades={filteredTrades}
        onInspectMonth={(year, month) => setCalendarFocusMonth({ year, month })}
      />

      <DayTradesDrawer
        dateKey={selectedDay}
        trades={drawerTrades}
        onClose={() => setSelectedDay(null)}
        onSelectTrade={onSelectTrade}
      />
    </div>
  );
}
