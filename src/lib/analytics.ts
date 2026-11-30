import type {
  DashboardFilters,
  Playbook,
  Trade,
} from '../types/trading';
import { toDateKey } from './utils';

export const STARTING_ACCOUNT_EQUITY = 50000;

export function filterTrades(trades: Trade[], filters: DashboardFilters, referenceNow = new Date()): Trade[] {
  const refTime = referenceNow.getTime();
  const todayKey = toDateKey(referenceNow);

  return trades.filter((t) => {
    const closeDate = new Date(t.closeTime);
    const closeTime = closeDate.getTime();

    if (filters.dateRange === 'TODAY') {
      if (toDateKey(t.closeTime) !== todayKey) return false;
    } else if (filters.dateRange === '7D') {
      if (refTime - closeTime > 7 * 86400000) return false;
    } else if (filters.dateRange === '30D') {
      if (refTime - closeTime > 30 * 86400000) return false;
    } else if (filters.dateRange === 'YTD') {
      if (closeDate.getFullYear() !== referenceNow.getFullYear()) return false;
    }

    if (filters.symbol !== 'ALL' && t.symbol !== filters.symbol) return false;
    if (filters.side !== 'ALL' && t.side !== filters.side) return false;
    if (filters.setupTag !== 'ALL' && !t.setupTags.includes(filters.setupTag)) return false;

    return true;
  });
}

export interface DashboardMetrics {
  totalTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  winRate: number;
  netPnl: number;
  netReturnPct: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number;
  avgWin: number;
  avgLoss: number;
  avgWinLossRatio: number;
  expectancy: number;
  avgRMultiple: number;
  maxDrawdown: number;
  zellaScore: number;
  radarMetrics: {
    axis: string;
    score: number;
    fullMark: number;
  }[];
  equityCurve: {
    date: string;
    label: string;
    cumPnl: number;
    drawdown: number;
    tradePnl: number;
  }[];
  dailyPnl: {
    date: string;
    label: string;
    netPnl: number;
    tradeCount: number;
  }[];
}

