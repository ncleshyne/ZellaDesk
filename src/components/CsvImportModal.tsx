import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Tag as TagIcon,
  Upload,
  X,
} from 'lucide-react';
import {
  autoParseTradeFile,
  convertRoundTripTradesToTrades,
  generateSampleMartingaleMt5Csv,
  generateSampleMt5Csv,
  generateSampleStandardCsv,
  type GroupingMode,
  type NormalizedExecution,
} from '../lib/tradeParser';
import {
  cn,
  formatCurrency,
  formatDateTimeShort,
  formatPrice,
} from '../lib/utils';
import type { AssetClass, Playbook, Trade } from '../types/trading';
import { Button, SelectInput } from './ui/Primitives';

interface ImportConfirmPayload {
  trades: Trade[];
  rawExecutions: NormalizedExecution[];
  appliedSetupTag: string;
}

interface ImportResultSummary {
  importedCount: number;
  skippedDuplicates: number;
  rawExecutionsSaved: number;
}

interface CsvImportModalProps {
  open: boolean;
  onClose: () => void;
  playbooks: Playbook[];
  setupTags: string[];
  onImportConfirm: (payload: ImportConfirmPayload) => Promise<ImportResultSummary>;
}

const PRESET_BATCH_TAGS = ['SMC Liquidity Sweep', 'London Breakout'];

