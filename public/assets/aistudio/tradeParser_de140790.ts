export interface NormalizedExecution {
  symbol: string;
  side: 'BUY' | 'SELL';
  direction?: 'IN' | 'OUT';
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
  executions: NormalizedExecution[];
}

/**
 * Main Entry Point: Auto-detects format and returns normalized executions + paired round-trip trades.
 */
export function autoParseTradeFile(rawContent: string): {
  format: 'MT5_REPORT' | 'GENERIC_CSV';
  executions: NormalizedExecution[];
  trades: RoundTripTrade[];
} {
  const lines = rawContent.split(/\r?\n/).map((l) => l.trim());
  const isMt5 = lines.some(
    (l) =>
      l.startsWith('Trade History Report') ||
      l.startsWith('Time,Deal,Symbol,Type,Direction')
  );

  const executions = isMt5
    ? parseMt5Report(lines)
    : parseGenericCsv(lines);

  const trades = matchExecutionsToTrades(executions);

  return {
    format: isMt5 ? 'MT5_REPORT' : 'GENERIC_CSV',
    executions,
    trades,
  };
}

/**
 * Parses stacked MetaTrader 5 CSV reports (e.g., Tickmill, FTMO, IC Markets)
 */
function parseMt5Report(lines: string[]): NormalizedExecution[] {
  const dealsHeaderIdx = lines.findIndex((l) =>
    l.startsWith('Time,Deal,Symbol,Type,Direction')
  );
  if (dealsHeaderIdx === -1) {
    throw new Error('Could not locate the "Deals" section in the MT5 report.');
  }

  const headers = splitCsvLine(lines[dealsHeaderIdx]);
  const col = (name: string) => headers.indexOf(name);

  const executions: NormalizedExecution[] = [];

  for (let i = dealsHeaderIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    // Stop when reaching the next report section
    if (
      line.startsWith('Open Positions') ||
      line.startsWith('Working Orders') ||
      line.startsWith('Balance:')
    ) {
      break;
    }

    const cells = splitCsvLine(line);
    const type = (cells[col('Type')] || '').toLowerCase();
    if (type !== 'buy' && type !== 'sell') continue; // Skip 'balance', 'credit', etc.

    const symbol = (cells[col('Symbol')] || '').trim();
    const directionRaw = (cells[col('Direction')] || '').toLowerCase();
    const quantity = cleanNumber(cells[col('Volume')]);
    const price = cleanNumber(cells[col('Price')]);
    const commission =
      Math.abs(cleanNumber(cells[col('Commission')])) +
      Math.abs(cleanNumber(cells[col('Fee')]));
    const swap = cleanNumber(cells[col('Swap')]);
    const profit = cleanNumber(cells[col('Profit')]);
    const rawTime = (cells[col('Time')] || '').trim();
    const comment = (cells[col('Comment')] || '').trim();
    const orderId = (cells[col('Order')] || '').trim();

    executions.push({
      symbol,
      side: type.toUpperCase() as 'BUY' | 'SELL',
      direction: directionRaw === 'out' ? 'OUT' : 'IN',
      quantity,
      price,
      commission,
      swap,
      realizedProfit: directionRaw === 'out' ? profit : undefined,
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
function parseGenericCsv(lines: string[]): NormalizedExecution[] {
  const nonEmpty = lines.filter(Boolean);
  if (nonEmpty.length < 2) return [];

  const headers = splitCsvLine(nonEmpty[0]).map((h) => h.toLowerCase());
  const col = (name: string) => headers.indexOf(name);

  const executions: NormalizedExecution[] = [];

  for (let i = 1; i < nonEmpty.length; i++) {
    const cells = splitCsvLine(nonEmpty[i]);
    const side = (cells[col('side')] || '').toUpperCase();
    if (side !== 'BUY' && side !== 'SELL') continue;

    const symbol = (cells[col('symbol')] || '').trim();
    const assetRaw = (cells[col('asset_class')] || '').toUpperCase();

    executions.push({
      symbol,
      side: side as 'BUY' | 'SELL',
      quantity: cleanNumber(cells[col('quantity')]),
      price: cleanNumber(cells[col('price')]),
      commission: Math.abs(cleanNumber(cells[col('commission')])),
      swap: 0,
      executedAt: cells[col('executed_at')] || new Date().toISOString(),
      assetClass: (assetRaw as NormalizedExecution['assetClass']) || inferAssetClass(symbol),
      setupTag: (cells[col('setup_tag')] || '').trim(),
    });
  }

  return executions;
}

/**
 * FIFO Execution Matcher: Pairs open/close fills into round-trip trades.
 */
function matchExecutionsToTrades(executions: NormalizedExecution[]): RoundTripTrade[] {
  const sorted = [...executions].sort(
    (a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime()
  );

  // Queue open legs per symbol
  const openQueues: Record<
    string,
    Array<NormalizedExecution & { remainingQty: number }>
  > = {};
  const completedTrades: RoundTripTrade[] = [];

  for (const exec of sorted) {
    if (!openQueues[exec.symbol]) openQueues[exec.symbol] = [];
    const queue = openQueues[exec.symbol];

    // Determine if this execution closes an existing opposite-side position
    const isClosing =
      queue.length > 0 && queue[0].side !== exec.side;

    if (!isClosing) {
      queue.push({ ...exec, remainingQty: exec.quantity });
      continue;
    }

    let qtyToClose = exec.quantity;
    const matchedLegs: NormalizedExecution[] = [];
    let weightedEntrySum = 0;
    let totalMatchedQty = 0;
    let entryCommission = 0;
    let firstEntryTime = queue[0].executedAt;
    let setupTag = exec.setupTag || queue[0].setupTag || '';

    while (qtyToClose > 1e-8 && queue.length > 0) {
      const openLeg = queue[0];
      const fillQty = Math.min(openLeg.remainingQty, qtyToClose);
      const ratio = fillQty / openLeg.quantity;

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

    // If leftover quantity flipped the position to the opposite side, push remainder as new open
    if (qtyToClose > 1e-8) {
      queue.push({ ...exec, remainingQty: qtyToClose });
    }

    if (totalMatchedQty > 0) {
      const side: 'LONG' | 'SHORT' =
        matchedLegs[0].side === 'BUY' ? 'LONG' : 'SHORT';
      const entryPrice = weightedEntrySum / totalMatchedQty;
      const exitPrice = exec.price;
      const totalCommission = entryCommission + exec.commission;

      // Use broker-reported realizedProfit when available (e.g., MT5 Forex/Gold contract multipliers)
      const grossPnl =
        exec.realizedProfit !== undefined
          ? exec.realizedProfit
          : side === 'LONG'
          ? (exitPrice - entryPrice) * totalMatchedQty
          : (entryPrice - exitPrice) * totalMatchedQty;

      const netPnl = grossPnl + exec.swap - totalCommission;
      const notional = entryPrice * totalMatchedQty;
      const returnPct = notional > 0 ? (netPnl / notional) * 100 : 0;

      const durationSec = Math.max(
        0,
        Math.round(
          (new Date(exec.executedAt).getTime() -
            new Date(firstEntryTime).getTime()) /
            1000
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
        swap: Number(exec.swap.toFixed(2)),
        netPnl: Number(netPnl.toFixed(2)),
        returnPct: Number(returnPct.toFixed(4)),
        setupTag,
        executions: [...matchedLegs, exec],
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
  // Converts "2026.11.16 12:26:29" -> "2026-11-16T12:26:29+02:00"
  const [datePart, timePart] = mt5Time.split(' ');
  if (!datePart || !timePart) return new Date().toISOString();
  return `${datePart.replace(/\./g, '-')}T${timePart}+02:00`;
}

function inferAssetClass(symbol: string): NormalizedExecution['assetClass'] {
  const s = symbol.toUpperCase();
  if (s.includes('XAU') || s.includes('XAG') || s.includes('OIL')) return 'COMMODITIES';
  if (s.includes('BTC') || s.includes('ETH') || s.includes('SOL')) return 'CRYPTO';
  if (/^[A-Z]{6}$/.test(s)) return 'FOREX';
  if (['ES', 'NQ', 'YM', 'RTY', 'CL', 'GC'].includes(s)) return 'FUTURES';
  return 'STOCK';
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}