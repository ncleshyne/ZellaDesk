import {
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
} from 'recharts';
import type { DashboardMetrics } from '../lib/analytics';
import { cn, formatCurrency, formatPercent } from '../lib/utils';
import { SurfaceCard } from './ui/Primitives';

interface KpiSummaryRowProps {
  metrics: DashboardMetrics;
}

export function KpiSummaryRow({ metrics }: KpiSummaryRowProps) {
  const pfStatus =
    metrics.totalTrades === 0
      ? { label: 'No Data', color: 'text-[#847B92]' }
      : metrics.profitFactor >= 2.0
        ? { label: 'Elite', color: 'text-[#1D6B4B]' }
        : metrics.profitFactor >= 1.35
          ? { label: 'Healthy', color: 'text-[#1D6B4B]' }
          : metrics.profitFactor >= 1.0
            ? { label: 'Marginal', color: 'text-[#8C5A16]' }
            : { label: 'Deficit', color: 'text-[#A93B4E]' };

  // Circular gauge math
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const winOffset = circumference - (Math.min(100, metrics.winRate) / 100) * circumference;

  // Avg Win / Loss horizontal bar proportions
  const totalMagnitude = metrics.avgWin + metrics.avgLoss;
  const winBarPct = totalMagnitude > 0 ? (metrics.avgWin / totalMagnitude) * 100 : 50;
  const lossBarPct = totalMagnitude > 0 ? (metrics.avgLoss / totalMagnitude) * 100 : 50;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
      {/* 1. Net P&L — Dusty Sky Mist (2.jpeg) */}
      <SurfaceCard className="p-5 flex flex-col justify-between min-h-[148px] bg-[#FFFDF9] border-[#A5B7C8]">
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#564E63]">
            Net P&amp;L
          </span>
          <span
            className={cn(
              'font-mono text-xs font-semibold tabular-nums',
              metrics.netReturnPct >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
            )}
          >
            {formatPercent(metrics.netReturnPct)}
          </span>
        </div>

        <div className="my-2">
          <div
            className={cn(
              'font-mono text-2xl font-bold tracking-tight tabular-nums',
              metrics.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
            )}
          >
            {formatCurrency(metrics.netPnl, { signed: true })}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#564E63] font-mono tabular-nums pt-2 border-t border-[#241E2B]/12">
          <span>{metrics.totalTrades} trades</span>
          <span aria-hidden="true">·</span>
          <span>Exp {formatCurrency(metrics.expectancy, { signed: true })}</span>
        </div>
      </SurfaceCard>

      {/* 2. Trade Win % — Soft Cream Butter (2.jpeg) */}
      <SurfaceCard className="p-5 flex flex-col justify-between min-h-[148px] bg-[#FBEFD3] border-[#DFCF9F]">
        <div className="flex items-center justify-between">
          <span className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#564E63]">
            Trade Win %
          </span>
          <span className="text-xs font-mono text-[#564E63] tabular-nums">
            {metrics.avgRMultiple >= 0 ? '+' : ''}
            {metrics.avgRMultiple.toFixed(2)}R avg
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 my-1">
          <div>
            <div className="font-mono text-2xl font-bold text-[#241E2B] tabular-nums">
              {metrics.winRate.toFixed(1)}%
            </div>
            <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums mt-1">
              <span className="text-[#1D6B4B] font-semibold">{metrics.wins}W</span>
              <span className="text-[#847B92]">/</span>
              <span className="text-[#A93B4E] font-semibold">{metrics.losses}L</span>
              <span className="text-[#847B92]">/</span>
              <span className="text-[#564E63]">{metrics.breakevens}BE</span>
            </div>
          </div>

          <svg className="w-16 h-16 -rotate-90 shrink-0" viewBox="0 0 64 64" aria-hidden="true">
            <circle
              cx="32"
              cy="32"
              r={radius}
              fill="none"
              stroke="#E7D8AF"
              strokeWidth="6"
            />
            <circle
              cx="32"
              cy="32"
              r={radius}
              fill="none"
              stroke="#488E71"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={winOffset}
            />
          </svg>
        </div>

        <div className="text-xs text-[#564E63] pt-2 border-t border-[#241E2B]/12 flex justify-between font-mono tabular-nums">
          <span>Max DD</span>
          <span className="text-[#A93B4E] font-medium">{formatCurrency(metrics.maxDrawdown)}</span>
        </div>
      </SurfaceCard>

      {/* 3. Profit Factor — Cool Periwinkle Lavender (1.jpeg) */}
      <SurfaceCard className="p-5 flex flex-col justify-between min-h-[148px] bg-[#F1E9F6] border-[#B7B3D2]">
        <div className="flex items-center justify-between">
          <span className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#564E63]">
            Profit Factor
          </span>
          <span className={cn('font-display text-[11px] font-bold uppercase tracking-[0.06em]', pfStatus.color)}>
            {pfStatus.label}
          </span>
        </div>

        <div className="my-2">
          <div className="font-mono text-2xl font-bold text-[#241E2B] tabular-nums">
            {metrics.profitFactor.toFixed(2)}
          </div>
          <div className="w-full h-2 bg-[#FCF9FD]/85 rounded-full overflow-hidden mt-2.5 border border-[#241E2B]/10">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-300',
                metrics.profitFactor >= 1.35
                  ? 'bg-[#488E71]'
                  : metrics.profitFactor >= 1.0
                    ? 'bg-[#D5AE5D]'
                    : 'bg-[#D98290]'
              )}
              style={{ width: `${Math.min(100, (metrics.profitFactor / 3) * 100)}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-[#564E63] font-mono tabular-nums pt-2 border-t border-[#241E2B]/12">
          <span className="text-[#1D6B4B] font-medium">+{formatCurrency(metrics.grossProfit, { compact: true })}</span>
          <span className="text-[#847B92]">/</span>
          <span className="text-[#A93B4E] font-medium">-{formatCurrency(metrics.grossLoss, { compact: true })}</span>
        </div>
      </SurfaceCard>

      {/* 4. Average Win / Loss Ratio — Warm Peach Blush (2.jpeg / 1.jpeg) */}
      <SurfaceCard className="p-5 flex flex-col justify-between min-h-[148px] bg-[#FDDEE4] border-[#DFADB6]">
        <div className="flex items-center justify-between">
          <span className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#564E63]">
            Avg Win / Loss
          </span>
          <span className="font-mono text-xs font-semibold text-[#241E2B] tabular-nums">
            {metrics.avgWinLossRatio.toFixed(2)} : 1
          </span>
        </div>

        <div className="space-y-2 my-2">
          <div className="flex h-2.5 w-full rounded-full overflow-hidden bg-[#FCF9FD]/80 gap-0.5 border border-[#241E2B]/10">
            <div
              className="bg-[#488E71] h-full transition-all duration-300"
              style={{ width: `${winBarPct}%` }}
              title={`Avg Win: ${formatCurrency(metrics.avgWin)}`}
            />
            <div
              className="bg-[#D98290] h-full transition-all duration-300"
              style={{ width: `${lossBarPct}%` }}
              title={`Avg Loss: ${formatCurrency(metrics.avgLoss)}`}
            />
          </div>
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-[#1D6B4B] font-semibold">
              +{formatCurrency(metrics.avgWin)}
            </span>
            <span className="text-[#A93B4E] font-semibold">
              -{formatCurrency(metrics.avgLoss)}
            </span>
          </div>
        </div>

        <div className="text-xs text-[#564E63] pt-2 border-t border-[#241E2B]/12 flex justify-between">
          <span>Payoff Ratio</span>
          <span className="font-mono text-[#241E2B] font-medium tabular-nums">
            {metrics.avgWinLossRatio >= 1.5 ? 'Favorable' : 'Balanced'}
          </span>
        </div>
      </SurfaceCard>

      {/* 5. Delta Score Radar — Soft Lavender Ivory */}
      <SurfaceCard className="p-4 flex items-center justify-between gap-2 min-h-[148px] md:col-span-2 xl:col-span-1">
        <div className="flex flex-col justify-between h-full py-1 pl-1">
          <div>
            <span className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#564E63] block">
              Delta Score
            </span>
            <div className="font-mono text-2xl font-bold text-[#241E2B] tabular-nums mt-1">
              {metrics.zellaScore.toFixed(1)}
              <span className="text-xs font-normal text-[#847B92]"> / 100</span>
            </div>
          </div>
          <div className="font-display text-[11px] uppercase tracking-[0.06em] text-[#241E2B] font-semibold mt-2">
            {metrics.zellaScore >= 80
              ? 'Institutional Edge'
              : metrics.zellaScore >= 60
                ? 'Consistent Edge'
                : 'Developing'}
          </div>
        </div>

        <div className="w-[140px] h-[120px] shrink-0 [&_g.recharts-polar-angle-axis-tick:nth-of-type(5)_tspan]:text-right">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={metrics.radarMetrics} outerRadius="68%">
              <PolarGrid stroke="#D6CEDD" />
              <PolarAngleAxis
                dataKey="axis"
                tick={{ fill: '#564E63', fontSize: 9 }}
              />
              <Radar
                name="Score"
                dataKey="score"
                stroke="#241E2B"
                fill="#CEC1DB"
                fillOpacity={0.68}
                strokeWidth={1.6}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </SurfaceCard>
    </div>
  );
}