export function computeDashboardMetrics(
  trades: Trade[],
  startingEquity: number = STARTING_ACCOUNT_EQUITY
): DashboardMetrics {
  if (trades.length === 0) {
    return {
      totalTrades: 0,
      wins: 0,
      losses: 0,
      breakevens: 0,
      winRate: 0,
      netPnl: 0,
      netReturnPct: 0,
      grossProfit: 0,
      grossLoss: 0,
      profitFactor: 0,
      avgWin: 0,
      avgLoss: 0,
      avgWinLossRatio: 0,
      expectancy: 0,
      avgRMultiple: 0,
      maxDrawdown: 0,
      zellaScore: 0,
      radarMetrics: [
        { axis: 'Win %', score: 0, fullMark: 100 },
        { axis: 'Profit Factor', score: 0, fullMark: 100 },
        { axis: 'Win/Loss', score: 0, fullMark: 100 },
        { axis: 'Consistency', score: 0, fullMark: 100 },
        { axis: 'Risk Mgmt', score: 0, fullMark: 100 },
      ],
      equityCurve: [],
      dailyPnl: [],
    };
  }

  const chronological = [...trades].sort(
    (a, b) => new Date(a.closeTime).getTime() - new Date(b.closeTime).getTime()
  );

  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let rSum = 0;
  let mistakeFreeCount = 0;

  for (const t of chronological) {
    rSum += t.rMultiple;
    if (t.mistakeTags.length === 0) mistakeFreeCount++;
    if (t.status === 'WIN') {
      wins++;
      grossProfit += t.netPnl;
    } else if (t.status === 'LOSS') {
      losses++;
      grossLoss += Math.abs(t.netPnl);
    } else {
      breakevens++;
    }
  }

  const netPnl = chronological.reduce((acc, t) => acc + t.netPnl, 0);
  const winRate = (wins / chronological.length) * 100;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 3.5 : 0;
  const avgWin = wins > 0 ? grossProfit / wins : 0;
  const avgLoss = losses > 0 ? grossLoss / losses : 0;
  const avgWinLossRatio = avgLoss > 0 ? avgWin / avgLoss : avgWin > 0 ? 2.5 : 0;
  const expectancy = netPnl / chronological.length;
  const avgRMultiple = rSum / chronological.length;
  const effectiveStartingEquity =
    Number.isFinite(startingEquity) && startingEquity >= 0
      ? startingEquity
      : STARTING_ACCOUNT_EQUITY;
  const netReturnPct =
    effectiveStartingEquity > 0 ? (netPnl / effectiveStartingEquity) * 100 : 0;

  // Daily aggregation + equity curve with drawdown shading
  const dailyMap = new Map<string, { netPnl: number; tradeCount: number }>();
  for (const t of chronological) {
    const key = toDateKey(t.closeTime);
    const cur = dailyMap.get(key) ?? { netPnl: 0, tradeCount: 0 };
    cur.netPnl = Number((cur.netPnl + t.netPnl).toFixed(2));
    cur.tradeCount += 1;
    dailyMap.set(key, cur);
  }

  const sortedDays = Array.from(dailyMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  let running = 0;
  let peak = 0;
  let maxDrawdown = 0;

  const equityCurve = sortedDays.map(([date, info]) => {
    running = Number((running + info.netPnl).toFixed(2));
    peak = Math.max(peak, running);
    const drawdown = Number((running - peak).toFixed(2)); // <= 0
    maxDrawdown = Math.min(maxDrawdown, drawdown);
    const dObj = new Date(`${date}T12:00:00`);
    const label = dObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return {
      date,
      label,
      cumPnl: running,
      drawdown,
      tradePnl: info.netPnl,
    };
  });

  const dailyPnl = sortedDays.map(([date, info]) => {
    const dObj = new Date(`${date}T12:00:00`);
    return {
      date,
      label: dObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      netPnl: info.netPnl,
      tradeCount: info.tradeCount,
    };
  });

  // Zella Score 0-100 across 5 dimensions
  const winScore = Math.min(100, Math.max(0, (winRate / 68) * 100));
  const pfScore = Math.min(100, Math.max(0, (profitFactor / 2.6) * 100));
  const wlScore = Math.min(100, Math.max(0, (avgWinLossRatio / 2.2) * 100));

  const dailyReturns = sortedDays.map(([, d]) => d.netPnl);
  const greenDays = dailyReturns.filter((v) => v > 0).length;
  const consistencyScore = sortedDays.length > 0 ? Math.min(100, (greenDays / sortedDays.length) * 115) : 0;

  const mistakeFreePct = (mistakeFreeCount / chronological.length) * 100;
  const ddPenalty =
    effectiveStartingEquity > 0
      ? Math.min(30, (Math.abs(maxDrawdown) / effectiveStartingEquity) * 200)
      : 0;
  const riskScore = Math.min(100, Math.max(15, mistakeFreePct * 0.85 + (30 - ddPenalty)));

  const zellaScore = Number(
    (winScore * 0.2 + pfScore * 0.25 + wlScore * 0.2 + consistencyScore * 0.15 + riskScore * 0.2).toFixed(1)
  );

  return {
    totalTrades: chronological.length,
    wins,
    losses,
    breakevens,
    winRate,
    netPnl: Number(netPnl.toFixed(2)),
    netReturnPct: Number(netReturnPct.toFixed(2)),
    grossProfit: Number(grossProfit.toFixed(2)),
    grossLoss: Number(grossLoss.toFixed(2)),
    profitFactor: Number(profitFactor.toFixed(2)),
    avgWin: Number(avgWin.toFixed(2)),
    avgLoss: Number(avgLoss.toFixed(2)),
    avgWinLossRatio: Number(avgWinLossRatio.toFixed(2)),
    expectancy: Number(expectancy.toFixed(2)),
    avgRMultiple: Number(avgRMultiple.toFixed(2)),
    maxDrawdown: Number(maxDrawdown.toFixed(2)),
    zellaScore,
    radarMetrics: [
      { axis: 'Win %', score: Math.round(winScore), fullMark: 100 },
      { axis: 'Profit Factor', score: Math.round(pfScore), fullMark: 100 },
      { axis: 'Win / Loss', score: Math.round(wlScore), fullMark: 100 },
      { axis: 'Consistency', score: Math.round(consistencyScore), fullMark: 100 },
      { axis: 'Risk Mgmt', score: Math.round(riskScore), fullMark: 100 },
    ],
    equityCurve,
    dailyPnl,
  };
}

export interface CalendarDayCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  netPnl: number;
  tradeCount: number;
  wins: number;
  losses: number;
}

