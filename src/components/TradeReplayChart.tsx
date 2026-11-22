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
        color: isBuy ? '#1D6B4B' : '#B9443A',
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
        background: { type: ColorType.Solid, color: '#FFFDF9' },
        textColor: '#544D4A',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#F2E5E9' },
        horzLines: { color: '#F2E5E9' },
      },
      crosshair: {
        vertLine: { color: '#1E1B18', width: 1, labelBackgroundColor: '#1E1B18' },
        horzLine: { color: '#1E1B18', width: 1, labelBackgroundColor: '#1E1B18' },
      },
      rightPriceScale: {
        borderColor: '#E5D8DC',
      },
      timeScale: {
        borderColor: '#E5D8DC',
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height: 400,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#74B49B',
      downColor: '#E88B7D',
      borderVisible: false,
      wickUpColor: '#488E71',
      wickDownColor: '#C2564A',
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
      color: '#6E80B8',
      lineWidth: 1,
      lineStyle: 2,
      axisLabelVisible: true,
      title: entryLegsCount > 1 ? 'Avg Entry (BE)' : 'Entry',
    });

    candleSeries.createPriceLine({
      price: trade.exitPrice,
      color: trade.netPnl >= 0 ? '#488E71' : '#C2564A',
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
        color: c.close >= c.open ? 'rgba(116, 180, 155, 0.4)' : 'rgba(232, 139, 125, 0.4)',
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
    <div className="bg-[#FFFDF9] border border-[#1E1B18]/15 rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(30,27,24,0.04)]">
      {/* Chart Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#1E1B18]/12">
        <div className="flex items-center gap-3">
          <span className="font-display text-sm font-semibold uppercase tracking-[0.06em] text-[#1E1B18]">
            {trade.symbol} · {tfLabel} Intraday Replay
          </span>
          {currentCandle && (
            <div className="hidden sm:flex items-center gap-3 text-xs font-mono text-[#544D4A] tabular-nums">
              <span>O {formatPrice(currentCandle.open, trade.assetClass, trade.symbol)}</span>
              <span>H {formatPrice(currentCandle.high, trade.assetClass, trade.symbol)}</span>
              <span>L {formatPrice(currentCandle.low, trade.assetClass, trade.symbol)}</span>
              <span className="text-[#1E1B18] font-semibold">
                C {formatPrice(currentCandle.close, trade.assetClass, trade.symbol)}
              </span>
            </div>
          )}
        </div>

        {/* Replay Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-[#FBEBF0] border border-[#1E1B18]/15 rounded-xl p-1">
            <button
              onClick={() => {
                setIsPlaying(false);
                setVisibleCount((v) => Math.max(5, v - 1));
              }}
              aria-label="Step backward"
              title="Step Backward"
              className="p-1.5 rounded-lg text-[#544D4A] hover:text-[#1E1B18] hover:bg-[#FFFDF9] cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pause replay' : 'Play replay'}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#EAE090] hover:bg-[#E1D476] border border-[#1E1B18] text-[#1E1B18] font-display text-xs font-semibold uppercase tracking-[0.04em] cursor-pointer"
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
              className="p-1.5 rounded-lg text-[#544D4A] hover:text-[#1E1B18] hover:bg-[#FFFDF9] cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Speed Multiplier */}
          <div className="flex items-center gap-1 bg-[#FBEBF0] border border-[#1E1B18]/15 rounded-xl p-1">
            {([1, 2, 5] as const).map((mult) => (
              <button
                key={mult}
                onClick={() => setSpeed(mult)}
                className={cn(
                  'px-2 py-1 text-xs font-mono font-medium rounded-lg cursor-pointer transition-colors',
                  speed === mult
                    ? 'bg-[#FFFDF9] text-[#1E1B18] border border-[#1E1B18]/25 shadow-xs'
                    : 'text-[#544D4A] hover:text-[#1E1B18] border border-transparent'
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
            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-display text-xs font-semibold uppercase tracking-[0.04em] text-[#544D4A] hover:text-[#1E1B18] bg-[#FBEBF0] border border-[#1E1B18]/15 rounded-xl cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Full</span>
          </button>
        </div>
      </div>

      {/* Candlestick Canvas */}
      <div ref={containerRef} className="w-full h-[290px] sm:h-[400px]" />

      {/* Scrub Timeline */}
      <div className="px-5 py-2.5 border-t border-[#1E1B18]/12 bg-[#FAF4EE] flex items-center gap-4">
        <span className="text-[11px] font-mono text-[#544D4A] tabular-nums whitespace-nowrap">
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
          className="flex-1 accent-[#1E1B18] cursor-pointer"
        />
        <div className="hidden sm:flex items-center gap-3 text-[11px] font-medium">
          <span className="text-[#1D6B4B]">▲ Buy Fill</span>
          <span className="text-[#B9443A]">▼ Sell Fill</span>
        </div>
      </div>
    </div>
  );
}
