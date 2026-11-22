import type {
  AssetClass,
  Execution,
  JournalEntry,
  JournalMood,
  Playbook,
  Tag,
  Trade,
  TradeSide,
  TradeStatus,
} from '../types/trading';
import { getContractMultiplier } from './utils';

export const SEED_PLAYBOOKS: Playbook[] = [
  {
    id: 'pb_orb',
    name: 'Opening Range Breakout',
    description: 'High-momentum breakout above or below the first 5-minute opening range with relative volume > 1.8x.',
    marketType: 'Stocks & ETFs',
    timeframe: '1m / 5m',
    createdAt: '2026-09-01T08:00:00Z',
    rules: [
      { id: 'r_orb_1', text: 'Wait for full 5-minute opening candle close before entry', category: 'ENTRY' },
      { id: 'r_orb_2', text: 'Confirm RVOL > 1.8x and clean break above/below pre-market level', category: 'ENTRY' },
      { id: 'r_orb_3', text: 'Place stop loss below the opposite side or mid-range of 5m ORB', category: 'RISK' },
      { id: 'r_orb_4', text: 'Scale 50% at +1.5R and trail runner via 9 EMA on 1m chart', category: 'EXIT' },
    ],
  },
  {
    id: 'pb_vwap',
    name: 'VWAP Reclaim',
    description: 'Institutional mean-reversion continuation after price flushes below VWAP and reclaims with absorption volume.',
    marketType: 'All Markets',
    timeframe: '5m / 15m',
    createdAt: '2026-09-02T08:00:00Z',
    rules: [
      { id: 'r_vwap_1', text: 'Trend alignment on 15m timeframe prior to VWAP deviation', category: 'ENTRY' },
      { id: 'r_vwap_2', text: 'Bullish engulfing or higher-low reclaim candle closing above VWAP', category: 'ENTRY' },
      { id: 'r_vwap_3', text: 'Hard stop 1 tick below reclaim swing low', category: 'RISK' },
      { id: 'r_vwap_4', text: 'Target prior session high or +2.0R key liquidity level', category: 'EXIT' },
    ],
  },
  {
    id: 'pb_sweep',
    name: 'Liquidity Sweep',
    description: 'Stop-hunt reversal at prior day high/low or London session swing extremes with immediate displacement.',
    marketType: 'Index Futures & FX',
    timeframe: '1m / 5m',
    createdAt: '2026-09-03T08:00:00Z',
    rules: [
      { id: 'r_swp_1', text: 'Identify clear equal highs/lows or PDH/PDL liquidity pool', category: 'ENTRY' },
      { id: 'r_swp_2', text: 'Require fast rejection wick + market structure shift on 1m', category: 'ENTRY' },
      { id: 'r_swp_3', text: 'Risk capped at 0.5% account equity beyond sweep wick', category: 'RISK' },
      { id: 'r_swp_4', text: 'Exit into opposing internal liquidity or 2.5R target', category: 'EXIT' },
    ],
  },
  {
    id: 'pb_pullback',
    name: 'Momentum Pullback',
    description: 'Flag consolidation pullback to rising 9/20 EMA during strong midday or morning directional trend.',
    marketType: 'Stocks & Futures',
    timeframe: '5m / 15m',
    createdAt: '2026-09-04T08:00:00Z',
    rules: [
      { id: 'r_pb_1', text: 'Strong impulse leg with clean volume expansion', category: 'ENTRY' },
      { id: 'r_pb_2', text: 'Orderly 3-5 bar pullback on declining volume into 9/20 EMA', category: 'ENTRY' },
      { id: 'r_pb_3', text: 'Stop below pullback pivot low; never widen stop', category: 'RISK' },
      { id: 'r_pb_4', text: 'Take profit at measured move / +2.0R extension', category: 'EXIT' },
    ],
  },
  {
    id: 'pb_fade',
    name: 'Gap Exhaustion Fade',
    description: 'Counter-trend short into overextended morning gap up at multi-day daily resistance.',
    marketType: 'Large-Cap Stocks',
    timeframe: '5m / 1H',
    createdAt: '2026-09-05T08:00:00Z',
    rules: [
      { id: 'r_fd_1', text: 'Stock gapped > 3.5% directly into major daily supply zone', category: 'ENTRY' },
      { id: 'r_fd_2', text: 'Exhaustion top wick + lower high failure below opening print', category: 'ENTRY' },
      { id: 'r_fd_3', text: 'Hard stop above intraday high of day', category: 'RISK' },
      { id: 'r_fd_4', text: 'Cover into VWAP or prior day close gap fill', category: 'EXIT' },
    ],
  },
];

