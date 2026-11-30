import type {
  AssetClass,
  Execution,
  Playbook,
  Trade,
  TradeStatus,
} from '../types/trading';

export interface NormalizedExecution {
  symbol: string;
  side: 'BUY' | 'SELL';
  direction?: 'IN' | 'OUT' | 'IN_OUT';
  quantity: number;
  price: number;
  commission: number;
  swap: number;
  realizedProfit?: number; // Populated when broker reports exact P&L (e.g., MT5)
  executedAt: string; // ISO 8601
  assetClass: 'STOCK' | 'FUTURES' | 'FOREX' | 'COMMODITIES' | 'CRYPTO';
  setupTag: string;
  orderId?: string;
}

export interface RoundTripTrade {
  symbol: string;
  side: 'LONG' | 'SHORT';
  assetClass: string;
  entryTime: string;
  exitTime: string;
  holdDurationSeconds: number;
  quantity: number;
  entryPrice: number;
  exitPrice: number;
  commission: number;
  swap: number;
  netPnl: number;
  returnPct: number;
  setupTag: string;
  entryLegsCount: number;
  exitLegsCount: number;
  executions: NormalizedExecution[];
}

export type DetectedFormat = 'MT5_REPORT' | 'GENERIC_CSV';
export type GroupingMode = 'CYCLE' | 'FIFO';

/**
 * Main Entry Point: Auto-detects format and returns normalized executions + paired round-trip trades.
 * - 'CYCLE' (default): Groups entire scale-in / Martingale baskets from flat (0) back to flat (0) into 1 Trade.
 * - 'FIFO': Splits each closing execution into its own FIFO trade.
 */
export function autoParseTradeFile(
  rawContent: string,
  groupingMode: GroupingMode = 'FIFO'
): {
  format: DetectedFormat;
  executions: NormalizedExecution[];
  trades: RoundTripTrade[];
} {
  const cleaned = rawContent.replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/).map((l) => l.trim());
  const delimiter = detectDelimiter(lines);

  const hasPositionsHeader = lines.some((l) => {
    const cells = splitCsvLine(l, delimiter).map((c) => c.trim().toLowerCase());
    return (
      cells.includes('position') &&
      cells.includes('symbol') &&
      cells.includes('type') &&
      cells.includes('volume') &&
      cells.includes('profit')
    );
  });

  const hasDealsHeader = lines.some((l) => {
    const cells = splitCsvLine(l, delimiter).map((c) => c.trim().toLowerCase());
    return (
      cells.includes('time') &&
      cells.includes('symbol') &&
      cells.includes('type') &&
      cells.includes('direction')
    );
  });

  const isMt5 =
    hasPositionsHeader ||
    hasDealsHeader ||
    lines.some((l) => l.toLowerCase().startsWith('trade history report'));

  if (isMt5 && groupingMode === 'FIFO' && hasPositionsHeader) {
    const { executions, trades } = parseMt5Positions(lines, delimiter);
    return {
      format: 'MT5_REPORT',
      executions,
      trades,
    };
  }

  const executions = isMt5
    ? hasDealsHeader
      ? parseMt5Report(lines, delimiter)
      : parseMt5Positions(lines, delimiter).executions
    : parseGenericCsv(lines, delimiter);

  const trades =
    groupingMode === 'CYCLE'
      ? matchExecutionsToCycleTrades(executions)
      : matchExecutionsToFifoTrades(executions);

  return {
    format: isMt5 ? 'MT5_REPORT' : 'GENERIC_CSV',
    executions,
    trades,
  };
}

function detectDelimiter(lines: string[]): string {
  for (const line of lines) {
    if (!line) continue;
    if (line.includes('\t')) return '\t';
    if (line.includes(';') && !line.includes(',')) return ';';
    if (line.includes(',')) return ',';
  }
  return ',';
}

/**
 * Parses the exact MT5 "Positions" section (closed positions with exact Position ticket,
 * Open/Close Time, Entry/Exit Price, Commission, Swap, and realized Profit).
 */