export function CsvImportModal({
  open,
  onClose,
  playbooks,
  setupTags,
  onImportConfirm,
}: CsvImportModalProps) {
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [defaultSetupTag, setDefaultSetupTag] = useState('');
  const [customSetupTag, setCustomSetupTag] = useState('');
  const [groupingMode, setGroupingMode] = useState<GroupingMode>('FIFO');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<ImportResultSummary | null>(null);

  const batchTagOptions = useMemo(() => {
    const merged = new Set<string>(PRESET_BATCH_TAGS);
    for (const pb of playbooks) merged.add(pb.name);
    for (const t of setupTags) merged.add(t);
    return Array.from(merged).sort();
  }, [playbooks, setupTags]);

  const effectiveDefaultTag =
    defaultSetupTag === '__CUSTOM__' ? customSetupTag.trim() : defaultSetupTag;

  const parsedResult = useMemo(() => {
    if (!csvText.trim()) return null;
    try {
      const result = autoParseTradeFile(csvText, groupingMode);
      const netPnlPreview = result.trades.reduce((acc, t) => acc + t.netPnl, 0);
      return { ...result, netPnlPreview, parseError: null as string | null };
    } catch (err) {
      return {
        format: 'GENERIC_CSV' as const,
        executions: [] as NormalizedExecution[],
        trades: [],
        netPnlPreview: 0,
        parseError: (err as Error).message || 'Unable to parse CSV file.',
      };
    }
  }, [csvText, groupingMode]);

  if (!open) return null;

  const handleFile = (file: File) => {
    setErrorMsg(null);
    setImportSummary(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
    };
    reader.readAsText(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const handleDownloadSample = () => {
    const content = generateSampleMt5Csv();
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mt5_tickmill_sample_report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadSampleMt5 = () => {
    setErrorMsg(null);
    setImportSummary(null);
    setFileName('mt5_tickmill_sample_report.csv');
    setCsvText(generateSampleMt5Csv());
  };

  const handleLoadSampleMartingale = () => {
    setErrorMsg(null);
    setImportSummary(null);
    setGroupingMode('CYCLE');
    setFileName('mt5_martingale_basket_sample.csv');
    setCsvText(generateSampleMartingaleMt5Csv());
  };

  const handleLoadSampleStandard = () => {
    setErrorMsg(null);
    setImportSummary(null);
    setFileName('deltazero_standard_executions.csv');
    setCsvText(generateSampleStandardCsv());
  };

  const handleConfirmImport = async () => {
    if (!parsedResult || parsedResult.trades.length === 0) return;
    setSubmitting(true);
    setErrorMsg(null);
    setImportSummary(null);
    try {
      const convertedTrades = convertRoundTripTradesToTrades(
        parsedResult.format,
        parsedResult.trades,
        effectiveDefaultTag,
        playbooks
      );
      const summary = await onImportConfirm({
        trades: convertedTrades,
        rawExecutions: parsedResult.executions,
        appliedSetupTag: effectiveDefaultTag,
      });

      if (summary.skippedDuplicates > 0) {
        setImportSummary(summary);
      } else {
        setCsvText('');
        setFileName(null);
        setImportSummary(null);
        onClose();
      }
    } catch (err) {
      setErrorMsg((err as Error).message || 'Import failed');
    } finally {
      setSubmitting(false);
    }
  };

  const formatBannerLabel =
    parsedResult?.format === 'MT5_REPORT'
      ? 'Detected: MetaTrader 5 / Tickmill Report'
      : 'Detected: Standard Execution CSV';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-[#1E1B18]/35 backdrop-blur-xs" onClick={onClose} />

      <div className="relative z-10 w-full max-w-4xl bg-[#FFFDF9] border border-[#1E1B18]/20 rounded-2xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E1B18]/12 bg-[#FAF4EE]">
          <div>
            <h2 className="font-heading text-xl tracking-[0.01em] text-[#1E1B18]">
              Import Trades &amp; Executions
            </h2>
            <p className="text-xs text-[#544D4A] mt-0.5">
              Drop any MetaTrader 5 / Tickmill report or standard execution CSV — supports Martingale scale-in baskets and FIFO pairing.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-xl text-[#544D4A] hover:text-[#1E1B18] hover:bg-[#FBEBF0] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          {/* Quick Sample Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={handleLoadSampleMt5}>
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#6E80B8]" />
                <span>Load Sample MT5 Report</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={handleLoadSampleMartingale}>
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#945D14]" />
                <span>Load Martingale Sample</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={handleLoadSampleStandard}>
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#1D6B4B]" />
                <span>Load Standard CSV</span>
              </Button>
            </div>

            <Button variant="secondary" size="sm" onClick={handleDownloadSample}>
              <Download className="w-3.5 h-3.5" />
              <span>Download Sample CSV</span>
            </Button>
          </div>

          {/* Drag & Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={cn(
              'border-2 border-dashed rounded-2xl p-6 text-center transition-colors',
              isDragging
                ? 'border-[#1E1B18] bg-[#F4EDC0]/55'
                : 'border-[#1E1B18]/25 bg-[#FBEBF0]/60'
            )}
          >
            <Upload className="w-6 h-6 text-[#1E1B18] mx-auto mb-2" />
            <p className="font-display text-sm font-semibold uppercase tracking-[0.04em] text-[#1E1B18]">
              {fileName ? `Loaded: ${fileName}` : 'Drop broker .csv report here, or browse'}
            </p>
            <p className="text-xs text-[#544D4A] mt-1">
              Auto-detects MetaTrader 5 / Tickmill Deal Reports and Standard Execution CSVs
            </p>
            <label className="inline-block mt-3 px-4 py-1.5 bg-[#FFFDF9] hover:bg-[#EAE090] border border-[#1E1B18]/25 rounded-xl font-display text-xs font-semibold uppercase tracking-[0.06em] text-[#1E1B18] cursor-pointer transition-colors">
              Choose CSV File
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                }}
              />
            </label>
          </div>

          {/* Paste fallback */}
          <div>
            <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-[#544D4A] mb-1.5">
              Or paste raw CSV / MT5 report content directly
            </label>
            <textarea
              rows={3}
              value={csvText}
              onChange={(e) => {
                setImportSummary(null);
                setErrorMsg(null);
                setCsvText(e.target.value);
              }}
              placeholder="symbol,side,quantity,price,commission,executed_at,asset_class,setup_tag"
              className="w-full bg-[#FBEBF0]/45 border border-[#1E1B18]/20 rounded-xl px-3 py-2 text-xs font-mono text-[#1E1B18] placeholder:text-[#8B827E] focus:outline-none focus:ring-2 focus:ring-[#1E1B18]"
            />
          </div>

          {/* Auto-Detection Banner & Batch Tagging & Pre-Import Preview */}
          {parsedResult && (
            <div className="space-y-4">
              {parsedResult.parseError ? (
                <div className="flex items-center gap-2.5 text-xs text-[#B9443A] bg-[#FCE0D8] border border-[#E8A598] rounded-xl px-4 py-3">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{parsedResult.parseError}</span>
                </div>
              ) : (
                <>
                  {/* 1. Auto-Detection Banner */}
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#DCECE1] border border-[#94BEA3] rounded-xl px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-[#1D6B4B] shrink-0" />
                      <span className="font-display text-xs font-semibold uppercase tracking-[0.06em] text-[#1E1B18]">
                        {formatBannerLabel}
                      </span>
                    </div>

                    {/* Summary Bar */}
                    <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
                      <span className="text-[#544D4A]">
                        <strong className="text-[#1E1B18]">{parsedResult.executions.length}</strong>{' '}
                        Executions Found
                      </span>
                      <span className="text-[#8B827E]">·</span>
                      <span className="text-[#544D4A]">
                        <strong className="text-[#1E1B18]">{parsedResult.trades.length}</strong>{' '}
                        Completed Round-Trip Trades
                      </span>
                      <span className="text-[#8B827E]">·</span>
                      <span className="text-[#544D4A]">
                        Net P&amp;L Preview:{' '}
                        <strong
                          className={
                            parsedResult.netPnlPreview >= 0
                              ? 'text-[#1D6B4B]'
                              : 'text-[#B9443A]'
                          }
                        >
                          {formatCurrency(parsedResult.netPnlPreview, { signed: true })}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Position Grouping Mode Toggle */}
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FAF4EE] border border-[#1E1B18]/15 rounded-xl px-4 py-3">
                    <div>
                      <div className="font-display text-xs font-semibold uppercase tracking-[0.04em] text-[#1E1B18]">
                        Position Grouping Mode
                      </div>
                      <div className="text-[11px] text-[#544D4A]">
                        {groupingMode === 'FIFO'
                          ? 'Matches every closed broker position 1-to-1 with exact MT5 / FIFO totals.'
                          : 'Groups all Martingale / grid layers from flat (0) back to flat (0) into 1 unified trade.'}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 bg-[#FFFDF9] border border-[#1E1B18]/15 rounded-xl p-1">
                      <button
                        type="button"
                        onClick={() => setGroupingMode('FIFO')}
                        className={cn(
                          'px-3 py-1.5 font-display text-[11px] font-semibold uppercase tracking-[0.06em] rounded-lg transition-colors cursor-pointer whitespace-nowrap',
                          groupingMode === 'FIFO'
                            ? 'bg-[#1E1B18] text-[#FFFDF9]'
                            : 'text-[#544D4A] hover:text-[#1E1B18]'
                        )}
                      >
                        Per-Position / FIFO (Exact Match)
                      </button>
                      <button
                        type="button"
                        onClick={() => setGroupingMode('CYCLE')}
                        className={cn(
                          'px-3 py-1.5 font-display text-[11px] font-semibold uppercase tracking-[0.06em] rounded-lg transition-colors cursor-pointer whitespace-nowrap',
                          groupingMode === 'CYCLE'
                            ? 'bg-[#1E1B18] text-[#FFFDF9]'
                            : 'text-[#544D4A] hover:text-[#1E1B18]'
                        )}
                      >
                        Martingale / Cycle (0 → Flat)
                      </button>
                    </div>
                  </div>

                  {/* 3. Batch Tagging on Import */}
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FAF4EE] border border-[#1E1B18]/15 rounded-xl px-4 py-3">
                    <div className="flex items-center gap-2">
                      <TagIcon className="w-3.5 h-3.5 text-[#1E1B18] shrink-0" />
                      <div>
                        <div className="font-display text-xs font-semibold uppercase tracking-[0.04em] text-[#1E1B18]">
                          Batch Playbook / Setup Tag (for untagged trades)
                        </div>
                        <div className="text-[11px] text-[#544D4A]">
                          Applied automatically to any imported trade with an empty setupTag
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <SelectInput
                        ariaLabel="Default Playbook or Setup Tag"
                        value={defaultSetupTag}
                        onChange={setDefaultSetupTag}
                        options={[
                          { value: '', label: 'None (Keep Untagged)' },
                          ...batchTagOptions.map((t) => ({ value: t, label: t })),
                          { value: '__CUSTOM__', label: '+ Custom Tag...' },
                        ]}
                      />
                      {defaultSetupTag === '__CUSTOM__' && (
                        <input
                          type="text"
                          value={customSetupTag}
                          onChange={(e) => setCustomSetupTag(e.target.value)}
                          placeholder="Enter setup tag..."
                          className="bg-[#FFFDF9] border border-[#1E1B18]/20 rounded-xl px-3 py-1.5 text-xs text-[#1E1B18] placeholder:text-[#8B827E] focus:outline-none focus:ring-2 focus:ring-[#1E1B18]"
                        />
                      )}
                    </div>
                  </div>

                  {/* 2. Pre-Import Preview Table */}
                  {parsedResult.trades.length > 0 ? (
                    <div className="border border-[#1E1B18]/15 rounded-xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#FBEBF0] font-display text-[11px] uppercase tracking-[0.06em] text-[#544D4A] border-b border-[#1E1B18]/12">
                            <tr>
                              <th className="py-2.5 px-3 font-semibold">Symbol</th>
                              <th className="py-2.5 px-3 font-semibold">Side</th>
                              <th className="py-2.5 px-3 font-semibold">Entry / Exit Time</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Lots / Qty</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Entry Price</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Exit Price</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Comm / Swap</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Net P&amp;L</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#1E1B18]/10 font-mono tabular-nums">
                            {parsedResult.trades.slice(0, 150).map((t, idx) => {
                              const resolvedSetup = t.setupTag || effectiveDefaultTag;
                              const commSwapTotal = t.commission - t.swap;
                              return (
                                <tr
                                  key={`${t.symbol}_${t.entryTime}_${idx}`}
                                  className="hover:bg-[#FBEBF0]/55"
                                >
                                  <td className="py-2.5 px-3">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-display font-semibold text-[#1E1B18]">
                                        {t.symbol}
                                      </span>
                                      {(t.entryLegsCount > 1 || t.exitLegsCount > 1) && (
                                        <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-[#DCE1F2] border border-[#B4BEDE] text-[#1E1B18] whitespace-nowrap">
                                          {t.entryLegsCount} in · {t.exitLegsCount} out
                                        </span>
                                      )}
                                    </div>
                                    {resolvedSetup && (
                                      <div className="font-sans text-[10px] text-[#544D4A] truncate max-w-[160px] mt-0.5">
                                        {resolvedSetup}
                                      </div>
                                    )}
                                  </td>
                                  <td
                                    className={cn(
                                      'py-2.5 px-3 font-semibold',
                                      t.side === 'LONG' ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
                                    )}
                                  >
                                    {t.side}
                                  </td>
                                  <td className="py-2.5 px-3 text-[11px] text-[#1E1B18] whitespace-nowrap">
                                    <div>{formatDateTimeShort(t.entryTime)}</div>
                                    <div className="text-[#8B827E]">
                                      {formatDateTimeShort(t.exitTime)}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 text-right text-[#1E1B18]">
                                    {t.quantity}
                                  </td>
                                  <td className="py-2.5 px-3 text-right text-[#1E1B18]">
                                    {formatPrice(
                                      t.entryPrice,
                                      t.assetClass as AssetClass,
                                      t.symbol
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-right text-[#1E1B18]">
                                    {formatPrice(
                                      t.exitPrice,
                                      t.assetClass as AssetClass,
                                      t.symbol
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-right text-[#544D4A] whitespace-nowrap">
                                    <span>-{formatCurrency(t.commission)}</span>
                                    {t.swap !== 0 && (
                                      <span className="block text-[10px]">
                                        Swap {t.swap >= 0 ? '+' : ''}
                                        {formatCurrency(t.swap)}
                                      </span>
                                    )}
                                    {t.swap === 0 && commSwapTotal === 0 && (
                                      <span className="sr-only">0</span>
                                    )}
                                  </td>
                                  <td
                                    className={cn(
                                      'py-2.5 px-3 text-right font-semibold whitespace-nowrap',
                                      t.netPnl >= 0 ? 'text-[#1D6B4B]' : 'text-[#B9443A]'
                                    )}
                                  >
                                    {formatCurrency(t.netPnl, { signed: true })}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {parsedResult.trades.length > 150 && (
                        <div className="px-4 py-2 bg-[#FAF4EE] border-t border-[#1E1B18]/12 text-[11px] font-mono text-[#544D4A]">
                          Showing first 150 of {parsedResult.trades.length} parsed trades — all {parsedResult.trades.length} will be imported.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-[#945D14] bg-[#F4EDC0] border border-[#D9CF84] rounded-xl px-3 py-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>
                        Found {parsedResult.executions.length} executions, but no closed round-trip trades matched yet.
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {importSummary && (
            <div className="flex items-center justify-between gap-3 text-xs bg-[#DCECE1] border border-[#94BEA3] text-[#1E1B18] rounded-xl px-4 py-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1D6B4B] shrink-0" />
                <span>
                  Imported <strong className="font-mono text-[#1E1B18]">{importSummary.importedCount}</strong> new round-trip trades.{' '}
                  <strong className="font-mono text-[#945D14]">{importSummary.skippedDuplicates}</strong> overlapping duplicate{' '}
                  {importSummary.skippedDuplicates === 1 ? 'trade was' : 'trades were'} skipped automatically.
                </span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setImportSummary(null);
                  setCsvText('');
                  setFileName(null);
                  onClose();
                }}
              >
                Done
              </Button>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-center gap-2 text-xs text-[#B9443A] bg-[#FCE0D8] border border-[#E8A598] rounded-xl px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#1E1B18]/12 bg-[#FAF4EE]">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!parsedResult || parsedResult.trades.length === 0 || submitting}
            onClick={handleConfirmImport}
          >
            {submitting
              ? 'Importing...'
              : `Confirm Import (${parsedResult?.trades.length ?? 0})`}
          </Button>
        </div>
      </div>
    </div>
  );
}
