import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ImagePlus,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  cn,
  formatCurrency,
  formatDateTimeShort,
  formatDuration,
  formatPercent,
  formatPrice,
  formatRMultiple,
} from '../lib/utils';
import type {
  JournalMood,
  Playbook,
  Tag,
  Trade,
} from '../types/trading';
import { TradeReplayChart } from '../components/TradeReplayChart';
import { Button, SelectInput, SurfaceCard } from '../components/ui/Primitives';

interface TradeDetailPageProps {
  trade: Trade;
  playbooks: Playbook[];
  tags: Tag[];
  onBack: () => void;
  onUpdateTrade: (
    tradeId: string,
    payload: {
      playbookId?: string | null;
      setupTags?: string[];
      mistakeTags?: string[];
      rating?: number;
      journal?: {
        preMarketPlan: string;
        executionReview: string;
        psychologicalState: string;
        mood: JournalMood;
        screenshots: string[];
        checklistCompleted: string[];
      };
    }
  ) => Promise<void>;
  onCreateTag: (name: string, type: 'SETUP' | 'MISTAKE') => Promise<void>;
  onDeleteTrade: (tradeId: string) => Promise<void>;
}

const MOODS: JournalMood[] = ['DISCIPLINED', 'FOCUSED', 'CONFIDENT', 'ANXIOUS', 'TILTED'];

const NOTE_TEMPLATES = [
  {
    label: 'Pre-Market Plan',
    field: 'preMarketPlan' as const,
    text: 'Key Levels: PDH / PDL / VWAP. Primary bias: wait for 5m opening range confirmation with relative volume > 1.8x before committing capital.',
  },
  {
    label: 'Execution Review',
    field: 'executionReview' as const,
    text: 'Entry timing aligned with playbook trigger. Managed risk cleanly at invalidation level and scaled out at predetermined targets.',
  },
  {
    label: 'Psychological State',
    field: 'psychologicalState' as const,
    text: 'Maintained calm detachment throughout the hold. No hesitation on entry or stop execution.',
  },
];

