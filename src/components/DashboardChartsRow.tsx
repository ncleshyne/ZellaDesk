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
            <h3 className="font-display text-sm font-semibold uppercase tracking-[0.06em] text-[#1E1B18]">
              Cumulative Net P&amp;L &amp; Drawdown
            </h3>
            <p className="text-xs text-[#544D4A] mt-0.5">
              Account equity trajectory with peak-to-trough drawdown curve
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#544D4A]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-[#6E80B8] inline-block rounded-full" />
              Equity
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-[#DE7B6E] inline-block rounded-full" />
              Drawdown
            </span>
          </div>
        </div>

        {!hasData ? (
          <div className="h-[270px] flex items-center justify-center text-xs text-[#8B827E] border border-dashed border-[#1E1B18]/18 bg-[#FBEBF0]/45 rounded-xl">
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
                    <stop offset="5%" stopColor="#C4CBE4" stopOpacity={0.68} />
                    <stop offset="95%" stopColor="#C4CBE4" stopOpacity={0.08} />
                  </linearGradient>
                  <linearGradient id="ddGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FAC2B3" stopOpacity={0.08} />
                    <stop offset="95%" stopColor="#FAC2B3" stopOpacity={0.48} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE0E4" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#544D4A', fontSize: 11 }}
                  axisLine={{ stroke: '#E2D5DA' }}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  tick={{ fill: '#544D4A', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCurrency(v, { compact: true })}
                  width={56}
                />
                <ReferenceLine y={0} stroke="#D4C4CA" strokeDasharray="3 3" />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as DashboardMetrics['equityCurve'][number];
                    return (
                      <div className="bg-[#FFFDF9] border border-[#1E1B18]/20 rounded-xl px-3.5 py-2.5 text-xs shadow-[0_8px_24px_rgba(30,27,24,0.08)]">
                        <div className="font-semibold text-[#1E1B18] mb-1">{row.date}</div>
                        <div className="flex items-center justify-between gap-4 font-mono tabular-nums">
                          <span className="text-[#544D4A]">Cum. Net P&amp;L</span>
                          <span className={row.cumPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'}>
                            {formatCurrency(row.cumPnl, { signed: true })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 font-mono tabular-nums mt-0.5">
                          <span className="text-[#544D4A]">Day P&amp;L</span>
                          <span className={row.tradePnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'}>
                            {formatCurrency(row.tradePnl, { signed: true })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 font-mono tabular-nums mt-0.5">
                          <span className="text-[#544D4A]">Drawdown</span>
                          <span className="text-[#B9443A]">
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
                  stroke="#DE7B6E"
                  strokeWidth={1.5}
                  fill="url(#ddGrad)"
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="cumPnl"
                  stroke="#6E80B8"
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
            <h3 className="font-display text-sm font-semibold uppercase tracking-[0.06em] text-[#1E1B18]">
              Daily Net P&amp;L
            </h3>
            <p className="text-xs text-[#544D4A] mt-0.5">
              Session-by-session realized profit and loss distribution
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#544D4A]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#74B49B] inline-block" />
              Winning Day
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#E88B7D] inline-block" />
              Losing Day
            </span>
          </div>
        </div>

        {!hasData ? (
          <div className="h-[270px] flex items-center justify-center text-xs text-[#8B827E] border border-dashed border-[#1E1B18]/18 bg-[#FBEBF0]/45 rounded-xl">
            No daily sessions to chart.
          </div>
        ) : (
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={metrics.dailyPnl}
                margin={{ top: 8, right: 10, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE0E4" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#544D4A', fontSize: 11 }}
                  axisLine={{ stroke: '#E2D5DA' }}
                  tickLine={false}
                  minTickGap={20}
                />
                <YAxis
                  tick={{ fill: '#544D4A', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCurrency(v, { compact: true })}
                  width={56}
                />
                <ReferenceLine y={0} stroke="#D4C4CA" />
                <Tooltip
                  cursor={{ fill: '#FBEBF0', opacity: 0.7 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as DashboardMetrics['dailyPnl'][number];
                    return (
                      <div className="bg-[#FFFDF9] border border-[#1E1B18]/20 rounded-xl px-3.5 py-2.5 text-xs shadow-[0_8px_24px_rgba(30,27,24,0.08)]">
                        <div className="font-semibold text-[#1E1B18] mb-1">{row.date}</div>
                        <div className="flex items-center justify-between gap-4 font-mono tabular-nums">
                          <span className="text-[#544D4A]">Net P&amp;L</span>
                          <span className={row.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'}>
                            {formatCurrency(row.netPnl, { signed: true })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 font-mono tabular-nums mt-0.5">
                          <span className="text-[#544D4A]">Executions</span>
                          <span className="text-[#1E1B18]">{row.tradeCount} trades</span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="netPnl" radius={[5, 5, 0, 0]} isAnimationActive={false}>
                  {metrics.dailyPnl.map((entry) => (
                    <Cell
                      key={entry.date}
                      fill={entry.netPnl >= 0 ? '#74B49B' : '#E88B7D'}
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