function parseMt5Positions(
  lines: string[],
  delimiter: string
): { executions: NormalizedExecution[]; trades: RoundTripTrade[] } {
  const posHeaderIdx = lines.findIndex((l) => {
    const cells = splitCsvLine(l, delimiter).map((c) => c.trim().toLowerCase());
    return (
      cells.includes('position') &&
      cells.includes('symbol') &&
      cells.includes('type') &&
      cells.includes('volume') &&
      cells.includes('profit')
    );
  });

  if (posHeaderIdx === -1) {
    throw new Error('Could not locate the "Positions" header row in the MT5 report.');
  }

  const headers = splitCsvLine(lines[posHeaderIdx], delimiter).map((h) => h.trim().toLowerCase());
  const openTimeIdx = headers.indexOf('time');
  const posIdIdx = headers.indexOf('position');
  const symbolIdx = headers.indexOf('symbol');
  const typeIdx = headers.indexOf('type');
  const volIdx = headers.indexOf('volume');
  const openPriceIdx = headers.indexOf('price');
  const closeTimeIdx = headers.findIndex((h, idx) => idx > openTimeIdx && h === 'time');
  const closePriceIdx = headers.findIndex((h, idx) => idx > openPriceIdx && h === 'price');
  const commIdx = headers.indexOf('commission');
  const swapIdx = headers.indexOf('swap');
  const profitIdx = headers.indexOf('profit');
  const commentIdx = headers.indexOf('comment');

  const executions: NormalizedExecution[] = [];
  const trades: RoundTripTrade[] = [];

  for (let i = posHeaderIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    const firstCell = (splitCsvLine(line, delimiter)[0] || '').trim();
    if (
      firstCell === 'Orders' ||
      firstCell === 'Deals' ||
      firstCell === 'Open Positions' ||
      firstCell === 'Working Orders' ||
      firstCell === 'Results' ||
      firstCell.startsWith('Balance:') ||
      firstCell.startsWith('Summary')
    ) {
      break;
    }

    const cells = splitCsvLine(line, delimiter);
    const type = (cells[typeIdx] || '').trim().toLowerCase();
    if (type !== 'buy' && type !== 'sell') continue;

    const rawOpenTime = (cells[openTimeIdx] || '').trim();
    const rawCloseTime = closeTimeIdx >= 0 ? (cells[closeTimeIdx] || '').trim() : '';
    if (!rawOpenTime || !rawCloseTime) continue;

    const posId = (cells[posIdIdx] || '').trim();
    const symbol = (cells[symbolIdx] || '').trim();
    const quantity = cleanNumber(cells[volIdx]);
    const entryPrice = cleanNumber(cells[openPriceIdx]);
    const exitPrice = closePriceIdx >= 0 ? cleanNumber(cells[closePriceIdx]) : entryPrice;
    if (!symbol || quantity <= 0) continue;

    const commission = commIdx >= 0 ? Math.abs(cleanNumber(cells[commIdx])) : 0;
    const swap = swapIdx >= 0 ? cleanNumber(cells[swapIdx]) : 0;
    const profit = profitIdx >= 0 ? cleanNumber(cells[profitIdx]) : 0;
    const setupTag = commentIdx >= 0 ? (cells[commentIdx] || '').trim() : '';

    const entryTime = mt5TimeToIso(rawOpenTime);
    const exitTime = mt5TimeToIso(rawCloseTime);
    const assetClass = inferAssetClass(symbol);
    const side: 'LONG' | 'SHORT' = type === 'buy' ? 'LONG' : 'SHORT';
    const entryExecSide: 'BUY' | 'SELL' = type === 'buy' ? 'BUY' : 'SELL';
    const exitExecSide: 'BUY' | 'SELL' = type === 'buy' ? 'SELL' : 'BUY';

    const inComm = Number((commission / 2).toFixed(4));
    const outComm = Number((commission - inComm).toFixed(4));

    const inExec: NormalizedExecution = {
      symbol,
      side: entryExecSide,
      direction: 'IN',
      quantity,
      price: entryPrice,
      commission: inComm,
      swap: 0,
      executedAt: entryTime,
      assetClass,
      setupTag,
      orderId: posId ? `${posId}:in` : undefined,
    };

    const outExec: NormalizedExecution = {
      symbol,
      side: exitExecSide,
      direction: 'OUT',
      quantity,
      price: exitPrice,
      commission: outComm,
      swap,
      realizedProfit: profit,
      executedAt: exitTime,
      assetClass,
      setupTag,
      orderId: posId ? `${posId}:out` : undefined,
    };

    executions.push(inExec, outExec);

    const netPnl = profit + swap - commission;
    const notional = entryPrice * quantity;
    const returnPct = notional > 0 ? (netPnl / notional) * 100 : 0;
    const holdDurationSeconds = Math.max(
      0,
      Math.round((new Date(exitTime).getTime() - new Date(entryTime).getTime()) / 1000)
    );

    trades.push({
      symbol,
      side,
      assetClass,
      entryTime,
      exitTime,
      holdDurationSeconds,
      quantity: Number(quantity.toFixed(4)),
      entryPrice: Number(entryPrice.toFixed(5)),
      exitPrice: Number(exitPrice.toFixed(5)),
      commission: Number(commission.toFixed(2)),
      swap: Number(swap.toFixed(2)),
      netPnl: Number(netPnl.toFixed(2)),
      returnPct: Number(returnPct.toFixed(4)),
      setupTag,
      entryLegsCount: 1,
      exitLegsCount: 1,
      executions: [inExec, outExec],
    });
  }

  return { executions, trades };
}

/**
 * Parses stacked MetaTrader 5 CSV/TSV reports (e.g., Tickmill, FTMO, IC Markets)
 */