export const SEED_TAGS: Tag[] = [
  { id: 'tag_s_1', name: 'Opening Range Breakout', type: 'SETUP', color: '#6366F1' },
  { id: 'tag_s_2', name: 'VWAP Reclaim', type: 'SETUP', color: '#10B981' },
  { id: 'tag_s_3', name: 'Liquidity Sweep', type: 'SETUP', color: '#38BDF8' },
  { id: 'tag_s_4', name: 'Momentum Pullback', type: 'SETUP', color: '#818CF8' },
  { id: 'tag_s_5', name: 'Gap Exhaustion Fade', type: 'SETUP', color: '#A78BFA' },
  { id: 'tag_m_1', name: 'FOMO', type: 'MISTAKE', color: '#EF4444' },
  { id: 'tag_m_2', name: 'Moved Stop Loss', type: 'MISTAKE', color: '#F97316' },
  { id: 'tag_m_3', name: 'Over-leveraged', type: 'MISTAKE', color: '#EF4444' },
  { id: 'tag_m_4', name: 'Early Exit', type: 'MISTAKE', color: '#F59E0B' },
  { id: 'tag_m_5', name: 'Chased Entry', type: 'MISTAKE', color: '#EC4899' },
];

interface SeedSpec {
  symbol: string;
  assetClass: AssetClass;
  basePrice: number;
  tickScale: number;
  defaultQty: number;
  broker: string;
}

const INSTRUMENTS: SeedSpec[] = [
  { symbol: 'NVDA', assetClass: 'STOCK', basePrice: 141.5, tickScale: 1.8, defaultQty: 120, broker: 'Interactive Brokers' },
  { symbol: 'TSLA', assetClass: 'STOCK', basePrice: 332.0, tickScale: 4.5, defaultQty: 60, broker: 'Thinkorswim' },
  { symbol: 'AAPL', assetClass: 'STOCK', basePrice: 227.4, tickScale: 1.4, defaultQty: 150, broker: 'Interactive Brokers' },
  { symbol: 'AMD', assetClass: 'STOCK', basePrice: 148.2, tickScale: 1.9, defaultQty: 140, broker: 'Thinkorswim' },
  { symbol: 'META', assetClass: 'STOCK', basePrice: 586.0, tickScale: 5.2, defaultQty: 35, broker: 'Interactive Brokers' },
  { symbol: 'SPY', assetClass: 'OPTIONS', basePrice: 4.25, tickScale: 0.75, defaultQty: 6, broker: 'Thinkorswim' },
  { symbol: 'ES', assetClass: 'FUTURES', basePrice: 5945.0, tickScale: 7.5, defaultQty: 2, broker: 'NinjaTrader' },
  { symbol: 'NQ', assetClass: 'FUTURES', basePrice: 20840.0, tickScale: 24.0, defaultQty: 1, broker: 'NinjaTrader' },
  { symbol: 'EUR/USD', assetClass: 'FOREX', basePrice: 1.0745, tickScale: 0.0028, defaultQty: 1.5, broker: 'MetaTrader 5' },
  { symbol: 'GBP/USD', assetClass: 'FOREX', basePrice: 1.281, tickScale: 0.0032, defaultQty: 1.2, broker: 'MetaTrader 5' },
];