export interface CalendarWeekRow {
  weekIndex: number;
  days: CalendarDayCell[];
  weeklyPnl: number;
  weeklyTrades: number;
  tradingDays: number;
}

export function buildMonthlyCalendar(trades: Trade[], year: number, monthIndex: number): CalendarWeekRow[] {
  const byDate = new Map<string, { netPnl: number; tradeCount: number; wins: number; losses: number }>();
  for (const t of trades) {
    const key = toDateKey(t.closeTime);
    const cur = byDate.get(key) ?? { netPnl: 0, tradeCount: 0, wins: 0, losses: 0 };
    cur.netPnl = Number((cur.netPnl + t.netPnl).toFixed(2));
    cur.tradeCount += 1;
    if (t.status === 'WIN') cur.wins += 1;
    if (t.status === 'LOSS') cur.losses += 1;
    byDate.set(key, cur);
  }

  const firstOfMonth = new Date(year, monthIndex, 1);
  const startDayOfWeek = (firstOfMonth.getDay() + 6) % 7; // 0 = Mon, 6 = Sun
  const gridStart = new Date(year, monthIndex, 1 - startDayOfWeek);

  const lastOfMonth = new Date(year, monthIndex + 1, 0);
  const totalDaysNeeded = startDayOfWeek + lastOfMonth.getDate();
  const numWeeks = Math.ceil(totalDaysNeeded / 7);

  const weeks: CalendarWeekRow[] = [];
  for (let w = 0; w < numWeeks; w++) {
    const days: CalendarDayCell[] = [];
    let weeklyPnl = 0;
    let weeklyTrades = 0;
    let tradingDays = 0;

    for (let d = 0; d < 7; d++) {
      const cellDate = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + w * 7 + d);
      const dateKey = toDateKey(cellDate);
      const inCurrentMonth = cellDate.getMonth() === monthIndex;
      const stats = byDate.get(dateKey);

      const netPnl = stats?.netPnl ?? 0;
      const tradeCount = stats?.tradeCount ?? 0;
      if (inCurrentMonth && tradeCount > 0) {
        weeklyPnl = Number((weeklyPnl + netPnl).toFixed(2));
        weeklyTrades += tradeCount;
        tradingDays += 1;
      }

      days.push({
        dateKey,
        dayNumber: cellDate.getDate(),
        inCurrentMonth,
        netPnl,
        tradeCount,
        wins: stats?.wins ?? 0,
        losses: stats?.losses ?? 0,
      });
    }

    weeks.push({
      weekIndex: w + 1,
      days,
      weeklyPnl,
      weeklyTrades,
      tradingDays,
    });
  }

  return weeks;
}

export interface PlaybookStats {
  playbook: Playbook;
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  profitFactor: number;
  expectancy: number;
  netPnl: number;
  avgR: number;
}

export function computePlaybookStats(playbooks: Playbook[], trades: Trade[]): PlaybookStats[] {
  return playbooks.map((pb) => {
    const matched = trades.filter(
      (t) => t.playbookId === pb.id || t.setupTags.includes(pb.name)
    );
    const m = computeDashboardMetrics(matched);
    return {
      playbook: pb,
      totalTrades: m.totalTrades,
      wins: m.wins,
      losses: m.losses,
      winRate: m.winRate,
      profitFactor: m.profitFactor,
      expectancy: m.expectancy,
      netPnl: m.netPnl,
      avgR: m.avgRMultiple,
    };
  });
}

export interface ReportBucket {
  label: string;
  trades: number;
  wins: number;
  winRate: number;
  netPnl: number;
  avgPnl: number;
}

