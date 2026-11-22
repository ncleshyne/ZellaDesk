import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Check, Save } from 'lucide-react';
import {
  cn,
  formatCurrency,
  formatPrice,
  formatRMultiple,
  toDateKey,
} from '../lib/utils';
import type { JournalEntry, JournalMood, Trade } from '../types/trading';
import { Button, SelectInput, SurfaceCard } from '../components/ui/Primitives';

interface DailyJournalPageProps {
  trades: Trade[];
  dailyJournals: JournalEntry[];
  onSaveDailyJournal: (
    date: string,
    payload: {
      preMarketPlan: string;
      executionReview: string;
      psychologicalState: string;
      mood: JournalMood;
    }
  ) => Promise<void>;
  onSelectTrade: (tradeId: string) => void;
}

const MOODS: JournalMood[] = ['DISCIPLINED', 'FOCUSED', 'CONFIDENT', 'ANXIOUS', 'TILTED'];

export function DailyJournalPage({
  trades,
  dailyJournals,
  onSaveDailyJournal,
  onSelectTrade,
}: DailyJournalPageProps) {
  const sessionDates = useMemo(() => {
    const set = new Set<string>();
    for (const t of trades) set.add(toDateKey(t.closeTime));
    for (const j of dailyJournals) set.add(j.date);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [trades, dailyJournals]);

  const [selectedDate, setSelectedDate] = useState<string>(sessionDates[0] || toDateKey(new Date()));

  const dayTrades = useMemo(
    () => trades.filter((t) => toDateKey(t.closeTime) === selectedDate),
    [trades, selectedDate]
  );

  const existingEntry = useMemo(
    () => dailyJournals.find((j) => j.date === selectedDate) || null,
    [dailyJournals, selectedDate]
  );

  const [preMarketPlan, setPreMarketPlan] = useState('');
  const [executionReview, setExecutionReview] = useState('');
  const [psychologicalState, setPsychologicalState] = useState('');
  const [mood, setMood] = useState<JournalMood>('FOCUSED');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setPreMarketPlan(existingEntry?.preMarketPlan || '');
    setExecutionReview(existingEntry?.executionReview || '');
    setPsychologicalState(existingEntry?.psychologicalState || '');
    setMood(existingEntry?.mood || 'FOCUSED');
  }, [selectedDate, existingEntry]);

  const dayPnl = dayTrades.reduce((acc, t) => acc + t.netPnl, 0);
  const wins = dayTrades.filter((t) => t.status === 'WIN').length;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveDailyJournal(selectedDate, {
        preMarketPlan,
        executionReview,
        psychologicalState,
        mood,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Date List */}
      <SurfaceCard className="lg:col-span-4 overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[#1E1B18]/12">
          <h3 className="font-display text-sm font-semibold uppercase tracking-[0.06em] text-[#1E1B18]">
            Trading Sessions
          </h3>
          <p className="text-xs text-[#544D4A] mt-0.5">Select a date to review &amp; journal</p>
        </div>
        <div className="max-h-[640px] overflow-y-auto divide-y divide-[#1E1B18]/10">
          {sessionDates.map((date) => {
            const list = trades.filter((t) => toDateKey(t.closeTime) === date);
            const pnl = list.reduce((a, t) => a + t.netPnl, 0);
            const active = selectedDate === date;
            const dLabel = new Date(`${date}T12:00:00`).toLocaleDateString('en-US', {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
            });
            return (
              <button
                key={date}
                onClick={() => setSelectedDate(date)}
                className={cn(
                  'w-full flex items-center justify-between px-4 py-3 text-left transition-colors cursor-pointer',
                  active ? 'bg-[#DCE1F2]/75' : 'hover:bg-[#FBEBF0]/55'
                )}
              >
                <div>
                  <div className="text-xs font-semibold text-[#1E1B18]">{dLabel}</div>
                  <div className="text-[11px] font-mono text-[#544D4A] tabular-nums mt-0.5">
                    {list.length} {list.length === 1 ? 'trade' : 'trades'}
                  </div>
                </div>
                <div
                  className={cn(
                    'font-mono text-xs font-semibold tabular-nums',
                    pnl > 0 ? 'text-[#1D6B4B]' : pnl < 0 ? 'text-[#B9443A]' : 'text-[#8B827E]'
                  )}
                >
                  {list.length > 0 ? formatCurrency(pnl, { signed: true }) : 'No trades'}
                </div>
              </button>
            );
          })}
        </div>
      </SurfaceCard>

      {/* Right Daily Journal Editor + Day Trades */}
      <div className="lg:col-span-8 space-y-5">
        <SurfaceCard className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#1E1B18]/12">
            <div>
              <h3 className="font-display text-base font-semibold uppercase tracking-[0.04em] text-[#1E1B18]">
                {new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </h3>
              <div className="flex items-center gap-2 text-xs font-mono tabular-nums mt-1">
                <span className={dayPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'}>
                  {formatCurrency(dayPnl, { signed: true })}
                </span>
                <span className="text-[#8B827E]">·</span>
                <span className="text-[#544D4A]">
                  {wins}W / {dayTrades.length - wins}L ({dayTrades.length} trades)
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <SelectInput
                ariaLabel="Session Mood"
                value={mood}
                onChange={(v) => setMood(v as JournalMood)}
                options={MOODS.map((m) => ({ value: m, label: `Mood: ${m}` }))}
              />
              <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>
                {saved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                <span>{saved ? 'Saved' : saving ? 'Saving...' : 'Save Note'}</span>
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A] mb-1">
                Pre-Market Game Plan
              </label>
              <textarea
                rows={3}
                value={preMarketPlan}
                onChange={(e) => setPreMarketPlan(e.target.value)}
                placeholder="Macro catalysts, index levels, A+ tickers on watch..."
                className="w-full bg-[#FBEBF0]/45 border border-[#1E1B18]/20 rounded-xl px-3 py-2 text-xs text-[#1E1B18] placeholder:text-[#8B827E] focus:outline-none focus:ring-2 focus:ring-[#1E1B18]"
              />
            </div>

            <div>
              <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A] mb-1">
                End-of-Day Session Review
              </label>
              <textarea
                rows={3}
                value={executionReview}
                onChange={(e) => setExecutionReview(e.target.value)}
                placeholder="What worked well today? Where did execution deviate from your rules?"
                className="w-full bg-[#FBEBF0]/45 border border-[#1E1B18]/20 rounded-xl px-3 py-2 text-xs text-[#1E1B18] placeholder:text-[#8B827E] focus:outline-none focus:ring-2 focus:ring-[#1E1B18]"
              />
            </div>

            <div>
              <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A] mb-1">
                Psychological &amp; Risk Discipline
              </label>
              <textarea
                rows={2}
                value={psychologicalState}
                onChange={(e) => setPsychologicalState(e.target.value)}
                placeholder="Energy level, emotional state, adherence to daily max loss..."
                className="w-full bg-[#FBEBF0]/45 border border-[#1E1B18]/20 rounded-xl px-3 py-2 text-xs text-[#1E1B18] placeholder:text-[#8B827E] focus:outline-none focus:ring-2 focus:ring-[#1E1B18]"
              />
            </div>
          </div>
        </SurfaceCard>

        {/* Session Executions */}
        <SurfaceCard className="overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#1E1B18]/12">
            <h4 className="font-display text-sm font-semibold uppercase tracking-[0.06em] text-[#1E1B18]">
              Trades Executed ({dayTrades.length})
            </h4>
          </div>
          {dayTrades.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#8B827E]">
              No trades recorded for {selectedDate}.
            </div>
          ) : (
            <div className="divide-y divide-[#1E1B18]/10">
              {dayTrades.map((t) => (
                <button
                  key={t.id}
                  onClick={() => onSelectTrade(t.id)}
                  className="w-full flex items-center justify-between px-5 py-3 text-left hover:bg-[#FAF4EE] transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-display font-semibold tracking-[0.04em] text-sm text-[#1E1B18]">
                      {t.symbol}
                    </span>
                    <span
                      className={cn(
                        'font-mono text-xs font-semibold',
                        t.side === 'LONG' ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
                      )}
                    >
                      {t.side}
                    </span>
                    <span className="text-xs text-[#544D4A]">
                      {t.setupTags[0] || t.assetClass}
                    </span>
                  </div>

                  <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
                    <span className="text-[#544D4A] hidden sm:inline">
                      {formatPrice(t.entryPrice, t.assetClass, t.symbol)} →{' '}
                      {formatPrice(t.exitPrice, t.assetClass, t.symbol)}
                    </span>
                    <span className={t.rMultiple >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'}>
                      {formatRMultiple(t.rMultiple)}
                    </span>
                    <span
                      className={cn(
                        'font-semibold',
                        t.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
                      )}
                    >
                      {formatCurrency(t.netPnl, { signed: true })}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#8B827E] group-hover:text-[#1E1B18]" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </SurfaceCard>
      </div>
    </div>
  );
}