function parseMt5Report(lines: string[], delimiter: string): NormalizedExecution[] {
  const dealsHeaderIdx = lines.findIndex((l) => {
    const cells = splitCsvLine(l, delimiter).map((c) => c.trim().toLowerCase());
    return (
      cells.includes('time') &&
      cells.includes('symbol') &&
      cells.includes('type') &&
      cells.includes('direction')
    );
  });

  if (dealsHeaderIdx === -1) {
    throw new Error('Could not locate the "Deals" header row in the MT5 report.');
  }

  const headers = splitCsvLine(lines[dealsHeaderIdx], delimiter).map((h) => h.trim());
  const col = (name: string) =>
    headers.findIndex((h) => h.toLowerCase() === name.toLowerCase());

  const executions: NormalizedExecution[] = [];

  for (let i = dealsHeaderIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    // Stop when reaching the next report section
    if (
      line.startsWith('Open Positions') ||
      line.startsWith('Working Orders') ||
      line.startsWith('Balance:') ||
      line.startsWith('Summary') ||
      line.startsWith('Results')
    ) {
      break;
    }

    const cells = splitCsvLine(line, delimiter);
    const type = (cells[col('Type')] || '').trim().toLowerCase();
    if (type !== 'buy' && type !== 'sell') continue; // Skip 'balance', 'credit', etc.

    const symbol = (cells[col('Symbol')] || '').trim();
    const directionRaw = (cells[col('Direction')] || '').trim().toLowerCase();
    const direction: NormalizedExecution['direction'] =
      directionRaw === 'out'
        ? 'OUT'
        : directionRaw === 'in/out' || directionRaw === 'out/in'
          ? 'IN_OUT'
          : 'IN';

    const quantity = cleanNumber(cells[col('Volume')]);
    const price = cleanNumber(cells[col('Price')]);
    const commission =
      Math.abs(cleanNumber(cells[col('Commission')])) +
      Math.abs(cleanNumber(cells[col('Fee')]));
    const swap = cleanNumber(cells[col('Swap')]);
    const profit = cleanNumber(cells[col('Profit')]);
    const rawTime = (cells[col('Time')] || '').trim();
    const comment = (cells[col('Comment')] || '').trim();
    const dealId = col('Deal') >= 0 ? (cells[col('Deal')] || '').trim() : '';
    const orderId = (cells[col('Order')] || '').trim() || dealId;

    executions.push({
      symbol,
      side: type.toUpperCase() as 'BUY' | 'SELL',
      direction,
      quantity,
      price,
      commission,
      swap,
      realizedProfit: direction === 'OUT' || direction === 'IN_OUT' ? profit : undefined,
      executedAt: mt5TimeToIso(rawTime),
      assetClass: inferAssetClass(symbol),
      setupTag: comment,
      orderId,
    });
  }

  return executions;
}

/**
 * Parses standard TradeZella-style CSV:
 * symbol,side,quantity,price,commission,executed_at,asset_class,setup_tag
 */
function parseGenericCsv(lines: string[], delimiter: string): NormalizedExecution[] {
  const nonEmpty = lines.filter(Boolean);
  if (nonEmpty.length < 2) return [];

  const headers = splitCsvLine(nonEmpty[0], delimiter).map((h) => h.trim().toLowerCase());
  const col = (name: string) => headers.indexOf(name);

  const executions: NormalizedExecution[] = [];

  for (let i = 1; i < nonEmpty.length; i++) {
    const cells = splitCsvLine(nonEmpty[i], delimiter);
    const side = (cells[col('side')] || '').trim().toUpperCase();
    if (side !== 'BUY' && side !== 'SELL') continue;

    const symbol = (cells[col('symbol')] || '').trim();
    const assetRaw = (cells[col('asset_class')] || '').trim().toUpperCase();
    const swapIdx = col('swap');

    executions.push({
      symbol,
      side: side as 'BUY' | 'SELL',
      quantity: cleanNumber(cells[col('quantity')]),
      price: cleanNumber(cells[col('price')]),
      commission: Math.abs(cleanNumber(cells[col('commission')])),
      swap: swapIdx >= 0 ? cleanNumber(cells[swapIdx]) : 0,
      executedAt: (cells[col('executed_at')] || '').trim() || new Date().toISOString(),
      assetClass: (assetRaw as NormalizedExecution['assetClass']) || inferAssetClass(symbol),
      setupTag: (cells[col('setup_tag')] || '').trim(),
    });
  }

  return executions;
}

interface ActiveCycle {
  symbol: string;
  side: 'LONG' | 'SHORT';
  assetClass: NormalizedExecution['assetClass'];
  openQty: number;
  inQty: number;
  inNotional: number;
  outQty: number;
  outNotional: number;
  commission: number;
  swap: number;
  realizedProfit: number;
  hasRealizedProfit: boolean;
  entryLegsCount: number;
  exitLegsCount: number;
  setupTag: string;
  executions: NormalizedExecution[];
}

function createCycle(exec: NormalizedExecution, side: 'LONG' | 'SHORT'): ActiveCycle {
  return {
    symbol: exec.symbol,
    side,
    assetClass: exec.assetClass,
    openQty: 0,
    inQty: 0,
    inNotional: 0,
    outQty: 0,
    outNotional: 0,
    commission: 0,
    swap: 0,
    realizedProfit: 0,
    hasRealizedProfit: false,
    entryLegsCount: 0,
    exitLegsCount: 0,
    setupTag: exec.setupTag || '',
    executions: [],
  };
}

function addEntryToCycle(cycle: ActiveCycle, exec: NormalizedExecution) {
  cycle.openQty += exec.quantity;
  cycle.inQty += exec.quantity;
  cycle.inNotional += exec.price * exec.quantity;
  cycle.commission += exec.commission;
  cycle.swap += exec.swap;
  cycle.entryLegsCount += 1;
  if (!cycle.setupTag && exec.setupTag) cycle.setupTag = exec.setupTag;
  cycle.executions.push(exec);
}

function addExitToCycle(cycle: ActiveCycle, exec: NormalizedExecution) {
  cycle.openQty -= exec.quantity;
  cycle.outQty += exec.quantity;
  cycle.outNotional += exec.price * exec.quantity;
  cycle.commission += exec.commission;
  cycle.swap += exec.swap;
  cycle.exitLegsCount += 1;
  if (exec.realizedProfit !== undefined) {
    cycle.realizedProfit += exec.realizedProfit;
    cycle.hasRealizedProfit = true;
  }
  if (!cycle.setupTag && exec.setupTag) cycle.setupTag = exec.setupTag;
  cycle.executions.push(exec);
}

