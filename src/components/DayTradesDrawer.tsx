import { ArrowUpRight, Clock, X } from 'lucide-react';
import {
  cn,
  formatCurrency,
  formatDuration,
  formatPrice,
  formatRMultiple,
} from '../lib/utils';
import type { Trade } from '../types/trading';

interface DayTradesDrawerProps {
  dateKey: string | null;
  trades: Trade[];
  onClose: () => void;
  onSelectTrade: (tradeId: string) => void;
}

export function DayTradesDrawer({
  dateKey,
  trades,
  onClose,
  onSelectTrade,
}: DayTradesDrawerProps) {
  if (!dateKey) return null;

  const formattedDate = new Date(`${dateKey}T12:00:00`).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const dayNetPnl = trades.reduce((acc, t) => acc + t.netPnl, 0);
  const wins = trades.filter((t) => t.status === 'WIN').length;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-[#241E2B]/30 backdrop-blur-xs" onClick={onClose} />

      <div className="relative z-10 w-full max-w-md bg-[#F1E9F6] border-l border-[#241E2B]/15 h-full flex flex-col shadow-2xl">
        <div className="flex items-start justify-between px-6 py-5 border-b border-[#241E2B]/15 bg-[#FCF9FD]">
          <div>
            <p className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#564E63]">
              Daily Execution Breakdown
            </p>
            <h3 className="font-heading text-xl tracking-[0.01em] text-[#241E2B] mt-0.5">
              {formattedDate}
            </h3>
            <div className="flex items-center gap-2 mt-2 text-xs text-[#564E63] font-mono tabular-nums">
              <span
                className={cn(
                  'font-semibold',
                  dayNetPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                )}
              >
                {formatCurrency(dayNetPnl, { signed: true })}
              </span>
              <span aria-hidden="true">·</span>
              <span>{trades.length} trades</span>
              <span aria-hidden="true">·</span>
              <span>
                {wins}W / {trades.length - wins}L
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close drawer"
            className="p-2 rounded-xl text-[#564E63] hover:text-[#241E2B] hover:bg-[#F1E9F6] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {trades.length === 0 ? (
            <div className="text-center py-12 border border-dashed border-[#241E2B]/18 bg-[#FCF9FD] rounded-2xl">
              <p className="text-sm text-[#564E63]">No trades executed on this date.</p>
            </div>
          ) : (
            trades.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  onClose();
                  onSelectTrade(t.id);
                }}
                className="w-full text-left bg-[#FCF9FD] hover:bg-[#FAF0D5]/45 border border-[#241E2B]/15 rounded-2xl p-4 transition-colors cursor-pointer group shadow-[0_1px_4px_rgba(30,27,24,0.03)]"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="font-display font-semibold tracking-[0.04em] text-[#241E2B] text-sm">
                      {t.symbol}
                    </span>
                    <span
                      className={cn(
                        'text-xs font-mono font-semibold',
                        t.side === 'LONG' ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                      )}
                    >
                      {t.side}
                    </span>
                    <span className="text-xs text-[#847B92]">·</span>
                    <span className="text-xs text-[#564E63] truncate max-w-[140px]">
                      {t.setupTags[0] || t.assetClass}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        'font-mono text-sm font-semibold tabular-nums',
                        t.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                      )}
                    >
                      {formatCurrency(t.netPnl, { signed: true })}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#847B92] group-hover:text-[#241E2B] transition-colors" />
                  </div>
                </div>

                <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-[#241E2B]/10 text-xs text-[#564E63] font-mono tabular-nums">
                  <span>
                    {formatPrice(t.entryPrice, t.assetClass, t.symbol)} →{' '}
                    {formatPrice(t.exitPrice, t.assetClass, t.symbol)}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDuration(t.holdDurationSec)}
                    </span>
                    <span>·</span>
                    <span className={t.rMultiple >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'}>
                      {formatRMultiple(t.rMultiple)}
                    </span>
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