export function computeReportsData(trades: Trade[]) {
  // 1. Time of Day (hourly 08:00 - 16:00+)
  const hourBuckets = new Map<number, Trade[]>();
  for (let h = 8; h <= 16; h++) hourBuckets.set(h, []);

  for (const t of trades) {
    const hr = new Date(t.openTime).getHours();
    const clamped = Math.min(16, Math.max(8, hr));
    hourBuckets.get(clamped)?.push(t);
  }

  const timeOfDay: ReportBucket[] = Array.from(hourBuckets.entries()).map(([hr, list]) => {
    const pnl = list.reduce((a, b) => a + b.netPnl, 0);
    const wins = list.filter((t) => t.status === 'WIN').length;
    const hrLabel =
      hr === 12 ? '12:00 PM' : hr > 12 ? `${hr - 12}:00 PM` : `${hr}:00 AM`;
    return {
      label: hrLabel,
      trades: list.length,
      wins,
      winRate: list.length ? (wins / list.length) * 100 : 0,
      netPnl: Number(pnl.toFixed(2)),
      avgPnl: list.length ? Number((pnl / list.length).toFixed(2)) : 0,
    };
  });

  // 2. Day of Week (Mon-Fri)
  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const dayBuckets = new Map<number, Trade[]>([
    [1, []],
    [2, []],
    [3, []],
    [4, []],
    [5, []],
  ]);
  for (const t of trades) {
    const d = new Date(t.closeTime).getDay();
    if (dayBuckets.has(d)) dayBuckets.get(d)?.push(t);
  }
  const dayOfWeek: ReportBucket[] = [1, 2, 3, 4, 5].map((dIdx, i) => {
    const list = dayBuckets.get(dIdx) ?? [];
    const pnl = list.reduce((a, b) => a + b.netPnl, 0);
    const wins = list.filter((t) => t.status === 'WIN').length;
    return {
      label: dayNames[i],
      trades: list.length,
      wins,
      winRate: list.length ? (wins / list.length) * 100 : 0,
      netPnl: Number(pnl.toFixed(2)),
      avgPnl: list.length ? Number((pnl / list.length).toFixed(2)) : 0,
    };
  });

  // 3. Hold Time / Duration
  const durDefs = [
    { label: '< 5 min', match: (s: number) => s < 300 },
    { label: '5–15 min', match: (s: number) => s >= 300 && s < 900 },
    { label: '15–60 min', match: (s: number) => s >= 900 && s < 3600 },
    { label: '1–4 hrs', match: (s: number) => s >= 3600 && s < 14400 },
    { label: '4+ hrs', match: (s: number) => s >= 14400 },
  ];
  const holdDuration: ReportBucket[] = durDefs.map((def) => {
    const list = trades.filter((t) => def.match(t.holdDurationSec));
    const pnl = list.reduce((a, b) => a + b.netPnl, 0);
    const wins = list.filter((t) => t.status === 'WIN').length;
    return {
      label: def.label,
      trades: list.length,
      wins,
      winRate: list.length ? (wins / list.length) * 100 : 0,
      netPnl: Number(pnl.toFixed(2)),
      avgPnl: list.length ? Number((pnl / list.length).toFixed(2)) : 0,
    };
  });

  // 4. R-Multiple Distribution
  const rDefs = [
    { label: '< -1.5R', match: (r: number) => r < -1.5 },
    { label: '-1.5R to -0.5R', match: (r: number) => r >= -1.5 && r < -0.5 },
    { label: '-0.5R to 0R', match: (r: number) => r >= -0.5 && r < 0 },
    { label: '0R to 1R', match: (r: number) => r >= 0 && r < 1 },
    { label: '1R to 2R', match: (r: number) => r >= 1 && r < 2 },
    { label: '2R to 3R', match: (r: number) => r >= 2 && r < 3 },
    { label: '3R+', match: (r: number) => r >= 3 },
  ];
  const rDistribution = rDefs.map((def) => {
    const list = trades.filter((t) => def.match(t.rMultiple));
    const pnl = list.reduce((a, b) => a + b.netPnl, 0);
    return {
      label: def.label,
      count: list.length,
      netPnl: Number(pnl.toFixed(2)),
      isPositive: !def.label.startsWith('<') && !def.label.startsWith('-'),
    };
  });

  return { timeOfDay, dayOfWeek, holdDuration, rDistribution };
}

export interface YearlyMonthRow {
  monthIndex: number;
  shortLabel: string;
  fullLabel: string;
  trades: number;
  wins: number;
  losses: number;
  activeDays: number;
  winRate: number;
  avgGain: number | null;
  avgLoss: number | null;
  biggestGain: number | null;
  biggestLoss: number | null;
  netPnl: number;
}

export interface YearlyOverviewData {
  year: number;
  availableYears: number[];
  yearlyNetPnl: number;
  totalTrades: number;
  wins: number;
  losses: number;
  activeMonths: number;
  winRate: number;
  bestMonth: {
    monthIndex: number;
    shortLabel: string;
    fullLabel: string;
    netPnl: number;
  } | null;
  months: YearlyMonthRow[];
}