function deterministicRand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Generate 64 realistic weekday trades ending on 2026-11-19
export function buildSeedData(): {
  trades: Trade[];
  dailyJournals: JournalEntry[];
} {
  const rng = deterministicRand(20261119);
  const anchorEnd = new Date('2026-11-19T16:00:00-05:00');

  // Collect last 44 weekdays ending 2026-11-19
  const tradingDays: string[] = [];
  for (let offset = 62; offset >= 0; offset--) {
    const d = new Date(anchorEnd.getTime() - offset * 86400000);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) {
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      tradingDays.push(`${yyyy}-${mm}-${dd}`);
    }
  }

  const trades: Trade[] = [];
  const dailyJournals: JournalEntry[] = [];

  const reviewSnippetsWin = [
    'Clean A+ execution right off the pre-market level. Scaled half into the first expansion push and trailed the runner cleanly.',
    'Patiently waited for candle close confirmation instead of anticipating. Respecting the 5m structure paid off.',
    'Strong institutional tape speed at the reclaim level. Stuck to position sizing rules with zero hesitation on exit.',
    'Captured the core move cleanly without giving back open profit during the mid-morning pullback.',
  ];
  const reviewSnippetsLoss = [
    'Entered slightly ahead of confirmation while volume was still thin. Stopped out cleanly at planned invalidation.',
    'Chased the second leg after missing the primary trigger. Need to accept missed fills and wait for the next setup.',
    'Failed breakout due to broader index resistance overhead. Good discipline taking the -1R stop immediately.',
  ];
  const psychNotes = [
    'Calm and detached; followed checklist strictly before clicking buy.',
    'Felt mild urgency after missing the open, took a deep breath and waited for VWAP.',
    'High focus during morning session; stepped away from desk after hitting daily target.',
    'Noticeable FOMO creeping in on the second trade; reduced size by 50% to protect mental capital.',
  ];
  const moods: JournalMood[] = ['DISCIPLINED', 'FOCUSED', 'CONFIDENT', 'DISCIPLINED', 'ANXIOUS'];

  let tradeCounter = 1;

  // Assign 1 to 3 trades across selected trading days so we get ~64 trades including 2 on 2026-11-19
  for (let dayIdx = 0; dayIdx < tradingDays.length; dayIdx++) {
    const dateKey = tradingDays[dayIdx];
    const isToday = dateKey === '2026-11-19';
    const isRecent = dayIdx >= tradingDays.length - 10;

    let countForDay = 1;
    const roll = rng();
    if (isToday) countForDay = 2;
    else if (roll > 0.72) countForDay = 3;
    else if (roll > 0.34) countForDay = 2;
    else if (roll < 0.14 && !isRecent) countForDay = 0; // occasional flat/no-trade day

    // Ensure total around ~62-66
    if (trades.length >= 64 && !isToday) continue;

    for (let k = 0; k < countForDay; k++) {
      const spec = INSTRUMENTS[(tradeCounter + Math.floor(rng() * INSTRUMENTS.length)) % INSTRUMENTS.length];
      const pb = SEED_PLAYBOOKS[(tradeCounter + k) % SEED_PLAYBOOKS.length];
      const side: TradeSide = pb.id === 'pb_fade' ? 'SHORT' : rng() > 0.36 ? 'LONG' : 'SHORT';

      // Win rate ~62.5% so curve has realistic drawdowns and strong net growth
      const isWin = isToday ? true : rng() < 0.625;
      const isBreakeven = !isWin && rng() < 0.08;

      const decimals = spec.assetClass === 'FOREX' ? 4 : 2;
      const roundP = (v: number) => Number(v.toFixed(decimals));

      const entryJitter = (rng() - 0.5) * spec.tickScale * 1.5;
      const entryPrice = roundP(spec.basePrice + entryJitter);

      // Realistic move magnitude
      const rMag = isBreakeven
        ? 0.04
        : isWin
          ? 0.9 + rng() * 2.15
          : -(0.55 + rng() * 0.72);

      const movePerUnit = spec.tickScale * (0.45 + rng() * 0.55) * Math.abs(rMag);
      const signedMove =
        (side === 'LONG' ? 1 : -1) * (rMag >= 0 ? 1 : -1) * movePerUnit;
      const exitPrice = roundP(Math.max(0.05, entryPrice + signedMove));

      // Schedule during market hours (09:32 - 15:35)
      const baseHour = k === 0 ? 9 + Math.floor(rng() * 2) : 11 + Math.floor(rng() * 4);
      const baseMin = baseHour === 9 ? 33 + Math.floor(rng() * 25) : Math.floor(rng() * 55);
      const durationMin = Math.round(
        pb.id === 'pb_orb' ? 4 + rng() * 28 : 8 + rng() * 75
      );
      const openDate = new Date(`${dateKey}T${String(baseHour).padStart(2, '0')}:${String(baseMin).padStart(2, '0')}:00-05:00`);
      const closeDate = new Date(openDate.getTime() + durationMin * 60000);

      const qty = spec.defaultQty;
      const multiplier = getContractMultiplier(spec.symbol, spec.assetClass);
      const priceDiff = side === 'LONG' ? exitPrice - entryPrice : entryPrice - exitPrice;
      const grossPnl = Number((priceDiff * qty * multiplier).toFixed(2));
      const commission = Number(
        (spec.assetClass === 'FUTURES' ? qty * 4.2 : spec.assetClass === 'OPTIONS' ? qty * 1.3 : Math.max(1.5, qty * 0.015)).toFixed(2)
      );
      const netPnl = Number((grossPnl - commission).toFixed(2));

      const status: TradeStatus =
        Math.abs(netPnl) < 12 ? 'BREAKEVEN' : netPnl > 0 ? 'WIN' : 'LOSS';

      const capitalBasis =
        spec.assetClass === 'FUTURES'
          ? qty * 2500
          : spec.assetClass === 'FOREX'
            ? qty * 2000
            : entryPrice * qty * multiplier;
      const netRoi = Number(((netPnl / capitalBasis) * 100).toFixed(2));

      const initialRisk = Math.max(
        180,
        Number(
          (
            Math.abs(netPnl) / Math.max(0.4, Math.abs(rMag))
          ).toFixed(2)
        )
      );
      const rMultiple = Number((netPnl / initialRisk).toFixed(2));

      const mistakeTags: string[] = [];
      if (status === 'LOSS' && rng() < 0.65) {
        const mistakes = ['FOMO', 'Moved Stop Loss', 'Chased Entry', 'Over-leveraged'];
        mistakeTags.push(mistakes[Math.floor(rng() * mistakes.length)]);
      } else if (status === 'WIN' && rng() < 0.14) {
        mistakeTags.push('Early Exit');
      }

      const tradeId = `trd_${String(tradeCounter).padStart(3, '0')}`;
      const hasScaleOut = rng() > 0.45 && qty >= 2;
      const executions: Execution[] = [];

      if (hasScaleOut) {
        const q1 = Number((qty * 0.5).toFixed(2));
        const q2 = Number((qty - q1).toFixed(2));
        const midTime = new Date(openDate.getTime() + Math.round(durationMin * 0.55) * 60000);
        const midPrice = roundP(entryPrice + (exitPrice - entryPrice) * 0.65);

        executions.push(
          {
            id: `${tradeId}_ex_1`,
            tradeId,
            symbol: spec.symbol,
            side: side === 'LONG' ? 'BUY' : 'SELL',
            quantity: qty,
            price: entryPrice,
            commission: Number((commission * 0.5).toFixed(2)),
            executedAt: openDate.toISOString(),
          },
          {
            id: `${tradeId}_ex_2`,
            tradeId,
            symbol: spec.symbol,
            side: side === 'LONG' ? 'SELL' : 'BUY',
            quantity: q1,
            price: midPrice,
            commission: Number((commission * 0.25).toFixed(2)),
            executedAt: midTime.toISOString(),
          },
          {
            id: `${tradeId}_ex_3`,
            tradeId,
            symbol: spec.symbol,
            side: side === 'LONG' ? 'SELL' : 'BUY',
            quantity: q2,
            price: exitPrice,
            commission: Number((commission * 0.25).toFixed(2)),
            executedAt: closeDate.toISOString(),
          }
        );
      } else {
        executions.push(
          {
            id: `${tradeId}_ex_1`,
            tradeId,
            symbol: spec.symbol,
            side: side === 'LONG' ? 'BUY' : 'SELL',
            quantity: qty,
            price: entryPrice,
            commission: Number((commission * 0.5).toFixed(2)),
            executedAt: openDate.toISOString(),
          },
          {
            id: `${tradeId}_ex_2`,
            tradeId,
            symbol: spec.symbol,
            side: side === 'LONG' ? 'SELL' : 'BUY',
            quantity: qty,
            price: exitPrice,
            commission: Number((commission * 0.5).toFixed(2)),
            executedAt: closeDate.toISOString(),
          }
        );
      }

      const journal: JournalEntry = {
        id: `jrn_${tradeId}`,
        tradeId,
        date: dateKey,
        preMarketPlan: `Watch ${spec.symbol} around key pre-market levels for ${pb.name} confirmation on ${pb.timeframe}.`,
        executionReview:
          status === 'WIN'
            ? reviewSnippetsWin[tradeCounter % reviewSnippetsWin.length]
            : reviewSnippetsLoss[tradeCounter % reviewSnippetsLoss.length],
        psychologicalState: psychNotes[tradeCounter % psychNotes.length],
        mood: moods[tradeCounter % moods.length],
        screenshots: [],
        checklistCompleted: pb.rules.slice(0, status === 'WIN' ? 4 : 2).map((r) => r.id),
        updatedAt: closeDate.toISOString(),
      };

      trades.push({
        id: tradeId,
        symbol: spec.symbol,
        assetClass: spec.assetClass,
        side,
        status,
        openTime: openDate.toISOString(),
        closeTime: closeDate.toISOString(),
        entryPrice,
        exitPrice,
        quantity: qty,
        commission,
        grossPnl,
        netPnl,
        netRoi,
        initialRisk,
        rMultiple,
        holdDurationSec: durationMin * 60,
        playbookId: pb.id,
        setupTags: [pb.name],
        mistakeTags,
        rating: status === 'WIN' ? (mistakeTags.length === 0 ? 5 : 4) : 2,
        broker: spec.broker,
        executions,
        journal,
      });

      tradeCounter++;
    }

    if (dayIdx >= tradingDays.length - 14 && countForDay > 0) {
      dailyJournals.push({
        id: `daily_${dateKey}`,
        tradeId: null,
        date: dateKey,
        preMarketPlan: `Primary focus: SPY/QQQ opening range bias, NQ prior day high liquidity, and AAPL/NVDA relative strength leaders.`,
        executionReview: `Executed ${countForDay} ${countForDay === 1 ? 'trade' : 'trades'} with strict adherence to maximum daily drawdown cap ($1,200).`,
        psychologicalState: psychNotes[dayIdx % psychNotes.length],
        mood: moods[dayIdx % moods.length],
        screenshots: [],
        checklistCompleted: [],
        updatedAt: `${dateKey}T16:15:00-05:00`,
      });
    }
  }

  return {
    trades: trades.sort(
      (a, b) => new Date(b.closeTime).getTime() - new Date(a.closeTime).getTime()
    ),
    dailyJournals,
  };
}
