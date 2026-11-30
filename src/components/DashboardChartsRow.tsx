import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardMetrics } from '../lib/analytics';
import { formatCurrency } from '../lib/utils';
import { SurfaceCard } from './ui/Primitives';

interface DashboardChartsRowProps {
  metrics: DashboardMetrics;
}

export function DashboardChartsRow({ metrics }: DashboardChartsRowProps) {
  const hasData = metrics.equityCurve.length > 0;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {/* Cumulative Net P&L Equity Curve + Drawdown Shading */}
      <SurfaceCard className="p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-heading text-base tracking-[0.01em] text-[#241E2B]">
              Cumulative Net P&amp;L &amp; Drawdown
            </h3>
            <p className="text-xs text-[#564E63] mt-0.5">
              Account equity trajectory with peak-to-trough drawdown curve
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#564E63]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-[#7E74AA] inline-block rounded-full" />
              Equity
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-[#C96D7E] inline-block rounded-full" />
              Drawdown
            </span>
          </div>
        </div>

        {!hasData ? (
          <div className="h-[270px] flex items-center justify-center text-xs text-[#847B92] border border-dashed border-[#241E2B]/18 bg-[#F6E7EC]/65 rounded-xl">
            No trades match the active filters.
          </div>
        ) : (
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={metrics.equityCurve}
                margin={{ top: 8, right: 10, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#CEC1DB" stopOpacity={0.74} />
                    <stop offset="95%" stopColor="#E6E4F1" stopOpacity={0.1} />
                  </linearGradient>
                  <linearGradient id="ddGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F8CFCD" stopOpacity={0.12} />
                    <stop offset="95%" stopColor="#F2C7D8" stopOpacity={0.55} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6DDE9" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#564E63', fontSize: 11 }}
                  axisLine={{ stroke: '#D6CEDD' }}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  tick={{ fill: '#564E63', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCurrency(v, { compact: true })}
                  width={56}
                />
                <ReferenceLine y={0} stroke="#D6CEDD" strokeDasharray="3 3" />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as DashboardMetrics['equityCurve'][number];
                    return (
                      <div className="bg-[#FCF9FD] border border-[#241E2B]/20 rounded-xl px-3.5 py-2.5 text-xs shadow-[0_8px_24px_rgba(36,30,43,0.08)]">
                        <div className="font-semibold text-[#241E2B] mb-1">{row.date}</div>
                        <div className="flex items-center justify-between gap-4 font-mono tabular-nums">
                          <span className="text-[#564E63]">Cum. Net P&amp;L</span>
                          <span className={row.cumPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'}>
                            {formatCurrency(row.cumPnl, { signed: true })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 font-mono tabular-nums mt-0.5">
                          <span className="text-[#564E63]">Day P&amp;L</span>
                          <span className={row.tradePnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'}>
                            {formatCurrency(row.tradePnl, { signed: true })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 font-mono tabular-nums mt-0.5">
                          <span className="text-[#564E63]">Drawdown</span>
                          <span className="text-[#A93B4E]">
                            {formatCurrency(row.drawdown)}
                          </span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="drawdown"
                  stroke="#C96D7E"
                  strokeWidth={1.5}
                  fill="url(#ddGrad)"
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="cumPnl"
                  stroke="#7E74AA"
                  strokeWidth={2.25}
                  fill="url(#equityGrad)"
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </SurfaceCard>

      {/* Daily Net P&L Bar Chart */}
      <SurfaceCard className="p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-heading text-base tracking-[0.01em] text-[#241E2B]">
              Daily Net P&amp;L
            </h3>
            <p className="text-xs text-[#564E63] mt-0.5">
              Session-by-session realized profit and loss distribution
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#564E63]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#76B59C] inline-block" />
              Winning Day
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#D98290] inline-block" />
              Losing Day
            </span>
          </div>
        </div>

        {!hasData ? (
          <div className="h-[270px] flex items-center justify-center text-xs text-[#847B92] border border-dashed border-[#241E2B]/18 bg-[#F6E7EC]/65 rounded-xl">
            No daily sessions to chart.
          </div>
        ) : (
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={metrics.dailyPnl}
                margin={{ top: 8, right: 10, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E6DDE9" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#564E63', fontSize: 11 }}
                  axisLine={{ stroke: '#D6CEDD' }}
                  tickLine={false}
                  minTickGap={20}
                />
                <YAxis
                  tick={{ fill: '#564E63', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCurrency(v, { compact: true })}
                  width={56}
                />
                <ReferenceLine y={0} stroke="#D6CEDD" />
                <Tooltip
                  cursor={{ fill: '#E6E4F1', opacity: 0.7 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as DashboardMetrics['dailyPnl'][number];
                    return (
                      <div className="bg-[#FCF9FD] border border-[#241E2B]/20 rounded-xl px-3.5 py-2.5 text-xs shadow-[0_8px_24px_rgba(36,30,43,0.08)]">
                        <div className="font-semibold text-[#241E2B] mb-1">{row.date}</div>
                        <div className="flex items-center justify-between gap-4 font-mono tabular-nums">
                          <span className="text-[#564E63]">Net P&amp;L</span>
                          <span className={row.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'}>
                            {formatCurrency(row.netPnl, { signed: true })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 font-mono tabular-nums mt-0.5">
                          <span className="text-[#564E63]">Executions</span>
                          <span className="text-[#241E2B]">{row.tradeCount} trades</span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="netPnl" radius={[5, 5, 0, 0]} isAnimationActive={false}>
                  {metrics.dailyPnl.map((entry) => (
                    <Cell
                      key={entry.date}
                      fill={entry.netPnl >= 0 ? '#76B59C' : '#D98290'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
