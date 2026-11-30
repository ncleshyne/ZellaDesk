import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { computeReportsData, filterTrades } from '../lib/analytics';
import { cn, formatCurrency } from '../lib/utils';
import type { DashboardFilters, Trade } from '../types/trading';
import { FilterBar } from '../components/FilterBar';
import { SurfaceCard } from '../components/ui/Primitives';

interface ReportsPageProps {
  trades: Trade[];
  filters: DashboardFilters;
  onFiltersChange: (next: DashboardFilters) => void;
  symbols: string[];
  setupTags: string[];
}

type ReportTab = 'TIME_OF_DAY' | 'DAY_OF_WEEK' | 'HOLD_DURATION' | 'R_MULTIPLE';

const TABS: { key: ReportTab; label: string; subtitle: string }[] = [
  {
    key: 'TIME_OF_DAY',
    label: 'Time of Day',
    subtitle: 'Hourly Net P&L performance from market open through close',
  },
  {
    key: 'DAY_OF_WEEK',
    label: 'Day of Week',
    subtitle: 'Monday through Friday realized P&L and win rate comparison',
  },
  {
    key: 'HOLD_DURATION',
    label: 'Hold Duration',
    subtitle: 'Comparing fast scalps (<5 min) against intraday and multi-hour swings',
  },
  {
    key: 'R_MULTIPLE',
    label: 'R-Multiple Distribution',
    subtitle: 'Histogram measuring adherence to risk-to-reward asymmetry',
  },
];

