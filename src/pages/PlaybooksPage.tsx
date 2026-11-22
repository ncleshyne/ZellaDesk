import { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckSquare,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { computePlaybookStats } from '../lib/analytics';
import { cn, formatCurrency, formatRMultiple } from '../lib/utils';
import type { Playbook, PlaybookRule, Trade } from '../types/trading';
import { Button, SelectInput, SurfaceCard } from '../components/ui/Primitives';

interface PlaybooksPageProps {
  playbooks: Playbook[];
  trades: Trade[];
  onCreatePlaybook: (pb: Omit<Playbook, 'id' | 'createdAt'>) => Promise<void>;
  onDeletePlaybook: (id: string) => Promise<void>;
  onFilterByPlaybook: (setupName: string) => void;
}

export function PlaybooksPage({
  playbooks,
  trades,
  onCreatePlaybook,
  onDeletePlaybook,
  onFilterByPlaybook,
}: PlaybooksPageProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(playbooks[0]?.id ?? null);

  // New Playbook form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [marketType, setMarketType] = useState('Stocks & ETFs');
  const [timeframe, setTimeframe] = useState('5m / 15m');
  const [rules, setRules] = useState<PlaybookRule[]>([
    { id: 'new_1', text: 'Confirm volume expansion at key pre-market level', category: 'ENTRY' },
    { id: 'new_2', text: 'Place hard stop below structure invalidation', category: 'RISK' },
  ]);
  const [newRuleText, setNewRuleText] = useState('');
  const [newRuleCategory, setNewRuleCategory] = useState<'ENTRY' | 'EXIT' | 'RISK'>('ENTRY');
  const [submitting, setSubmitting] = useState(false);

  const stats = useMemo(
    () => computePlaybookStats(playbooks, trades),
    [playbooks, trades]
  );

  const handleAddRule = () => {
    const trimmed = newRuleText.trim();
    if (!trimmed) return;
    setRules((prev) => [
      ...prev,
      { id: `rule_${Date.now()}_${prev.length}`, text: trimmed, category: newRuleCategory },
    ]);
    setNewRuleText('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await onCreatePlaybook({
        name: name.trim(),
        description: description.trim() || 'Custom systematic trading setup.',
        marketType,
        timeframe,
        rules,
      });
      setName('');
      setDescription('');
      setRules([
        { id: 'new_1', text: 'Confirm volume expansion at key pre-market level', category: 'ENTRY' },
      ]);
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold uppercase tracking-[0.04em] text-[#1E1B18]">
            Strategy Playbooks
          </h2>
          <p className="text-xs text-[#544D4A] mt-0.5">
            Track setup expectancy, win rate, and rule adherence across your documented strategies.
          </p>
        </div>

        <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="w-4 h-4" />
          <span>New Playbook</span>
        </Button>
      </div>

      {/* Playbook Cards Grid */}
      {stats.length === 0 ? (
        <SurfaceCard className="p-12 text-center">
          <BookOpen className="w-8 h-8 text-[#8B827E] mx-auto mb-3" />
          <p className="font-display text-sm font-semibold uppercase tracking-[0.04em] text-[#1E1B18]">
            No playbooks created yet
          </p>
          <p className="text-xs text-[#544D4A] mt-1">
            Document your first setup and entry checklist to start tracking strategy edge.
          </p>
          <Button variant="primary" size="sm" className="mt-4" onClick={() => setModalOpen(true)}>
            Create Playbook
          </Button>
        </SurfaceCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {stats.map(({ playbook, totalTrades, wins, losses, winRate, profitFactor, expectancy, netPnl, avgR }) => {
            const isExpanded = expandedId === playbook.id;
            return (
              <SurfaceCard key={playbook.id} className="p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold uppercase tracking-[0.03em] text-[#1E1B18]">
                        {playbook.name}
                      </h3>
                      <div className="flex items-center gap-2 text-xs text-[#544D4A] mt-1">
                        <span>{playbook.marketType}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{playbook.timeframe}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{playbook.rules.length} rules</span>
                      </div>
                    </div>

                    <div className="text-right font-mono tabular-nums">
                      <div
                        className={cn(
                          'text-base font-bold',
                          netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
                        )}
                      >
                        {formatCurrency(netPnl, { signed: true })}
                      </div>
                      <div className="text-[11px] text-[#544D4A]">
                        {totalTrades} trades ({wins}W / {losses}L)
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-[#544D4A] mt-3 leading-relaxed">
                    {playbook.description}
                  </p>

                  {/* Metrics Grid */}
                  <div className="grid grid-cols-4 gap-3 mt-4 pt-4 border-t border-[#1E1B18]/12 font-mono tabular-nums">
                    <div>
                      <span className="font-display text-[10px] font-semibold uppercase tracking-[0.06em] text-[#544D4A] block">
                        Win Rate
                      </span>
                      <span className="text-sm font-semibold text-[#1E1B18]">
                        {winRate.toFixed(1)}%
                      </span>
                    </div>
                    <div>
                      <span className="font-display text-[10px] font-semibold uppercase tracking-[0.06em] text-[#544D4A] block">
                        Profit Factor
                      </span>
                      <span
                        className={cn(
                          'text-sm font-semibold',
                          profitFactor >= 1.5
                            ? 'text-[#1D6B4B]'
                            : profitFactor >= 1.0
                              ? 'text-[#945D14]'
                              : 'text-[#B9443A]'
                        )}
                      >
                        {profitFactor.toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span className="font-display text-[10px] font-semibold uppercase tracking-[0.06em] text-[#544D4A] block">
                        Expectancy
                      </span>
                      <span
                        className={cn(
                          'text-sm font-semibold',
                          expectancy >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
                        )}
                      >
                        {formatCurrency(expectancy, { signed: true })}
                      </span>
                    </div>
                    <div>
                      <span className="font-display text-[10px] font-semibold uppercase tracking-[0.06em] text-[#544D4A] block">
                        Avg R
                      </span>
                      <span
                        className={cn(
                          'text-sm font-semibold',
                          avgR >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
                        )}
                      >
                        {formatRMultiple(avgR)}
                      </span>
                    </div>
                  </div>

                  {/* Checklist Preview */}
                  {isExpanded && (
                    <div className="mt-4 pt-4 border-t border-[#1E1B18]/12 space-y-2">
                      <span className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A] block">
                        Criteria Checklist
                      </span>
                      {playbook.rules.map((r) => (
                        <div
                          key={r.id}
                          className="flex items-start gap-2.5 text-xs text-[#1E1B18] bg-[#FAF4EE] border border-[#1E1B18]/12 rounded-xl px-3 py-2"
                        >
                          <CheckSquare className="w-3.5 h-3.5 text-[#1D6B4B] shrink-0 mt-0.5" />
                          <span className="flex-1">{r.text}</span>
                          <span className="font-mono text-[10px] text-[#544D4A] shrink-0">
                            {r.category}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Card Actions */}
                <div className="flex items-center justify-between mt-4 pt-3 border-t border-[#1E1B18]/12">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : playbook.id)}
                      className="font-display text-xs font-semibold uppercase tracking-[0.04em] text-[#544D4A] hover:text-[#1E1B18] cursor-pointer"
                    >
                      {isExpanded ? 'Hide Rules' : `View Rules (${playbook.rules.length})`}
                    </button>
                    <span className="text-[#8B827E]">·</span>
                    <button
                      onClick={() => onFilterByPlaybook(playbook.name)}
                      className="font-display text-xs font-semibold uppercase tracking-[0.04em] text-[#1E1B18] underline decoration-[#EAE090] decoration-2 underline-offset-4 hover:decoration-[#1E1B18] cursor-pointer"
                    >
                      View Trades
                    </button>
                  </div>

                  <button
                    onClick={() => onDeletePlaybook(playbook.id)}
                    aria-label={`Delete ${playbook.name}`}
                    className="p-1.5 rounded-xl text-[#8B827E] hover:text-[#B9443A] hover:bg-[#FCE0D8] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      )}

      {/* Create Playbook Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[#1E1B18]/35 backdrop-blur-xs"
            onClick={() => setModalOpen(false)}
          />
          <form
            onSubmit={handleSubmit}
            className="relative z-10 w-full max-w-xl bg-[#FFFDF9] border border-[#1E1B18]/20 rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E1B18]/12 bg-[#FAF4EE]">
              <h3 className="font-display text-base font-semibold uppercase tracking-[0.04em] text-[#1E1B18]">
                Create Strategy Playbook
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-xl text-[#544D4A] hover:text-[#1E1B18] hover:bg-[#FBEBF0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div>
                <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A] mb-1">
                  Playbook Name
                </label>
                <input
                  required
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., First Pullback Continuation"
                  className="w-full bg-[#FBEBF0]/45 border border-[#1E1B18]/20 rounded-xl px-3 py-2 text-xs text-[#1E1B18] placeholder:text-[#8B827E] focus:outline-none focus:ring-2 focus:ring-[#1E1B18]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A] mb-1">
                    Market Focus
                  </label>
                  <input
                    type="text"
                    value={marketType}
                    onChange={(e) => setMarketType(e.target.value)}
                    className="w-full bg-[#FBEBF0]/45 border border-[#1E1B18]/20 rounded-xl px-3 py-2 text-xs text-[#1E1B18] focus:outline-none focus:ring-2 focus:ring-[#1E1B18]"
                  />
                </div>
                <div>
                  <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A] mb-1">
                    Primary Timeframe
                  </label>
                  <input
                    type="text"
                    value={timeframe}
                    onChange={(e) => setTimeframe(e.target.value)}
                    className="w-full bg-[#FBEBF0]/45 border border-[#1E1B18]/20 rounded-xl px-3 py-2 text-xs text-[#1E1B18] focus:outline-none focus:ring-2 focus:ring-[#1E1B18]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A] mb-1">
                  Setup Thesis &amp; Context
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe market conditions where this setup has the highest expectancy..."
                  className="w-full bg-[#FBEBF0]/45 border border-[#1E1B18]/20 rounded-xl px-3 py-2 text-xs text-[#1E1B18] placeholder:text-[#8B827E] focus:outline-none focus:ring-2 focus:ring-[#1E1B18]"
                />
              </div>

              {/* Checklist Builder */}
              <div className="space-y-2">
                <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A]">
                  Entry / Risk / Exit Criteria
                </label>

                <div className="space-y-1.5">
                  {rules.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 bg-[#FAF4EE] border border-[#1E1B18]/12 rounded-xl px-3 py-2 text-xs"
                    >
                      <span className="text-[#1E1B18] flex-1">{r.text}</span>
                      <span className="font-mono text-[10px] font-semibold text-[#544D4A]">{r.category}</span>
                      <button
                        type="button"
                        onClick={() => setRules((prev) => prev.filter((x) => x.id !== r.id))}
                        className="text-[#8B827E] hover:text-[#B9443A] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={newRuleText}
                    onChange={(e) => setNewRuleText(e.target.value)}
                    placeholder="Add checklist rule..."
                    className="flex-1 bg-[#FBEBF0]/45 border border-[#1E1B18]/20 rounded-xl px-3 py-1.5 text-xs text-[#1E1B18] placeholder:text-[#8B827E] focus:outline-none focus:ring-2 focus:ring-[#1E1B18]"
                  />
                  <SelectInput
                    ariaLabel="Rule Category"
                    value={newRuleCategory}
                    onChange={(v) => setNewRuleCategory(v as 'ENTRY' | 'EXIT' | 'RISK')}
                    options={[
                      { value: 'ENTRY', label: 'ENTRY' },
                      { value: 'RISK', label: 'RISK' },
                      { value: 'EXIT', label: 'EXIT' },
                    ]}
                  />
                  <Button type="button" variant="secondary" size="sm" onClick={handleAddRule}>
                    Add
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#1E1B18]/12 bg-[#FAF4EE]">
              <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Saving...' : 'Create Playbook'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
