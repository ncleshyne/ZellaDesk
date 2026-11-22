import { RotateCcw } from 'lucide-react';
import type { DashboardFilters, DateRangeKey, TradeSide } from '../types/trading';
import { cn } from '../lib/utils';
import { SelectInput } from './ui/Primitives';

interface FilterBarProps {
  filters: DashboardFilters;
  onChange: (next: DashboardFilters) => void;
  symbols: string[];
  setupTags: string[];
}

const DATE_RANGES: { key: DateRangeKey; label: string }[] = [
  { key: 'TODAY', label: 'Today' },
  { key: '7D', label: '7D' },
  { key: '30D', label: '30D' },
  { key: 'YTD', label: 'YTD' },
  { key: 'ALL', label: 'All Time' },
];

const SIDES: { key: 'ALL' | TradeSide; label: string }[] = [
  { key: 'ALL', label: 'All Sides' },
  { key: 'LONG', label: 'Long' },
  { key: 'SHORT', label: 'Short' },
];

export function FilterBar({ filters, onChange, symbols, setupTags }: FilterBarProps) {
  const isFiltered =
    filters.dateRange !== 'ALL' ||
    filters.symbol !== 'ALL' ||
    filters.setupTag !== 'ALL' ||
    filters.side !== 'ALL';

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FFFDF9] border border-[#1E1B18]/15 rounded-2xl px-4 py-3">
      {/* Date Range Segmented Control */}
      <div className="flex items-center gap-1 bg-[#FBEBF0] border border-[#1E1B18]/15 rounded-xl p-1 overflow-x-auto max-w-full">
        {DATE_RANGES.map((dr) => {
          const active = filters.dateRange === dr.key;
          return (
            <button
              key={dr.key}
              onClick={() => onChange({ ...filters, dateRange: dr.key })}
              className={cn(
                'font-display px-3 py-1.5 text-[11px] uppercase tracking-[0.06em] font-semibold rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0',
                active
                  ? 'bg-[#1E1B18] text-[#FFFDF9]'
                  : 'text-[#544D4A] hover:text-[#1E1B18]'
              )}
            >
              {dr.label}
            </button>
          );
        })}
      </div>

      {/* Dimension Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <SelectInput
          ariaLabel="Filter by Symbol"
          value={filters.symbol}
          onChange={(symbol) => onChange({ ...filters, symbol })}
          options={[
            { value: 'ALL', label: 'All Symbols' },
            ...symbols.map((s) => ({ value: s, label: s })),
          ]}
        />

        <SelectInput
          ariaLabel="Filter by Setup Tag"
          value={filters.setupTag}
          onChange={(setupTag) => onChange({ ...filters, setupTag })}
          options={[
            { value: 'ALL', label: 'All Setups' },
            ...setupTags.map((t) => ({ value: t, label: t })),
          ]}
        />

        <div className="flex items-center gap-1 bg-[#FBEBF0] border border-[#1E1B18]/15 rounded-xl p-1">
          {SIDES.map((s) => {
            const active = filters.side === s.key;
            return (
              <button
                key={s.key}
                onClick={() => onChange({ ...filters, side: s.key })}
                className={cn(
                  'font-display px-2.5 py-1 text-[11px] uppercase tracking-[0.06em] font-semibold rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0',
                  active
                    ? 'bg-[#FFFDF9] text-[#1E1B18] border border-[#1E1B18]/25'
                    : 'text-[#544D4A] hover:text-[#1E1B18] border border-transparent'
                )}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        {isFiltered && (
          <button
            onClick={() =>
              onChange({
                dateRange: 'ALL',
                symbol: 'ALL',
                setupTag: 'ALL',
                side: 'ALL',
              })
            }
            className="font-display inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] uppercase tracking-[0.06em] font-semibold text-[#544D4A] hover:text-[#1E1B18] rounded-xl hover:bg-[#F5E9EC] transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>
    </div>
  );
}
