import type { Trade } from '../types/trading';

export interface CandlePoint {
  time: number; // Unix seconds for Lightweight Charts
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: number) {
  let state = seed || 1337;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates deterministic intraday OHLCV candles that pass cleanly through
 * the trade's exact entry, intermediate execution, and exit prices.
 */
export function generateSyntheticCandles(trade: Trade): {
  candles: CandlePoint[];
  barSeconds: number;
} {
  const openMs = new Date(trade.openTime).getTime();
  const closeMs = new Date(trade.closeTime).getTime();
  const durationSec = Math.max(120, Math.round((closeMs - openMs) / 1000));

  // Choose bar resolution so trade spans ~14-35 candles cleanly
  let barSeconds = 60;
  if (durationSec > 7200) barSeconds = 900; // 15m
  else if (durationSec > 2400) barSeconds = 300; // 5m
  else if (durationSec > 900) barSeconds = 120; // 2m

  const alignTime = (ms: number) => Math.floor(ms / 1000 / barSeconds) * barSeconds;
  const entryBar = alignTime(openMs);
  const exitBar = Math.max(entryBar + barSeconds * 2, alignTime(closeMs));

  const preBars = 28;
  const postBars = 16;
  const startBar = entryBar - preBars * barSeconds;
  const endBar = exitBar + postBars * barSeconds;

  const totalBars = Math.floor((endBar - startBar) / barSeconds) + 1;
  const rng = createRng(hashSeed(trade.id));

  const isForex = trade.assetClass === 'FOREX';
  const decimals = isForex ? 4 : 2;
  const roundP = (v: number) => Number(v.toFixed(decimals));

  const priceSpan = Math.max(
    Math.abs(trade.exitPrice - trade.entryPrice),
    trade.entryPrice * (isForex ? 0.0012 : 0.004)
  );
  const stepVol = priceSpan * 0.14;

  // Build key anchor points from executions or entry/exit
  const anchors = new Map<number, number>();
  anchors.set(entryBar, trade.entryPrice);
  for (const ex of trade.executions) {
    anchors.set(alignTime(new Date(ex.executedAt).getTime()), ex.price);
  }
  anchors.set(exitBar, trade.exitPrice);

  const sortedAnchorTimes = Array.from(anchors.keys()).sort((a, b) => a - b);

  // Pre-compute target closes across every bar
  const closes: number[] = new Array(totalBars);
  const entryIdx = Math.round((entryBar - startBar) / barSeconds);
  const exitIdx = Math.round((exitBar - startBar) / barSeconds);

  // Pre-entry walk leading smoothly into entryPrice
  closes[entryIdx] = trade.entryPrice;
  const preTrendSign = trade.side === 'LONG' ? 1 : -1;
  for (let i = entryIdx - 1; i >= 0; i--) {
    const drift = -preTrendSign * stepVol * 0.18;
    const noise = (rng() - 0.5) * stepVol * 1.1;
    closes[i] = Math.max(0.0001, closes[i + 1] - drift + noise);
  }

  // Interpolate between anchors inside the trade with realistic noise
  for (let a = 0; a < sortedAnchorTimes.length - 1; a++) {
    const tA = sortedAnchorTimes[a];
    const tB = sortedAnchorTimes[a + 1];
    const idxA = Math.round((tA - startBar) / barSeconds);
    const idxB = Math.round((tB - startBar) / barSeconds);
    const pA = anchors.get(tA)!;
    const pB = anchors.get(tB)!;

    closes[idxA] = pA;
    closes[idxB] = pB;

    const span = Math.max(1, idxB - idxA);
    for (let k = 1; k < span; k++) {
      const progress = k / span;
      const base = pA + (pB - pA) * progress;
      const archNoise = Math.sin(progress * Math.PI) * (rng() - 0.48) * stepVol * 1.6;
      closes[idxA + k] = Math.max(0.0001, base + archNoise);
    }
  }

  // Post-exit continuation/consolidation
  for (let i = exitIdx + 1; i < totalBars; i++) {
    const noise = (rng() - 0.5) * stepVol * 1.15;
    closes[i] = Math.max(0.0001, closes[i - 1] + noise);
  }

  const candles: CandlePoint[] = [];
  for (let i = 0; i < totalBars; i++) {
    const time = startBar + i * barSeconds;
    const close = roundP(closes[i]);
    const prevClose = i === 0 ? roundP(close + (rng() - 0.5) * stepVol) : closes[i - 1];
    const open = roundP(prevClose);
    const bodyMax = Math.max(open, close);
    const bodyMin = Math.min(open, close);
    const wickUp = rng() * stepVol * 0.9;
    const wickDown = rng() * stepVol * 0.9;
    const high = roundP(bodyMax + wickUp);
    const low = roundP(Math.max(0.0001, bodyMin - wickDown));

    // Higher volume near entry/exit bars
    const distFromEntry = Math.abs(i - entryIdx);
    const distFromExit = Math.abs(i - exitIdx);
    const activityBoost = distFromEntry <= 2 || distFromExit <= 2 ? 2.1 : 1.0;
    const baseVol = trade.assetClass === 'FOREX' ? 140 : trade.assetClass === 'FUTURES' ? 850 : 14500;
    const volume = Math.round(baseVol * activityBoost * (0.45 + rng() * 1.35));

    candles.push({ time, open, high, low, close, volume });
  }

  return { candles, barSeconds };
}