function finalizeCycle(cycle: ActiveCycle): RoundTripTrade | null {
  if (cycle.inQty <= 1e-8 || cycle.outQty <= 1e-8 || cycle.executions.length === 0) {
    return null;
  }

  const entryPrice = cycle.inNotional / cycle.inQty;
  const exitPrice = cycle.outNotional / cycle.outQty;
  const totalQty = cycle.inQty;

  const grossPnl = cycle.hasRealizedProfit
    ? cycle.realizedProfit
    : cycle.side === 'LONG'
      ? (exitPrice - entryPrice) * totalQty
      : (entryPrice - exitPrice) * totalQty;

  const netPnl = grossPnl + cycle.swap - cycle.commission;
  const notional = entryPrice * totalQty;
  const returnPct = notional > 0 ? (netPnl / notional) * 100 : 0;

  const entryTime = cycle.executions[0].executedAt;
  const exitTime = cycle.executions[cycle.executions.length - 1].executedAt;
  const durationSec = Math.max(
    0,
    Math.round(
      (new Date(exitTime).getTime() - new Date(entryTime).getTime()) / 1000
    )
  );

  return {
    symbol: cycle.symbol,
    side: cycle.side,
    assetClass: cycle.assetClass,
    entryTime,
    exitTime,
    holdDurationSeconds: durationSec,
    quantity: Number(totalQty.toFixed(4)),
    entryPrice: Number(entryPrice.toFixed(5)),
    exitPrice: Number(exitPrice.toFixed(5)),
    commission: Number(cycle.commission.toFixed(2)),
    swap: Number(cycle.swap.toFixed(2)),
    netPnl: Number(netPnl.toFixed(2)),
    returnPct: Number(returnPct.toFixed(4)),
    setupTag: cycle.setupTag,
    entryLegsCount: cycle.entryLegsCount,
    exitLegsCount: cycle.exitLegsCount,
    executions: cycle.executions,
  };
}

/**
 * Martingale / Scale-In Cycle Matcher (0 -> Peak Lots -> 0):
 * Accumulates all scale-in entries and partial/full exits into a single Trade
 * until the basket returns flat (openQty === 0).
 * Supports independent LONG & SHORT hedging cycles when MT5 'direction' is present.
 */