export function ReportsPage({
  trades,
  filters,
  onFiltersChange,
  symbols,
  setupTags,
}: ReportsPageProps) {
  const [activeTab, setActiveTab] = useState<ReportTab>('TIME_OF_DAY');

  const referenceNow = useMemo(
    () => (trades.length > 0 ? new Date(trades[0].closeTime) : new Date()),
    [trades]
  );

  const filteredTrades = useMemo(
    () => filterTrades(trades, filters, referenceNow),
    [trades, filters, referenceNow]
  );

  const reports = useMemo(() => computeReportsData(filteredTrades), [filteredTrades]);
  const activeTabMeta = TABS.find((t) => t.key === activeTab)!;

  const bucketSeries =
    activeTab === 'TIME_OF_DAY'
      ? reports.timeOfDay
      : activeTab === 'DAY_OF_WEEK'
        ? reports.dayOfWeek
        : reports.holdDuration;

  return (
    <div className="space-y-5">
      <FilterBar
        filters={filters}
        onChange={onFiltersChange}
        symbols={symbols}
        setupTags={setupTags}
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-[#FCF9FD] border border-[#241E2B]/15 rounded-2xl p-1.5 w-fit shadow-[0_1px_4px_rgba(30,27,24,0.03)]">
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'px-4 py-2 font-display text-[11px] font-semibold uppercase tracking-[0.06em] rounded-xl transition-colors cursor-pointer whitespace-nowrap',
                active
                  ? 'bg-[#241E2B] text-[#FCF9FD]'
                  : 'text-[#564E63] hover:text-[#241E2B]'
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Main Chart Card */}
      <SurfaceCard className="p-6">
        <div className="mb-5">
          <h3 className="font-heading text-lg tracking-[0.01em] text-[#241E2B]">
            {activeTabMeta.label} Performance
          </h3>
          <p className="text-xs text-[#564E63] mt-0.5">{activeTabMeta.subtitle}</p>
        </div>

        {filteredTrades.length === 0 ? (
          <div className="h-[320px] flex items-center justify-center text-xs text-[#847B92] border border-dashed border-[#241E2B]/18 bg-[#F1E9F6]/45 rounded-xl">
            No trades match your active filter criteria.
          </div>
        ) : activeTab === 'R_MULTIPLE' ? (
          <div className="h-[340px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={reports.rDistribution}
                margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E6DDE9" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#564E63', fontSize: 11 }}
                  axisLine={{ stroke: '#D6CEDD' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#564E63', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  cursor={{ fill: '#F1E9F6', opacity: 0.7 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as (typeof reports.rDistribution)[number];
                    return (
                      <div className="bg-[#FCF9FD] border border-[#241E2B]/20 rounded-xl px-3.5 py-2.5 text-xs shadow-[0_8px_24px_rgba(30,27,24,0.08)]">
                        <div className="font-semibold text-[#241E2B] mb-1">{row.label}</div>
                        <div className="font-mono text-[#564E63] tabular-nums">
                          Trades: <strong className="text-[#241E2B]">{row.count}</strong>
                        </div>
                        <div className="font-mono tabular-nums mt-0.5 text-[#564E63]">
                          Net P&amp;L:{' '}
                          <span className={row.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'}>
                            {formatCurrency(row.netPnl, { signed: true })}
                          </span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                  {reports.rDistribution.map((item) => (
                    <Cell
                      key={item.label}
                      fill={item.isPositive ? '#76B59C' : '#D98290'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-[340px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={bucketSeries}
                margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E6DDE9" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#564E63', fontSize: 11 }}
                  axisLine={{ stroke: '#D6CEDD' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#564E63', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCurrency(v, { compact: true })}
                  width={60}
                />
                <ReferenceLine y={0} stroke="#D6CEDD" />
                <Tooltip
                  cursor={{ fill: '#F1E9F6', opacity: 0.7 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as (typeof bucketSeries)[number];
                    return (
                      <div className="bg-[#FCF9FD] border border-[#241E2B]/20 rounded-xl px-3.5 py-2.5 text-xs shadow-[0_8px_24px_rgba(30,27,24,0.08)]">
                        <div className="font-semibold text-[#241E2B] mb-1">{row.label}</div>
                        <div className="flex justify-between gap-4 font-mono tabular-nums">
                          <span className="text-[#564E63]">Net P&amp;L</span>
                          <span className={row.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'}>
                            {formatCurrency(row.netPnl, { signed: true })}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 font-mono tabular-nums mt-0.5">
                          <span className="text-[#564E63]">Win Rate</span>
                          <span className="text-[#241E2B]">{row.winRate.toFixed(1)}%</span>
                        </div>
                        <div className="flex justify-between gap-4 font-mono tabular-nums mt-0.5">
                          <span className="text-[#564E63]">Trades</span>
                          <span className="text-[#241E2B]">{row.trades}</span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="netPnl" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                  {bucketSeries.map((entry) => (
                    <Cell
                      key={entry.label}
                      fill={entry.netPnl >= 0 ? '#76B59C' : '#D98290'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </SurfaceCard>

      {/* Detailed Breakdown Table */}
      <SurfaceCard className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#241E2B]/12">
          <h4 className="font-heading text-base tracking-[0.01em] text-[#241E2B]">
            Segment Statistics
          </h4>
        </div>
        <div className="overflow-x-auto">
          {activeTab === 'R_MULTIPLE' ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F1E9F6] font-display text-[11px] uppercase tracking-[0.06em] text-[#564E63] border-b border-[#241E2B]/12">
                <tr>
                  <th className="py-2.5 px-5 font-semibold">R-Multiple Bucket</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Trade Count</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Share of Total</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Net P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#241E2B]/10 font-mono tabular-nums">
                {reports.rDistribution.map((row) => (
                  <tr key={row.label} className="hover:bg-[#F6E7EC]">
                    <td className="py-2.5 px-5 font-medium text-[#241E2B]">{row.label}</td>
                    <td className="py-2.5 px-5 text-right text-[#241E2B]">{row.count}</td>
                    <td className="py-2.5 px-5 text-right text-[#564E63]">
                      {filteredTrades.length > 0
                        ? ((row.count / filteredTrades.length) * 100).toFixed(1)
                        : '0.0'}
                      %
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-5 text-right font-semibold',
                        row.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                      )}
                    >
                      {formatCurrency(row.netPnl, { signed: true })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F1E9F6] font-display text-[11px] uppercase tracking-[0.06em] text-[#564E63] border-b border-[#241E2B]/12">
                <tr>
                  <th className="py-2.5 px-5 font-semibold">Segment</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Trades</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Wins</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Win Rate</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Avg Trade P&amp;L</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Total Net P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#241E2B]/10 font-mono tabular-nums">
                {bucketSeries.map((row) => (
                  <tr key={row.label} className="hover:bg-[#F6E7EC]">
                    <td className="py-2.5 px-5 font-sans font-medium text-[#241E2B]">
                      {row.label}
                    </td>
                    <td className="py-2.5 px-5 text-right text-[#241E2B]">{row.trades}</td>
                    <td className="py-2.5 px-5 text-right text-[#241E2B]">{row.wins}</td>
                    <td className="py-2.5 px-5 text-right text-[#241E2B]">
                      {row.winRate.toFixed(1)}%
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-5 text-right',
                        row.avgPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                      )}
                    >
                      {formatCurrency(row.avgPnl, { signed: true })}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-5 text-right font-semibold',
                        row.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                      )}
                    >
                      {formatCurrency(row.netPnl, { signed: true })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </SurfaceCard>
    </div>
  );
}
