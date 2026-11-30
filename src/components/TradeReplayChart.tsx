import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import {
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { generateSyntheticCandles } from '../lib/candles';
import { cn, formatPrice } from '../lib/utils';
import type { Trade } from '../types/trading';

interface TradeReplayChartProps {
  trade: Trade;
}

export function TradeReplayChart({ trade }: TradeReplayChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const markersApiRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);

  const { candles, barSeconds } = useMemo(() => generateSyntheticCandles(trade), [trade]);

  // Default to full chart visible; Replay starts from pre-entry when Play is clicked or user steps
  const [visibleCount, setVisibleCount] = useState<number>(candles.length);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 5>(1);

  // Reset visible count whenever trade changes
  useEffect(() => {
    setVisibleCount(candles.length);
    setIsPlaying(false);
  }, [trade.id, candles.length]);

  // Pre-compute execution markers aligned to candle timestamps
  const isMultiLeg = trade.executions.length > 4;
  const allMarkers = useMemo(() => {
    let inCounter = 0;
    let outCounter = 0;
    const markers: SeriesMarker<Time>[] = trade.executions.map((ex) => {
      const aligned =
        Math.floor(new Date(ex.executedAt).getTime() / 1000 / barSeconds) * barSeconds;
      const isBuy = ex.side === 'BUY';
      const isEntry =
        ex.direction === 'IN' ||
        (!ex.direction &&
          ((trade.side === 'LONG' && isBuy) || (trade.side === 'SHORT' && !isBuy)));
      if (isEntry) inCounter += 1;
      else outCounter += 1;

      const label = isMultiLeg
        ? isEntry
          ? `#${inCounter} (${ex.quantity})`
          : `OUT${outCounter > 1 ? `#${outCounter}` : ''} (${ex.quantity})`
        : `${ex.side} ${ex.quantity} @ ${formatPrice(ex.price, trade.assetClass, trade.symbol)}`;

      return {
        time: aligned as Time,
        position: isBuy ? 'belowBar' : 'aboveBar',
        color: isBuy ? '#1D6B4B' : '#A93B4E',
        shape: isBuy ? 'arrowUp' : 'arrowDown',
        text: label,
      };
    });
    return markers.sort((a, b) => Number(a.time) - Number(b.time));
  }, [trade, barSeconds, isMultiLeg]);

  // Initialize TradingView Lightweight Chart
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#FCF9FD' },
        textColor: '#564E63',
        fontFamily: "'PT Sans', sans-serif",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#EEE7F2' },
        horzLines: { color: '#EEE7F2' },
      },
      crosshair: {
        vertLine: { color: '#241E2B', width: 1, labelBackgroundColor: '#241E2B' },
        horzLine: { color: '#241E2B', width: 1, labelBackgroundColor: '#241E2B' },
      },
      rightPriceScale: {
        borderColor: '#D6CEDD',
      },
      timeScale: {
        borderColor: '#D6CEDD',
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height: 400,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#76B59C',
      downColor: '#D98290',
      borderVisible: false,
      wickUpColor: '#488E71',
      wickDownColor: '#A93B4E',
      priceFormat: {
        type: 'price',
        precision: trade.assetClass === 'FOREX' ? 4 : 2,
        minMove: trade.assetClass === 'FOREX' ? 0.0001 : 0.01,
      },
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    // Entry & Exit horizontal price reference lines
    const entryLegsCount = trade.executions.filter(
      (ex) =>
        ex.direction === 'IN' ||
        (!ex.direction &&
          ((trade.side === 'LONG' && ex.side === 'BUY') ||
            (trade.side === 'SHORT' && ex.side === 'SELL')))
    ).length;

    candleSeries.createPriceLine({
      price: trade.entryPrice,
      color: '#7E74AA',
      lineWidth: 1,
      lineStyle: 2,
      axisLabelVisible: true,
      title: entryLegsCount > 1 ? 'Avg Entry (BE)' : 'Entry',
    });

    candleSeries.createPriceLine({
      price: trade.exitPrice,
      color: trade.netPnl >= 0 ? '#488E71' : '#A93B4E',
      lineWidth: 1,
      lineStyle: 2,
      axisLabelVisible: true,
      title: 'Exit',
    });

    const markersApi = createSeriesMarkers(candleSeries, []);

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    markersApiRef.current = markersApi;

    const ro = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      markersApiRef.current = null;
    };
  }, [trade.id, trade.assetClass, trade.entryPrice, trade.exitPrice, trade.netPnl]);

  // Update visible candles & markers as replay advances
  useEffect(() => {
    const cSeries = candleSeriesRef.current;
    const vSeries = volumeSeriesRef.current;
    const mApi = markersApiRef.current;
    if (!cSeries || !vSeries || !mApi) return;

    const slice = candles.slice(0, visibleCount);
    const lastTime = slice[slice.length - 1]?.time ?? 0;

    cSeries.setData(
      slice.map((c) => ({
        time: c.time as Time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    vSeries.setData(
      slice.map((c) => ({
        time: c.time as Time,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(118, 181, 156, 0.42)' : 'rgba(217, 130, 144, 0.42)',
      }))
    );

    mApi.setMarkers(allMarkers.filter((m) => Number(m.time) <= lastTime));

    if (visibleCount === candles.length) {
      chartRef.current?.timeScale().fitContent();
    }
  }, [candles, visibleCount, allMarkers]);

  // Playback timer
  useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = speed === 5 ? 140 : speed === 2 ? 320 : 650;
    const timer = window.setInterval(() => {
      setVisibleCount((prev) => {
        if (prev >= candles.length) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, speed, candles.length]);

  const handleTogglePlay = () => {
    if (visibleCount >= candles.length) {
      // Restart replay from pre-entry context (~15 bars)
      setVisibleCount(Math.min(18, candles.length));
      setIsPlaying(true);
    } else {
      setIsPlaying((p) => !p);
    }
  };

  const currentCandle = candles[Math.max(0, visibleCount - 1)];
  const tfLabel =
    barSeconds >= 3600
      ? '1h'
      : barSeconds >= 1800
        ? '30m'
        : barSeconds >= 900
          ? '15m'
          : barSeconds >= 300
            ? '5m'
            : barSeconds >= 120
              ? '2m'
              : '1m';

  return (
    <div className="bg-[#FCF9FD] border border-[#241E2B]/14 rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(36,30,43,0.04)]">
      {/* Chart Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#241E2B]/12">
        <div className="flex items-center gap-3">
          <span className="font-display text-sm font-semibold uppercase tracking-[0.06em] text-[#241E2B]">
            {trade.symbol} · {tfLabel} Intraday Replay
          </span>
          {currentCandle && (
            <div className="hidden sm:flex items-center gap-3 text-xs font-mono text-[#564E63] tabular-nums">
              <span>O {formatPrice(currentCandle.open, trade.assetClass, trade.symbol)}</span>
              <span>H {formatPrice(currentCandle.high, trade.assetClass, trade.symbol)}</span>
              <span>L {formatPrice(currentCandle.low, trade.assetClass, trade.symbol)}</span>
              <span className="text-[#241E2B] font-semibold">
                C {formatPrice(currentCandle.close, trade.assetClass, trade.symbol)}
              </span>
            </div>
          )}
        </div>

        {/* Replay Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-[#F1E9F6] border border-[#241E2B]/15 rounded-xl p-1">
            <button
              onClick={() => {
                setIsPlaying(false);
                setVisibleCount((v) => Math.max(5, v - 1));
              }}
              aria-label="Step backward"
              title="Step Backward"
              className="p-1.5 rounded-lg text-[#564E63] hover:text-[#241E2B] hover:bg-[#FCF9FD] cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pause replay' : 'Play replay'}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#FAF0D5] hover:bg-[#F3E3B6] border border-[#241E2B] text-[#241E2B] font-display text-xs font-semibold uppercase tracking-[0.04em] cursor-pointer"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>{visibleCount >= candles.length ? 'Replay' : 'Play'}</span>
                </>
              )}
            </button>

            <button
              onClick={() => {
                setIsPlaying(false);
                setVisibleCount((v) => Math.min(candles.length, v + 1));
              }}
              aria-label="Step forward"
              title="Step Forward"
              className="p-1.5 rounded-lg text-[#564E63] hover:text-[#241E2B] hover:bg-[#FCF9FD] cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Speed Multiplier */}
          <div className="flex items-center gap-1 bg-[#F1E9F6] border border-[#241E2B]/15 rounded-xl p-1">
            {([1, 2, 5] as const).map((mult) => (
              <button
                key={mult}
                onClick={() => setSpeed(mult)}
                className={cn(
                  'px-2 py-1 text-xs font-mono font-medium rounded-lg cursor-pointer transition-colors',
                  speed === mult
                    ? 'bg-[#FCF9FD] text-[#241E2B] border border-[#241E2B]/25 shadow-xs'
                    : 'text-[#564E63] hover:text-[#241E2B] border border-transparent'
                )}
              >
                {mult}x
              </button>
            ))}
          </div>

          <button
            onClick={() => {
              setIsPlaying(false);
              setVisibleCount(candles.length);
            }}
            title="Show full trade"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-display text-xs font-semibold uppercase tracking-[0.04em] text-[#564E63] hover:text-[#241E2B] bg-[#F1E9F6] border border-[#241E2B]/15 rounded-xl cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Full</span>
          </button>
        </div>
      </div>

      {/* Candlestick Canvas */}
      <div ref={containerRef} className="w-full h-[290px] sm:h-[400px]" />

      {/* Scrub Timeline */}
      <div className="px-5 py-2.5 border-t border-[#241E2B]/12 bg-[#F6E7EC] flex items-center gap-4">
        <span className="text-[11px] font-mono text-[#564E63] tabular-nums whitespace-nowrap">
          Bar {visibleCount} / {candles.length}
        </span>
        <input
          type="range"
          min={5}
          max={candles.length}
          value={visibleCount}
          onChange={(e) => {
            setIsPlaying(false);
            setVisibleCount(Number(e.target.value));
          }}
          aria-label="Replay bar scrubber"
          className="flex-1 accent-[#241E2B] cursor-pointer"
        />
        <div className="hidden sm:flex items-center gap-3 text-[11px] font-medium">
          <span className="text-[#1D6B4B]">▲ Buy Fill</span>
          <span className="text-[#A93B4E]">▼ Sell Fill</span>
        </div>
      </div>
    </div>
  );
}