function matchExecutionsToCycleTrades(executions: NormalizedExecution[]): RoundTripTrade[] {
  const sorted = [...executions].sort(
    (a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime()
  );

  const hasExplicitDirections = sorted.some((e) => e.direction !== undefined);
  const completedTrades: RoundTripTrade[] = [];

  if (hasExplicitDirections) {
    const directionalCycles: Record<
      string,
      { LONG: ActiveCycle | null; SHORT: ActiveCycle | null }
    > = {};

    for (const exec of sorted) {
      if (!directionalCycles[exec.symbol]) {
        directionalCycles[exec.symbol] = { LONG: null, SHORT: null };
      }
      const book = directionalCycles[exec.symbol];

      if (exec.direction === 'IN') {
        const targetSide: 'LONG' | 'SHORT' = exec.side === 'BUY' ? 'LONG' : 'SHORT';
        if (!book[targetSide]) {
          book[targetSide] = createCycle(exec, targetSide);
        }
        addEntryToCycle(book[targetSide]!, exec);
      } else if (exec.direction === 'OUT') {
        // Closing a LONG position is a SELL OUT; closing a SHORT position is a BUY OUT
        const targetSide: 'LONG' | 'SHORT' = exec.side === 'SELL' ? 'LONG' : 'SHORT';
        const cycle = book[targetSide];
        if (!cycle) continue;

        addExitToCycle(cycle, exec);

        if (cycle.openQty <= 1e-6) {
          const finished = finalizeCycle(cycle);
          if (finished) completedTrades.push(finished);
          book[targetSide] = null;
        }
      } else {
        // IN_OUT reversal: closes existing opposite cycle, opens remaining on new side
        const closingSide: 'LONG' | 'SHORT' = exec.side === 'SELL' ? 'LONG' : 'SHORT';
        const openingSide: 'LONG' | 'SHORT' = exec.side === 'BUY' ? 'LONG' : 'SHORT';
        const existing = book[closingSide];

        if (existing && existing.openQty > 1e-6) {
          const closeQty = Math.min(existing.openQty, exec.quantity);
          const remainQty = exec.quantity - closeQty;
          const closeRatio = exec.quantity > 0 ? closeQty / exec.quantity : 1;

          addExitToCycle(existing, {
            ...exec,
            direction: 'OUT',
            quantity: closeQty,
            commission: exec.commission * closeRatio,
            swap: exec.swap * closeRatio,
          });
          const finished = finalizeCycle(existing);
          if (finished) completedTrades.push(finished);
          book[closingSide] = null;

          if (remainQty > 1e-6) {
            const nextCycle = createCycle(exec, openingSide);
            addEntryToCycle(nextCycle, {
              ...exec,
              direction: 'IN',
              quantity: remainQty,
              commission: exec.commission * (1 - closeRatio),
              swap: 0,
              realizedProfit: undefined,
            });
            book[openingSide] = nextCycle;
          }
        } else {
          if (!book[openingSide]) {
            book[openingSide] = createCycle(exec, openingSide);
          }
          addEntryToCycle(book[openingSide]!, { ...exec, direction: 'IN' });
        }
      }
    }

    for (const book of Object.values(directionalCycles)) {
      for (const cycle of [book.LONG, book.SHORT]) {
        if (cycle && cycle.outQty > 1e-8) {
          const partial = finalizePartialCycle(cycle);
          if (partial) completedTrades.push(partial);
        }
      }
    }

    return completedTrades.sort(
      (a, b) => new Date(a.exitTime).getTime() - new Date(b.exitTime).getTime()
    );
  }

  // Generic CSV (netting mode, no explicit IN/OUT column)
  const netCycles: Record<string, ActiveCycle | null> = {};

  for (const exec of sorted) {
    let cycle = netCycles[exec.symbol] ?? null;

    if (!cycle) {
      const side: 'LONG' | 'SHORT' = exec.side === 'BUY' ? 'LONG' : 'SHORT';
      cycle = createCycle(exec, side);
      addEntryToCycle(cycle, { ...exec, direction: 'IN' });
      netCycles[exec.symbol] = cycle;
      continue;
    }

    const isSameDirection =
      (cycle.side === 'LONG' && exec.side === 'BUY') ||
      (cycle.side === 'SHORT' && exec.side === 'SELL');

    if (isSameDirection) {
      addEntryToCycle(cycle, { ...exec, direction: 'IN' });
      continue;
    }

    // Opposite side execution: partial close, full flat close, or close-and-flip
    if (exec.quantity <= cycle.openQty + 1e-6) {
      const closeQty = Math.min(exec.quantity, cycle.openQty);
      addExitToCycle(cycle, { ...exec, direction: 'OUT', quantity: closeQty });
      if (cycle.openQty <= 1e-6) {
        const finished = finalizeCycle(cycle);
        if (finished) completedTrades.push(finished);
        netCycles[exec.symbol] = null;
      }
    } else {
      const closeQty = cycle.openQty;
      const remainQty = exec.quantity - closeQty;
      const closeRatio = exec.quantity > 0 ? closeQty / exec.quantity : 1;

      addExitToCycle(cycle, {
        ...exec,
        direction: 'OUT',
        quantity: closeQty,
        commission: exec.commission * closeRatio,
        swap: exec.swap * closeRatio,
      });
      const finished = finalizeCycle(cycle);
      if (finished) completedTrades.push(finished);

      const flippedSide: 'LONG' | 'SHORT' = exec.side === 'BUY' ? 'LONG' : 'SHORT';
      const nextCycle = createCycle(exec, flippedSide);
      addEntryToCycle(nextCycle, {
        ...exec,
        direction: 'IN',
        quantity: remainQty,
        commission: exec.commission * (1 - closeRatio),
        swap: 0,
        realizedProfit: undefined,
      });
      netCycles[exec.symbol] = nextCycle;
    }
  }

  for (const cycle of Object.values(netCycles)) {
    if (cycle && cycle.outQty > 1e-8) {
      const partial = finalizePartialCycle(cycle);
      if (partial) completedTrades.push(partial);
    }
  }

  return completedTrades.sort(
    (a, b) => new Date(a.exitTime).getTime() - new Date(b.exitTime).getTime()
  );
}

function finalizePartialCycle(cycle: ActiveCycle): RoundTripTrade | null {
  if (cycle.outQty <= 1e-8) return null;
  const inExecs = cycle.executions.filter((e) => e.direction === 'IN');
  const outExecs = cycle.executions.filter((e) => e.direction === 'OUT');
  if (inExecs.length === 0 || outExecs.length === 0) return null;

  let remainingOut = cycle.outQty;
  let matchedInNotional = 0;
  let matchedInQty = 0;
  let matchedInComm = 0;
  const matchedInLegs: NormalizedExecution[] = [];

  for (const inEx of inExecs) {
    if (remainingOut <= 1e-8) break;
    const take = Math.min(inEx.quantity, remainingOut);
    const ratio = inEx.quantity > 0 ? take / inEx.quantity : 1;
    matchedInNotional += inEx.price * take;
    matchedInQty += take;
    matchedInComm += inEx.commission * ratio;
    matchedInLegs.push({ ...inEx, quantity: take, commission: inEx.commission * ratio });
    remainingOut -= take;
  }

  if (matchedInQty <= 1e-8) return null;

  const entryPrice = matchedInNotional / matchedInQty;
  const exitPrice = cycle.outNotional / cycle.outQty;
  const outComm = outExecs.reduce((s, e) => s + e.commission, 0);
  const outSwap = outExecs.reduce((s, e) => s + e.swap, 0);
  const totalCommission = matchedInComm + outComm;

  const grossPnl = cycle.hasRealizedProfit
    ? cycle.realizedProfit
    : cycle.side === 'LONG'
      ? (exitPrice - entryPrice) * cycle.outQty
      : (entryPrice - exitPrice) * cycle.outQty;

  const netPnl = grossPnl + outSwap - totalCommission;
  const notional = entryPrice * cycle.outQty;
  const returnPct = notional > 0 ? (netPnl / notional) * 100 : 0;

  const entryTime = matchedInLegs[0].executedAt;
  const exitTime = outExecs[outExecs.length - 1].executedAt;
  const durationSec = Math.max(
    0,
    Math.round((new Date(exitTime).getTime() - new Date(entryTime).getTime()) / 1000)
  );

  return {
    symbol: cycle.symbol,
    side: cycle.side,
    assetClass: cycle.assetClass,
    entryTime,
    exitTime,
    holdDurationSeconds: durationSec,
    quantity: Number(cycle.outQty.toFixed(4)),
    entryPrice: Number(entryPrice.toFixed(5)),
    exitPrice: Number(exitPrice.toFixed(5)),
    commission: Number(totalCommission.toFixed(2)),
    swap: Number(outSwap.toFixed(2)),
    netPnl: Number(netPnl.toFixed(2)),
    returnPct: Number(returnPct.toFixed(4)),
    setupTag: cycle.setupTag,
    entryLegsCount: matchedInLegs.length,
    exitLegsCount: outExecs.length,
    executions: [...matchedInLegs, ...outExecs].sort(
      (a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime()
    ),
  };
}

/**
 * Standard FIFO Execution Matcher: Pairs each closing fill into a separate round-trip trade.
 * Respects explicit MT5 IN/OUT directions with independent LONG/SHORT queues for Hedging accounts.
 */
function matchExecutionsToFifoTrades(executions: NormalizedExecution[]): RoundTripTrade[] {
  const sorted = [...executions].sort(
    (a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime()
  );

  const hasExplicitDirections = sorted.some((e) => e.direction !== undefined);
  const completedTrades: RoundTripTrade[] = [];

  const closeFromQueue = (
    queue: Array<NormalizedExecution & { remainingQty: number }>,
    exec: NormalizedExecution,
    qtyLimit?: number
  ) => {
    let qtyToClose = qtyLimit !== undefined ? Math.min(qtyLimit, exec.quantity) : exec.quantity;
    const matchedLegs: NormalizedExecution[] = [];
    let weightedEntrySum = 0;
    let totalMatchedQty = 0;
    let entryCommission = 0;
    const firstEntryTime = queue[0]?.executedAt ?? exec.executedAt;
    let setupTag = exec.setupTag || queue[0]?.setupTag || '';

    while (qtyToClose > 1e-8 && queue.length > 0) {
      const openLeg = queue[0];
      const fillQty = Math.min(openLeg.remainingQty, qtyToClose);
      const ratio = openLeg.quantity > 0 ? fillQty / openLeg.quantity : 1;

      weightedEntrySum += openLeg.price * fillQty;
      totalMatchedQty += fillQty;
      entryCommission += openLeg.commission * ratio;
      if (!setupTag && openLeg.setupTag) setupTag = openLeg.setupTag;

      matchedLegs.push({ ...openLeg, quantity: fillQty });

      openLeg.remainingQty -= fillQty;
      qtyToClose -= fillQty;

      if (openLeg.remainingQty <= 1e-8) {
        queue.shift();
      }
    }

    if (totalMatchedQty > 1e-8) {
      const side: 'LONG' | 'SHORT' =
        matchedLegs[0].side === 'BUY' ? 'LONG' : 'SHORT';
      const entryPrice = weightedEntrySum / totalMatchedQty;
      const exitPrice = exec.price;
      const closeRatio = exec.quantity > 0 ? totalMatchedQty / exec.quantity : 1;
      const exitComm = exec.commission * closeRatio;
      const exitSwap = exec.swap * closeRatio;
      const totalCommission = entryCommission + exitComm;

      const grossPnl =
        exec.realizedProfit !== undefined
          ? exec.realizedProfit * closeRatio
          : side === 'LONG'
            ? (exitPrice - entryPrice) * totalMatchedQty
            : (entryPrice - exitPrice) * totalMatchedQty;

      const netPnl = grossPnl + exitSwap - totalCommission;
      const notional = entryPrice * totalMatchedQty;
      const returnPct = notional > 0 ? (netPnl / notional) * 100 : 0;

      const durationSec = Math.max(
        0,
        Math.round(
          (new Date(exec.executedAt).getTime() - new Date(firstEntryTime).getTime()) / 1000
        )
      );

      completedTrades.push({
        symbol: exec.symbol,
        side,
        assetClass: exec.assetClass,
        entryTime: firstEntryTime,
        exitTime: exec.executedAt,
        holdDurationSeconds: durationSec,
        quantity: Number(totalMatchedQty.toFixed(4)),
        entryPrice: Number(entryPrice.toFixed(5)),
        exitPrice: Number(exitPrice.toFixed(5)),
        commission: Number(totalCommission.toFixed(2)),
        swap: Number(exitSwap.toFixed(2)),
        netPnl: Number(netPnl.toFixed(2)),
        returnPct: Number(returnPct.toFixed(4)),
        setupTag,
        entryLegsCount: matchedLegs.length,
        exitLegsCount: 1,
        executions: [
          ...matchedLegs,
          { ...exec, quantity: totalMatchedQty, commission: exitComm, swap: exitSwap },
        ],
      });
    }

    return qtyToClose;
  };

  if (hasExplicitDirections) {
    const directionalQueues: Record<
      string,
      {
        LONG: Array<NormalizedExecution & { remainingQty: number }>;
        SHORT: Array<NormalizedExecution & { remainingQty: number }>;
      }
    > = {};

    for (const exec of sorted) {
      if (!directionalQueues[exec.symbol]) {
        directionalQueues[exec.symbol] = { LONG: [], SHORT: [] };
      }
      const book = directionalQueues[exec.symbol];

      if (exec.direction === 'IN') {
        const targetSide: 'LONG' | 'SHORT' = exec.side === 'BUY' ? 'LONG' : 'SHORT';
        book[targetSide].push({ ...exec, remainingQty: exec.quantity });
      } else if (exec.direction === 'OUT') {
        const targetSide: 'LONG' | 'SHORT' = exec.side === 'SELL' ? 'LONG' : 'SHORT';
        const queue = book[targetSide];
        if (queue.length > 0) {
          closeFromQueue(queue, exec);
        }
      } else {
        // IN_OUT reversal
        const closingSide: 'LONG' | 'SHORT' = exec.side === 'SELL' ? 'LONG' : 'SHORT';
        const openingSide: 'LONG' | 'SHORT' = exec.side === 'BUY' ? 'LONG' : 'SHORT';
        const queue = book[closingSide];
        const openAvailable = queue.reduce((s, q) => s + q.remainingQty, 0);

        if (openAvailable > 1e-8) {
          const remainQty = closeFromQueue(queue, exec, openAvailable);
          if (remainQty > 1e-8) {
            const remainRatio = exec.quantity > 0 ? remainQty / exec.quantity : 0;
            book[openingSide].push({
              ...exec,
              direction: 'IN',
              quantity: remainQty,
              remainingQty: remainQty,
              commission: exec.commission * remainRatio,
              swap: 0,
              realizedProfit: undefined,
            });
          }
        } else {
          book[openingSide].push({ ...exec, direction: 'IN', remainingQty: exec.quantity });
        }
      }
    }

    return completedTrades.sort(
      (a, b) => new Date(a.exitTime).getTime() - new Date(b.exitTime).getTime()
    );
  }

  // Generic CSV (netting mode, no explicit IN/OUT column)
  const openQueues: Record<
    string,
    Array<NormalizedExecution & { remainingQty: number }>
  > = {};

  for (const exec of sorted) {
    if (!openQueues[exec.symbol]) openQueues[exec.symbol] = [];
    const queue = openQueues[exec.symbol];

    const isClosing = queue.length > 0 && queue[0].side !== exec.side;

    if (!isClosing) {
      queue.push({ ...exec, remainingQty: exec.quantity });
      continue;
    }

    const remainQty = closeFromQueue(queue, exec);
    if (remainQty > 1e-8) {
      const remainRatio = exec.quantity > 0 ? remainQty / exec.quantity : 0;
      queue.push({
        ...exec,
        quantity: remainQty,
        remainingQty: remainQty,
        commission: exec.commission * remainRatio,
        swap: 0,
        realizedProfit: undefined,
      });
    }
  }

  return completedTrades;
}

/* --- Helper Utilities --- */

function cleanNumber(val?: string): number {
  if (!val) return 0;
  // Removes spaces inside MT5 numbers like "3 862.97" or "- 3.47"
  const normalized = val.replace(/\s+/g, '').replace(/,/g, '');
  const num = parseFloat(normalized);
  return Number.isNaN(num) ? 0 : num;
}

function mt5TimeToIso(mt5Time: string): string {
  // Converts "2026.11.16 12:26:29" or "2026/11/16 12:26:29" -> "2026-11-16T12:26:29+02:00"
  const [datePart, timePart] = mt5Time.trim().split(/\s+/);
  if (!datePart || !timePart) return new Date().toISOString();
  return `${datePart.replace(/[./]/g, '-')}T${timePart}+02:00`;
}

function inferAssetClass(symbol: string): NormalizedExecution['assetClass'] {
  const s = symbol.toUpperCase();
  if (s.includes('XAU') || s.includes('XAG') || s.includes('OIL')) return 'COMMODITIES';
  if (s.includes('BTC') || s.includes('ETH') || s.includes('SOL')) return 'CRYPTO';
  if (/^[A-Z]{6}$/.test(s)) return 'FOREX';
  if (['ES', 'NQ', 'YM', 'RTY', 'CL', 'GC'].includes(s)) return 'FUTURES';
  return 'STOCK';
}

function splitCsvLine(line: string, delimiter = ','): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function stableHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Converts parsed RoundTripTrades into persisted ZellaDesk Trade records,
 * applying optional batch setup tag fallback when trade.setupTag is empty.
 */
export function convertRoundTripTradesToTrades(
  format: DetectedFormat,
  roundTripTrades: RoundTripTrade[],
  defaultSetupTag: string,
  playbooks: Playbook[]
): Trade[] {
  const broker =
    format === 'MT5_REPORT' ? 'MetaTrader 5' : 'Standard CSV';

  return roundTripTrades.map((rt, idx) => {
    const orderPart = rt.executions.map((e) => e.orderId).filter(Boolean).join(',');
    const fingerprint = `${rt.symbol}|${new Date(rt.entryTime).toISOString()}|${new Date(rt.exitTime).toISOString()}|${rt.quantity}|${rt.entryPrice}|${rt.exitPrice}|${orderPart}`;
    const tradeId = `trd_imp_${stableHash(fingerprint)}_${idx}`;

    const resolvedTag = (rt.setupTag || defaultSetupTag || '').trim();
    const setupTags = resolvedTag ? [resolvedTag] : [];
    const matchedPlaybook = resolvedTag
      ? playbooks.find((p) => p.name.toLowerCase() === resolvedTag.toLowerCase())
      : undefined;

    const status: TradeStatus =
      Math.abs(rt.netPnl) < 0.005 ? 'BREAKEVEN' : rt.netPnl > 0 ? 'WIN' : 'LOSS';

    const grossPnl = Number(
      (rt.netPnl + rt.commission - rt.swap).toFixed(2)
    );

    const initialRisk = Math.max(
      120,
      Number((Math.abs(rt.netPnl) * 0.55).toFixed(2))
    );
    const rMultiple = Number((rt.netPnl / initialRisk).toFixed(2));

    const executions: Execution[] = rt.executions.map((ex, exIdx) => ({
      id: `${tradeId}_ex_${exIdx + 1}_${stableHash(`${ex.executedAt}|${ex.price}|${ex.quantity}`)}`,
      tradeId,
      symbol: ex.symbol,
      side: ex.side,
      direction: ex.direction === 'IN_OUT' ? 'OUT' : ex.direction,
      quantity: ex.quantity,
      price: ex.price,
      commission: Number(ex.commission.toFixed(2)),
      swap: Number(ex.swap.toFixed(2)),
      orderId: ex.orderId,
      executedAt: ex.executedAt,
    }));

    return {
      id: tradeId,
      symbol: rt.symbol,
      assetClass: rt.assetClass as AssetClass,
      side: rt.side,
      status,
      openTime: rt.entryTime,
      closeTime: rt.exitTime,
      entryPrice: rt.entryPrice,
      exitPrice: rt.exitPrice,
      quantity: rt.quantity,
      commission: rt.commission,
      swap: rt.swap,
      grossPnl,
      netPnl: rt.netPnl,
      netRoi: Number(rt.returnPct.toFixed(2)),
      initialRisk,
      rMultiple,
      holdDurationSec: rt.holdDurationSeconds,
      playbookId: matchedPlaybook ? matchedPlaybook.id : null,
      setupTags,
      mistakeTags: [],
      rating: status === 'WIN' ? 4 : 3,
      broker,
      executions,
      journal: null,
    };
  });
}

export function generateSampleMt5Csv(): string {
  return [
    'Trade History Report',
    'Name:,Tickmill Pro Account',
    'Account:,8841209 (USD)',
    'Deals',
    'Time,Deal,Symbol,Type,Direction,Volume,Price,Order,Commission,Fee,Swap,Profit,Balance,Comment',
    '2026.11.17 09:14:10,50112,XAUUSD,buy,in,0.50,2634.40,99101,- 3.50,0.00,0.00,0.00,52 100.00,SMC Liquidity Sweep',
    '2026.11.17 10:42:55,50118,XAUUSD,sell,out,0.50,2648.80,99102,- 3.50,0.00,- 1.20,720.00,52 811.80,',
    '2026.11.18 08:31:04,50124,EURUSD,sell,in,1.00,1.07620,99115,- 3.50,0.00,0.00,0.00,52 808.30,',
    '2026.11.18 11:05:19,50131,EURUSD,buy,out,1.00,1.07280,99116,- 3.50,0.00,0.80,340.00,53 145.60,',
    '2026.11.18 14:20:00,50139,XAUUSD,buy,in,0.40,2651.20,99122,- 2.80,0.00,0.00,0.00,53 142.80,',
    '2026.11.18 15:10:45,50145,XAUUSD,sell,out,0.40,2644.70,99123,- 2.80,0.00,0.00,- 260.00,52 880.00,',
    'Balance: 52 880.00',
  ].join('\n');
}

export function generateSampleMartingaleMt5Csv(): string {
  return [
    'Trade History Report',
    'Name:,Martingale Grid Account',
    'Account:,8849901 (USD)',
    'Deals',
    'Time,Deal,Symbol,Type,Direction,Volume,Price,Order,Commission,Fee,Swap,Profit,Balance,Comment',
    '2026.11.19 08:05:00,60101,XAUUSD,buy,in,0.01,2648.00,88001,- 0.07,0.00,0.00,0.00,50 000.00,Martingale Basket',
    '2026.11.19 08:22:14,60102,XAUUSD,buy,in,0.02,2643.50,88002,- 0.14,0.00,0.00,0.00,49 999.79,Martingale Basket',
    '2026.11.19 08:47:30,60103,XAUUSD,buy,in,0.04,2639.00,88003,- 0.28,0.00,0.00,0.00,49 999.51,Martingale Basket',
    '2026.11.19 09:15:42,60104,XAUUSD,buy,in,0.08,2634.00,88004,- 0.56,0.00,0.00,0.00,49 998.95,Martingale Basket',
    '2026.11.19 09:41:10,60105,XAUUSD,buy,in,0.16,2629.50,88005,- 1.12,0.00,0.00,0.00,49 997.83,Martingale Basket',
    '2026.11.19 10:08:05,60106,XAUUSD,buy,in,0.32,2625.00,88006,- 2.24,0.00,0.00,0.00,49 995.59,Martingale Basket',
    '2026.11.19 10:36:18,60107,XAUUSD,sell,out,0.01,2634.50,88007,- 0.07,0.00,- 0.10,- 13.50,49 981.92,TP Basket',
    '2026.11.19 10:36:18,60108,XAUUSD,sell,out,0.02,2634.50,88008,- 0.14,0.00,- 0.20,- 18.00,49 963.58,TP Basket',
    '2026.11.19 10:36:19,60109,XAUUSD,sell,out,0.04,2634.50,88009,- 0.28,0.00,- 0.40,- 18.00,49 944.90,TP Basket',
    '2026.11.19 10:36:19,60110,XAUUSD,sell,out,0.08,2634.50,88010,- 0.56,0.00,- 0.80,4.00,49 947.54,TP Basket',
    '2026.11.19 10:36:20,60111,XAUUSD,sell,out,0.16,2634.50,88011,- 1.12,0.00,- 1.60,80.00,50 024.82,TP Basket',
    '2026.11.19 10:36:20,60112,XAUUSD,sell,out,0.32,2634.50,88012,- 2.24,0.00,- 3.20,304.00,50 323.38,TP Basket',
    'Balance: 50 323.38',
  ].join('\n');
}

export function generateSampleStandardCsv(): string {
  return [
    'symbol,side,quantity,price,commission,executed_at,asset_class,setup_tag',
    'NVDA,BUY,100,141.20,1.00,2026-11-18T09:42:00-05:00,STOCK,Opening Range Breakout',
    'NVDA,SELL,100,144.40,1.00,2026-11-18T10:24:00-05:00,STOCK,Opening Range Breakout',
    'TSLA,SELL,50,338.80,0.75,2026-11-18T11:10:00-05:00,STOCK,',
    'TSLA,BUY,50,333.90,0.75,2026-11-18T11:52:00-05:00,STOCK,',
  ].join('\n');
}