const MONTH_SHORT = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
];

const MONTH_FULL = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
];

export function computeYearlyOverview(trades: Trade[], targetYear?: number): YearlyOverviewData {
  const yearsSet = new Set<number>();
  for (const t of trades) {
    const key = toDateKey(t.closeTime);
    const yr = Number(key.slice(0, 4));
    if (!Number.isNaN(yr)) yearsSet.add(yr);
  }

  const fallbackYear = new Date().getFullYear();
  if (yearsSet.size === 0) yearsSet.add(fallbackYear);

  const availableYears = Array.from(yearsSet).sort((a, b) => b - a);
  const year = targetYear && yearsSet.has(targetYear)
    ? targetYear
    : targetYear ?? availableYears[0];

  if (!availableYears.includes(year)) {
    availableYears.push(year);
    availableYears.sort((a, b) => b - a);
  }

  const monthBuckets: Array<{
    trades: number;
    wins: number;
    losses: number;
    gainSum: number;
    lossSum: number;
    biggestGain: number | null;
    biggestLoss: number | null;
    netPnl: number;
    days: Set<string>;
  }> = Array.from({ length: 12 }, () => ({
    trades: 0,
    wins: 0,
    losses: 0,
    gainSum: 0,
    lossSum: 0,
    biggestGain: null,
    biggestLoss: null,
    netPnl: 0,
    days: new Set<string>(),
  }));

  let yearlyNetPnl = 0;
  let totalTrades = 0;
  let totalWins = 0;
  let totalLosses = 0;

  for (const t of trades) {
    const key = toDateKey(t.closeTime);
    const yr = Number(key.slice(0, 4));
    const mo = Number(key.slice(5, 7)) - 1;
    if (yr !== year || mo < 0 || mo > 11) continue;

    const b = monthBuckets[mo];
    b.trades += 1;
    b.netPnl += t.netPnl;
    b.days.add(key);

    yearlyNetPnl += t.netPnl;
    totalTrades += 1;

    if (t.status === 'WIN') {
      b.wins += 1;
      b.gainSum += t.netPnl;
      b.biggestGain = b.biggestGain === null ? t.netPnl : Math.max(b.biggestGain, t.netPnl);
      totalWins += 1;
    } else if (t.status === 'LOSS') {
      b.losses += 1;
      b.lossSum += t.netPnl;
      b.biggestLoss = b.biggestLoss === null ? t.netPnl : Math.min(b.biggestLoss, t.netPnl);
      totalLosses += 1;
    }
  }

  const months: YearlyMonthRow[] = monthBuckets.map((b, idx) => ({
    monthIndex: idx,
    shortLabel: MONTH_SHORT[idx],
    fullLabel: MONTH_FULL[idx],
    trades: b.trades,
    wins: b.wins,
    losses: b.losses,
    activeDays: b.days.size,
    winRate: b.trades > 0 ? (b.wins / b.trades) * 100 : 0,
    avgGain: b.wins > 0 ? Number((b.gainSum / b.wins).toFixed(2)) : null,
    avgLoss: b.losses > 0 ? Number((b.lossSum / b.losses).toFixed(2)) : null,
    biggestGain: b.biggestGain !== null ? Number(b.biggestGain.toFixed(2)) : null,
    biggestLoss: b.biggestLoss !== null ? Number(b.biggestLoss.toFixed(2)) : null,
    netPnl: Number(b.netPnl.toFixed(2)),
  }));

  const activeMonthRows = months.filter((m) => m.trades > 0);
  let bestMonth: YearlyOverviewData['bestMonth'] = null;
  for (const m of activeMonthRows) {
    if (!bestMonth || m.netPnl > bestMonth.netPnl) {
      bestMonth = {
        monthIndex: m.monthIndex,
        shortLabel: m.shortLabel,
        fullLabel: m.fullLabel,
        netPnl: m.netPnl,
      };
    }
  }

  return {
    year,
    availableYears,
    yearlyNetPnl: Number(yearlyNetPnl.toFixed(2)),
    totalTrades,
    wins: totalWins,
    losses: totalLosses,
    activeMonths: activeMonthRows.length,
    winRate: totalTrades > 0 ? (totalWins / totalTrades) * 100 : 0,
    bestMonth,
    months,
  };
}