export function TradeDetailPage({
  trade,
  playbooks,
  tags,
  onBack,
  onUpdateTrade,
  onCreateTag,
  onDeleteTrade,
}: TradeDetailPageProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [playbookId, setPlaybookId] = useState<string>(trade.playbookId || '');
  const [setupTags, setSetupTags] = useState<string[]>(trade.setupTags);
  const [mistakeTags, setMistakeTags] = useState<string[]>(trade.mistakeTags);
  const [preMarketPlan, setPreMarketPlan] = useState(trade.journal?.preMarketPlan || '');
  const [executionReview, setExecutionReview] = useState(trade.journal?.executionReview || '');
  const [psychologicalState, setPsychologicalState] = useState(
    trade.journal?.psychologicalState || ''
  );
  const [mood, setMood] = useState<JournalMood>(trade.journal?.mood || 'FOCUSED');
  const [screenshots, setScreenshots] = useState<string[]>(trade.journal?.screenshots || []);
  const [checklistCompleted, setChecklistCompleted] = useState<string[]>(
    trade.journal?.checklistCompleted || []
  );

  const [newTagText, setNewTagText] = useState('');
  const [newTagType, setNewTagType] = useState<'SETUP' | 'MISTAKE'>('SETUP');
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    setPlaybookId(trade.playbookId || '');
    setSetupTags(trade.setupTags);
    setMistakeTags(trade.mistakeTags);
    setPreMarketPlan(trade.journal?.preMarketPlan || '');
    setExecutionReview(trade.journal?.executionReview || '');
    setPsychologicalState(trade.journal?.psychologicalState || '');
    setMood(trade.journal?.mood || 'FOCUSED');
    setScreenshots(trade.journal?.screenshots || []);
    setChecklistCompleted(trade.journal?.checklistCompleted || []);
  }, [trade]);

  const activePlaybook = useMemo(
    () => playbooks.find((p) => p.id === playbookId) || null,
    [playbooks, playbookId]
  );

  const availableSetups = useMemo(
    () => tags.filter((t) => t.type === 'SETUP').map((t) => t.name),
    [tags]
  );
  const availableMistakes = useMemo(
    () => tags.filter((t) => t.type === 'MISTAKE').map((t) => t.name),
    [tags]
  );

  const scalingSummary = useMemo(() => {
    const sorted = [...trade.executions].sort(
      (a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime()
    );
    let inCount = 0;
    let outCount = 0;
    let runningOpenQty = 0;
    let runningEntryQty = 0;
    let runningEntryNotional = 0;
    let swapSum = 0;
    const entryQtys: number[] = [];

    const rows = sorted.map((ex) => {
      const isEntry =
        ex.direction === 'IN' ||
        (!ex.direction &&
          ((trade.side === 'LONG' && ex.side === 'BUY') ||
            (trade.side === 'SHORT' && ex.side === 'SELL')));

      let legLabel: string;
      if (isEntry) {
        inCount += 1;
        runningOpenQty += ex.quantity;
        runningEntryQty += ex.quantity;
        runningEntryNotional += ex.price * ex.quantity;
        entryQtys.push(ex.quantity);
        legLabel = `IN #${inCount}`;
      } else {
        outCount += 1;
        runningOpenQty = Math.max(0, runningOpenQty - ex.quantity);
        legLabel = `OUT #${outCount}`;
      }

      swapSum += ex.swap ?? 0;
      const runningBePrice =
        runningEntryQty > 1e-8 ? runningEntryNotional / runningEntryQty : trade.entryPrice;

      return {
        ex,
        isEntry,
        legLabel,
        runningOpenQty: Number(runningOpenQty.toFixed(4)),
        runningBePrice,
      };
    });

    const minLot = entryQtys.length > 0 ? Math.min(...entryQtys) : trade.quantity;
    const maxLot = entryQtys.length > 0 ? Math.max(...entryQtys) : trade.quantity;
    const netSwap = trade.swap !== undefined ? trade.swap : Number(swapSum.toFixed(2));

    return {
      rows,
      entryLegsCount: inCount,
      exitLegsCount: outCount,
      minLot,
      maxLot,
      netSwap,
    };
  }, [trade]);

  const toggleSetup = (name: string) => {
    setSetupTags((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const toggleMistake = (name: string) => {
    setMistakeTags((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const toggleRule = (ruleId: string) => {
    setChecklistCompleted((prev) =>
      prev.includes(ruleId) ? prev.filter((x) => x !== ruleId) : [...prev, ruleId]
    );
  };

  const compressImageToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Failed to decode image'));
        img.onload = () => {
          const maxDim = 1200;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const width = Math.max(1, Math.round(img.width * scale));
          const height = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(String(reader.result));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          resolve(dataUrl.slice(0, 240000));
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });

  const handleImageFiles = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach((file) => {
      if (!file.type.startsWith('image/')) return;
      void compressImageToDataUrl(file).then((dataUrl) => {
        setScreenshots((prev) => (prev.length >= 5 ? prev : [...prev, dataUrl]));
      });
    });
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          void compressImageToDataUrl(file).then((dataUrl) => {
            setScreenshots((prev) => (prev.length >= 5 ? prev : [...prev, dataUrl]));
          });
        }
      }
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onUpdateTrade(trade.id, {
        playbookId: playbookId || null,
        setupTags,
        mistakeTags,
        journal: {
          preMarketPlan,
          executionReview,
          psychologicalState,
          mood,
          screenshots,
          checklistCompleted,
        },
      });
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleAddTag = async () => {
    const trimmed = newTagText.trim();
    if (!trimmed) return;
    await onCreateTag(trimmed, newTagType);
    if (newTagType === 'SETUP' && !setupTags.includes(trimmed)) {
      setSetupTags((prev) => [...prev, trimmed]);
    } else if (newTagType === 'MISTAKE' && !mistakeTags.includes(trimmed)) {
      setMistakeTags((prev) => [...prev, trimmed]);
    }
    setNewTagText('');
  };

  return (
    <div className="space-y-5" onPaste={handlePaste}>
      {/* Top Trade Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FCF9FD] border border-[#241E2B]/15 rounded-2xl px-5 py-4 shadow-[0_2px_10px_rgba(30,27,24,0.04)]">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="p-2 rounded-xl bg-[#F1E9F6] border border-[#241E2B]/15 text-[#564E63] hover:text-[#241E2B] hover:border-[#241E2B]/35 cursor-pointer"
            aria-label="Back to trades"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div>
            <div className="flex items-center gap-3">
              <h2 className="font-heading text-2xl tracking-[0.01em] text-[#241E2B]">
                {trade.symbol}
              </h2>
              <span
                className={cn(
                  'font-mono text-xs font-semibold',
                  trade.side === 'LONG' ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                )}
              >
                {trade.side}
              </span>
              <span className="text-[#847B92]">·</span>
              <span
                className={cn(
                  'font-mono text-xs font-semibold px-2 py-0.5 rounded-md border',
                  trade.status === 'WIN'
                    ? 'bg-[#DCEBE6] text-[#1D6B4B] border-[#9BC3B5]'
                    : trade.status === 'LOSS'
                      ? 'bg-[#FDDEE4] text-[#A93B4E] border-[#DFADB6]'
                      : 'bg-[#D9D8EA]/70 text-[#564E63] border-[#B7B3D2]'
                )}
              >
                {trade.status}
              </span>
              {scalingSummary.entryLegsCount > 1 && (
                <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-[#D9D8EA] border border-[#241E2B]/20 text-[#241E2B]">
                  {scalingSummary.entryLegsCount} pos
                </span>
              )}
            </div>
            <p className="text-xs text-[#564E63] font-mono tabular-nums mt-1">
              {formatDateTimeShort(trade.openTime)} → {formatDateTimeShort(trade.closeTime)} · Hold{' '}
              {formatDuration(trade.holdDurationSec)} · {trade.broker}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 font-mono tabular-nums">
          <div>
            <span className="font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-[#564E63] block">
              Net P&amp;L
            </span>
            <span
              className={cn(
                'text-lg font-bold',
                trade.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
              )}
            >
              {formatCurrency(trade.netPnl, { signed: true })}
            </span>
          </div>
          <div>
            <span className="font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-[#564E63] block">
              Net ROI
            </span>
            <span
              className={cn(
                'text-sm font-semibold',
                trade.netRoi >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
              )}
            >
              {formatPercent(trade.netRoi)}
            </span>
          </div>
          <div>
            <span className="font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-[#564E63] block">
              R-Multiple
            </span>
            <span
              className={cn(
                'text-sm font-semibold',
                trade.rMultiple >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
              )}
            >
              {formatRMultiple(trade.rMultiple)}
            </span>
          </div>
          <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>
            {savedBanner ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span>{savedBanner ? 'Saved' : saving ? 'Saving...' : 'Save Journal'}</span>
          </Button>
          {confirmDelete ? (
            <div className="flex items-center gap-1.5">
              <Button
                variant="danger"
                size="sm"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    await onDeleteTrade(trade.id);
                  } finally {
                    setDeleting(false);
                  }
                }}
              >
                {deleting ? 'Deleting...' : 'Confirm'}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </Button>
            </div>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete trade"
              title="Delete trade"
            >
              <Trash2 className="w-3.5 h-3.5 text-[#847B92] hover:text-[#A93B4E]" />
            </Button>
          )}
        </div>
      </div>

      {/* Main Split: Chart + Executions (Left 7 cols) | Journaling & Tagging (Right 5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 space-y-5">
          <TradeReplayChart trade={trade} />

          {/* Execution Stats Strip */}
          <SurfaceCard className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono tabular-nums">
            <div>
              <span className="font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-[#564E63] block">
                Entry Avg
              </span>
              <span className="text-sm font-semibold text-[#241E2B]">
                {formatPrice(trade.entryPrice, trade.assetClass, trade.symbol)}
              </span>
            </div>
            <div>
              <span className="font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-[#564E63] block">
                Exit Avg
              </span>
              <span className="text-sm font-semibold text-[#241E2B]">
                {formatPrice(trade.exitPrice, trade.assetClass, trade.symbol)}
              </span>
            </div>
            <div>
              <span className="font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-[#564E63] block">
                Total Qty
              </span>
              <span className="text-sm font-semibold text-[#241E2B]">{trade.quantity}</span>
            </div>
            <div>
              <span className="font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-[#564E63] block">
                Commissions
              </span>
              <span className="text-sm font-semibold text-[#564E63]">
                {formatCurrency(trade.commission)}
              </span>
            </div>
          </SurfaceCard>

          {/* Martingale / Position Scaling Breakdown */}
          {scalingSummary.entryLegsCount > 1 && (
            <SurfaceCard className="p-4 bg-[#D9D8EA]/35 border-[#B7B3D2]">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="font-heading text-base tracking-[0.01em] text-[#241E2B]">
                  Martingale / Position Scaling Breakdown
                </h3>
                <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#FCF9FD] border border-[#241E2B]/18 text-[#241E2B]">
                  {scalingSummary.entryLegsCount} in · {scalingSummary.exitLegsCount} out
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono tabular-nums">
                <div>
                  <span className="font-display text-[10px] font-semibold uppercase tracking-[0.06em] text-[#564E63] block">
                    Entry Layers
                  </span>
                  <span className="text-sm font-semibold text-[#241E2B]">
                    {scalingSummary.entryLegsCount} positions
                  </span>
                </div>
                <div>
                  <span className="font-display text-[10px] font-semibold uppercase tracking-[0.06em] text-[#564E63] block">
                    Total Lots / Qty
                  </span>
                  <span className="text-sm font-semibold text-[#241E2B]">{trade.quantity}</span>
                </div>
                <div>
                  <span className="font-display text-[10px] font-semibold uppercase tracking-[0.06em] text-[#564E63] block">
                    Lot Sizing Range
                  </span>
                  <span className="text-sm font-semibold text-[#241E2B]">
                    {scalingSummary.minLot === scalingSummary.maxLot
                      ? scalingSummary.minLot
                      : `${scalingSummary.minLot} → ${scalingSummary.maxLot}`}
                  </span>
                </div>
                <div>
                  <span className="font-display text-[10px] font-semibold uppercase tracking-[0.06em] text-[#564E63] block">
                    Avg Entry (BE)
                  </span>
                  <span className="text-sm font-semibold text-[#241E2B]">
                    {formatPrice(trade.entryPrice, trade.assetClass, trade.symbol)}
                  </span>
                </div>
                <div>
                  <span className="font-display text-[10px] font-semibold uppercase tracking-[0.06em] text-[#564E63] block">
                    Net Swap
                  </span>
                  <span
                    className={cn(
                      'text-sm font-semibold',
                      scalingSummary.netSwap >= 0 ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                    )}
                  >
                    {formatCurrency(scalingSummary.netSwap, { signed: true })}
                  </span>
                </div>
              </div>
            </SurfaceCard>
          )}

          {/* Executions Ledger */}
          <SurfaceCard className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#241E2B]/12 flex items-center justify-between gap-2">
              <h3 className="font-heading text-base tracking-[0.01em] text-[#241E2B]">
                Order Executions ({scalingSummary.rows.length})
              </h3>
              {scalingSummary.entryLegsCount > 1 && (
                <span className="text-[11px] font-mono text-[#564E63]">
                  Cumulative open size &amp; running break-even average
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F1E9F6] font-display text-[11px] uppercase tracking-[0.06em] text-[#564E63] border-b border-[#241E2B]/12">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Leg</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Timestamp</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Action</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Quantity</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Fill Price</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Running Pos</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Avg Entry (BE)</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Fee</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#241E2B]/10 font-mono tabular-nums">
                  {scalingSummary.rows.map(({ ex, isEntry, legLabel, runningOpenQty, runningBePrice }) => (
                    <tr key={ex.id} className="hover:bg-[#F6E7EC]">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded-md border',
                            isEntry
                              ? 'bg-[#DCEBE6] text-[#1D6B4B] border-[#9BC3B5]'
                              : 'bg-[#FDDEE4] text-[#A93B4E] border-[#DFADB6]'
                          )}
                        >
                          {legLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#564E63] whitespace-nowrap">
                        {formatDateTimeShort(ex.executedAt)}
                      </td>
                      <td
                        className={cn(
                          'py-2.5 px-3 font-semibold whitespace-nowrap',
                          ex.side === 'BUY' ? 'text-[#1D6B4B]' : 'text-[#A93B4E]'
                        )}
                      >
                        {ex.side}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#241E2B]">{ex.quantity}</td>
                      <td className="py-2.5 px-3 text-right text-[#241E2B] font-medium">
                        {formatPrice(ex.price, trade.assetClass, trade.symbol)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#241E2B]">
                        {runningOpenQty.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#564E63]">
                        {formatPrice(runningBePrice, trade.assetClass, trade.symbol)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#564E63] whitespace-nowrap">
                        <span>{formatCurrency(ex.commission)}</span>
                        {ex.swap !== undefined && ex.swap !== 0 && (
                          <span className="block text-[10px] text-[#847B92]">
                            Swap {ex.swap >= 0 ? '+' : ''}
                            {formatCurrency(ex.swap)}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SurfaceCard>
        </div>

        {/* Journaling & Tagging Panel */}
        <div className="xl:col-span-5 space-y-5">
          {/* Playbook & Tags */}
          <SurfaceCard className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base tracking-[0.01em] text-[#241E2B]">
                Playbook &amp; Tagging
              </h3>
              <SelectInput
                ariaLabel="Assign Playbook"
                value={playbookId}
                onChange={(val) => {
                  setPlaybookId(val);
                  const pb = playbooks.find((p) => p.id === val);
                  if (pb && !setupTags.includes(pb.name)) {
                    setSetupTags((prev) => [...prev, pb.name]);
                  }
                }}
                options={[
                  { value: '', label: 'Select Playbook...' },
                  ...playbooks.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
            </div>

            {activePlaybook && (
              <div className="bg-[#F6E7EC] border border-[#241E2B]/15 rounded-xl p-3.5 space-y-2">
                <div className="font-display text-xs font-semibold uppercase tracking-[0.04em] text-[#241E2B]">
                  {activePlaybook.name} Checklist
                </div>
                {activePlaybook.rules.map((rule) => {
                  const checked = checklistCompleted.includes(rule.id);
                  return (
                    <label
                      key={rule.id}
                      className="flex items-start gap-2.5 text-xs text-[#564E63] cursor-pointer hover:text-[#241E2B]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRule(rule.id)}
                        className="mt-0.5 accent-[#241E2B] rounded cursor-pointer"
                      />
                      <span className={checked ? 'line-through text-[#847B92]' : ''}>
                        {rule.text}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            {/* Setup Tags */}
            <div>
              <span className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#564E63] block mb-2">
                Playbook Setups
              </span>
              <div className="flex flex-wrap gap-1.5">
                {availableSetups.map((name) => {
                  const selected = setupTags.includes(name);
                  return (
                    <button
                      key={name}
                      onClick={() => toggleSetup(name)}
                      className={cn(
                        'px-2.5 py-1 text-xs rounded-lg border transition-colors cursor-pointer',
                        selected
                          ? 'bg-[#D9D8EA] border-[#241E2B] text-[#241E2B] font-medium'
                          : 'bg-[#FCF9FD] border-[#241E2B]/20 text-[#564E63] hover:text-[#241E2B]'
                      )}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mistake Tags */}
            <div>
              <span className="font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#564E63] block mb-2">
                Execution Mistakes
              </span>
              <div className="flex flex-wrap gap-1.5">
                {availableMistakes.map((name) => {
                  const selected = mistakeTags.includes(name);
                  return (
                    <button
                      key={name}
                      onClick={() => toggleMistake(name)}
                      className={cn(
                        'px-2.5 py-1 text-xs rounded-lg border transition-colors cursor-pointer',
                        selected
                          ? 'bg-[#FDDEE4] border-[#DFADB6] text-[#A93B4E] font-medium'
                          : 'bg-[#FCF9FD] border-[#241E2B]/20 text-[#564E63] hover:text-[#241E2B]'
                      )}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Create Tag */}
            <div className="flex items-center gap-2 pt-2 border-t border-[#241E2B]/12">
              <input
                type="text"
                value={newTagText}
                onChange={(e) => setNewTagText(e.target.value)}
                placeholder="New custom tag..."
                className="flex-1 bg-[#F1E9F6]/45 border border-[#241E2B]/20 rounded-xl px-3 py-1.5 text-xs text-[#241E2B] placeholder:text-[#847B92] focus:outline-none focus:ring-2 focus:ring-[#241E2B]"
              />
              <SelectInput
                ariaLabel="Tag type"
                value={newTagType}
                onChange={(v) => setNewTagType(v as 'SETUP' | 'MISTAKE')}
                options={[
                  { value: 'SETUP', label: 'Setup' },
                  { value: 'MISTAKE', label: 'Mistake' },
                ]}
              />
              <Button variant="secondary" size="sm" onClick={handleAddTag}>
                <Plus className="w-3.5 h-3.5" />
              </Button>
            </div>
          </SurfaceCard>

          {/* Rich Notes Editor with Templates */}
          <SurfaceCard className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base tracking-[0.01em] text-[#241E2B]">
                Trade Journal &amp; Notes
              </h3>
              <SelectInput
                ariaLabel="Trading Mood"
                value={mood}
                onChange={(v) => setMood(v as JournalMood)}
                options={MOODS.map((m) => ({ value: m, label: `Mood: ${m}` }))}
              />
            </div>

            {/* Template Quick Fill */}
            <div className="flex flex-wrap gap-1.5">
              {NOTE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  onClick={() => {
                    if (tpl.field === 'preMarketPlan') setPreMarketPlan(tpl.text);
                    if (tpl.field === 'executionReview') setExecutionReview(tpl.text);
                    if (tpl.field === 'psychologicalState') setPsychologicalState(tpl.text);
                  }}
                  className="px-2.5 py-1 font-display text-[11px] font-semibold uppercase tracking-[0.04em] bg-[#F1E9F6] hover:bg-[#FAF0D5] border border-[#241E2B]/18 rounded-lg text-[#241E2B] cursor-pointer transition-colors"
                >
                  + Insert {tpl.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#564E63] mb-1">
                  Pre-Market Plan
                </label>
                <textarea
                  rows={2}
                  value={preMarketPlan}
                  onChange={(e) => setPreMarketPlan(e.target.value)}
                  placeholder="Key levels, catalyst, invalidation thesis..."
                  className="w-full bg-[#F1E9F6]/45 border border-[#241E2B]/20 rounded-xl px-3 py-2 text-xs text-[#241E2B] placeholder:text-[#847B92] focus:outline-none focus:ring-2 focus:ring-[#241E2B]"
                />
              </div>

              <div>
                <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#564E63] mb-1">
                  Execution Review
                </label>
                <textarea
                  rows={3}
                  value={executionReview}
                  onChange={(e) => setExecutionReview(e.target.value)}
                  placeholder="Did entry, scaling, and exit follow your playbook?"
                  className="w-full bg-[#F1E9F6]/45 border border-[#241E2B]/20 rounded-xl px-3 py-2 text-xs text-[#241E2B] placeholder:text-[#847B92] focus:outline-none focus:ring-2 focus:ring-[#241E2B]"
                />
              </div>

              <div>
                <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#564E63] mb-1">
                  Psychological State
                </label>
                <textarea
                  rows={2}
                  value={psychologicalState}
                  onChange={(e) => setPsychologicalState(e.target.value)}
                  placeholder="Mindset, focus level, emotional discipline..."
                  className="w-full bg-[#F1E9F6]/45 border border-[#241E2B]/20 rounded-xl px-3 py-2 text-xs text-[#241E2B] placeholder:text-[#847B92] focus:outline-none focus:ring-2 focus:ring-[#241E2B]"
                />
              </div>
            </div>

            {/* Screenshot Dropzone / Paste */}
            <div>
              <span className="block font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#564E63] mb-1.5">
                Chart Markups (Upload or Paste Ctrl+V)
              </span>
              <label className="flex items-center justify-center gap-2 border-2 border-dashed border-[#241E2B]/25 hover:border-[#241E2B] bg-[#F1E9F6]/45 rounded-xl p-3.5 text-xs text-[#564E63] hover:text-[#241E2B] cursor-pointer transition-colors">
                <ImagePlus className="w-4 h-4 text-[#241E2B]" />
                <span>Drop chart screenshot or click to upload</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => handleImageFiles(e.target.files)}
                />
              </label>

              {screenshots.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5 mt-3">
                  {screenshots.map((src, idx) => (
                    <div
                      key={idx}
                      className="relative group rounded-xl overflow-hidden border border-[#241E2B]/18 bg-[#F6E7EC]"
                    >
                      <img
                        src={src}
                        alt={`Chart markup ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-24 object-cover"
                      />
                      <button
                        onClick={() =>
                          setScreenshots((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove screenshot"
                        className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-[#241E2B]/85 text-[#FCF9FD] opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </SurfaceCard>
        </div>
      </div>
    </div>
  );
}
