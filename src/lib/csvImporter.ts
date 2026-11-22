import type {
  AssetClass,
  Execution,
  RawExecutionFill,
  Trade,
  TradeSide,
  TradeStatus,
} from '../types/trading';
import { getContractMultiplier } from './utils';

export type BrokerFormat =
  | 'AUTO'
  | 'GENERIC'
  | 'THINKORSWIM'
  | 'INTERACTIVE_BROKERS'
  | 'NINJATRADER'
  | 'METATRADER';

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function inferAssetClass(symbol: string, explicit?: string): AssetClass {
  if (explicit) {
    const up = explicit.toUpperCase();
    if (up.includes('OPT')) return 'OPTIONS';
    if (up.includes('FUT')) return 'FUTURES';
    if (up.includes('FOREX') || up.includes('FX')) return 'FOREX';
    if (up.includes('STOCK') || up.includes('EQ')) return 'STOCK';
  }
  const s = symbol.toUpperCase();
  if (s.includes('/') || /^(EUR|GBP|USD|JPY|AUD|CAD|CHF){2}$/.test(s)) return 'FOREX';
  if (/^(ES|NQ|MES|MNQ|CL|GC|YM|RTY)([FGHJKMNQUVXZ]\d{1,2})?$/.test(s)) return 'FUTURES';
  if (/\d{6}[CP]\d+/.test(s) || s.includes(' CALL') || s.includes(' PUT')) return 'OPTIONS';
  return 'STOCK';
}

function normalizeSymbol(raw: string): string {
  const clean = raw.trim().toUpperCase();
  if (/^[A-Z]{6}$/.test(clean) && (clean.startsWith('EUR') || clean.startsWith('GBP') || clean.startsWith('USD'))) {
    return `${clean.slice(0, 3)}/${clean.slice(3)}`;
  }
  return clean;
}

function parseTimestamp(raw: string): string {
  const trimmed = raw.trim().replace(/\./g, '-');
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return new Date().toISOString();
}

function detectFormat(headers: string[]): Exclude<BrokerFormat, 'AUTO'> {
  const joined = headers.map((h) => h.toLowerCase()).join('|');
  if (joined.includes('exec time') && joined.includes('pos effect')) return 'THINKORSWIM';
  if (joined.includes('t. price') || joined.includes('comm/fee') || joined.includes('buy/sell')) {
    return 'INTERACTIVE_BROKERS';
  }
  if (joined.includes('instrument') && joined.includes('action') && joined.includes('time')) {
    return 'NINJATRADER';
  }
  if (joined.includes('volume') && joined.includes('type') && joined.includes('profit')) {
    return 'METATRADER';
  }
  return 'GENERIC';
}

export function parseBrokerCsv(csvText: string, format: BrokerFormat = 'AUTO'): {
  detectedFormat: Exclude<BrokerFormat, 'AUTO'>;
  fills: RawExecutionFill[];
  errors: string[];
} {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return { detectedFormat: 'GENERIC', fills: [], errors: ['CSV must contain a header row and at least one execution row.'] };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const detectedFormat = format === 'AUTO' ? detectFormat(headers) : format;
  const colIndex = (candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const fills: RawExecutionFill[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 4) continue;

    try {
      if (detectedFormat === 'THINKORSWIM') {
        const execTime = cols[colIndex(['exec time', 'time'])] || '';
        const sideRaw = (cols[colIndex(['side'])] || '').toUpperCase();
        const qtyRaw = Math.abs(parseFloat((cols[colIndex(['qty', 'quantity'])] || '0').replace(/[+,]/g, '')));
        const symbol = normalizeSymbol(cols[colIndex(['symbol'])] || '');
        const price = parseFloat((cols[colIndex(['price', 'net price'])] || '0').replace(/[$,]/g, ''));
        const typeRaw = cols[colIndex(['type'])] || '';
        if (!symbol || !qtyRaw || !price) continue;
        const side = sideRaw.includes('SELL') ? 'SELL' : 'BUY';
        fills.push({
          symbol,
          assetClass: inferAssetClass(symbol, typeRaw),
          side,
          quantity: qtyRaw,
          price,
          commission: qtyRaw * 0.65,
          executedAt: parseTimestamp(execTime),
          broker: 'Thinkorswim',
        });
      } else if (detectedFormat === 'INTERACTIVE_BROKERS') {
        const symbol = normalizeSymbol(cols[colIndex(['symbol'])] || '');
        const dt = cols[colIndex(['date/time', 'datetime', 'time'])] || '';
        const qtyRaw = parseFloat((cols[colIndex(['quantity', 'qty'])] || '0').replace(/,/g, ''));
        const price = parseFloat((cols[colIndex(['t. price', 'price'])] || '0').replace(/[$,]/g, ''));
        const comm = Math.abs(parseFloat((cols[colIndex(['comm/fee', 'commission'])] || '0').replace(/[$,]/g, '')));
        const sideCol = colIndex(['buy/sell', 'side']);
        const sideStr = sideCol >= 0 ? cols[sideCol].toUpperCase() : qtyRaw < 0 ? 'SELL' : 'BUY';
        if (!symbol || !qtyRaw || !price) continue;
        fills.push({
          symbol,
          assetClass: inferAssetClass(symbol),
          side: sideStr.includes('SELL') || sideStr === 'SLD' ? 'SELL' : 'BUY',
          quantity: Math.abs(qtyRaw),
          price,
          commission: comm || 1.0,
          executedAt: parseTimestamp(dt),
          broker: 'Interactive Brokers',
        });
      } else if (detectedFormat === 'NINJATRADER') {
        const symbol = normalizeSymbol((cols[colIndex(['instrument', 'symbol'])] || '').split(' ')[0]);
        const action = (cols[colIndex(['action', 'market pos.'])] || '').toUpperCase();
        const qty = Math.abs(parseFloat(cols[colIndex(['quantity', 'qty'])] || '0'));
        const price = parseFloat((cols[colIndex(['price'])] || '0').replace(/[$,]/g, ''));
        const time = cols[colIndex(['time'])] || '';
        const comm = Math.abs(parseFloat((cols[colIndex(['commission'])] || '0').replace(/[$,]/g, ''))) || qty * 2.1;
        if (!symbol || !qty || !price) continue;
        fills.push({
          symbol,
          assetClass: inferAssetClass(symbol, 'FUTURES'),
          side: action.includes('SELL') || action.includes('SHORT') ? 'SELL' : 'BUY',
          quantity: qty,
          price,
          commission: comm,
          executedAt: parseTimestamp(time),
          broker: 'NinjaTrader',
        });
      } else if (detectedFormat === 'METATRADER') {
        const time = cols[colIndex(['time'])] || '';
        const typeRaw = (cols[colIndex(['type'])] || '').toUpperCase();
        const vol = Math.abs(parseFloat(cols[colIndex(['volume', 'lots'])] || '0'));
        const symbol = normalizeSymbol(cols[colIndex(['symbol'])] || '');
        const price = parseFloat(cols[colIndex(['price'])] || '0');
        const comm = Math.abs(parseFloat(cols[colIndex(['commission'])] || '0')) || vol * 3.5;
        if (!symbol || !vol || !price) continue;
        fills.push({
          symbol,
          assetClass: inferAssetClass(symbol, 'FOREX'),
          side: typeRaw.includes('SELL') ? 'SELL' : 'BUY',
          quantity: vol,
          price,
          commission: comm,
          executedAt: parseTimestamp(time),
          broker: 'MetaTrader 5',
        });
      } else {
        // GENERIC
        const symIdx = colIndex(['symbol', 'ticker']);
        const sideIdx = colIndex(['side', 'action', 'direction']);
        const qtyIdx = colIndex(['quantity', 'qty', 'shares', 'contracts', 'volume']);
        const priceIdx = colIndex(['price', 'fill_price', 'exec_price']);
        const commIdx = colIndex(['commission', 'fee', 'comm']);
        const timeIdx = colIndex(['executed_at', 'time', 'date', 'timestamp']);
        const assetIdx = colIndex(['asset_class', 'asset', 'type']);
        const setupIdx = colIndex(['setup_tag', 'setup', 'playbook']);

        const symbol = normalizeSymbol(cols[symIdx] || '');
        const sideStr = (cols[sideIdx] || '').toUpperCase();
        const qty = Math.abs(parseFloat((cols[qtyIdx] || '0').replace(/,/g, '')));
        const price = parseFloat((cols[priceIdx] || '0').replace(/[$,]/g, ''));
        const comm = commIdx >= 0 ? Math.abs(parseFloat((cols[commIdx] || '0').replace(/[$,]/g, ''))) || 0 : 0;
        const executedAt = parseTimestamp(cols[timeIdx] || '');
        const assetClass = inferAssetClass(symbol, assetIdx >= 0 ? cols[assetIdx] : undefined);
        const setupTag = setupIdx >= 0 ? cols[setupIdx] : undefined;

        if (!symbol || !qty || !price) continue;
        fills.push({
          symbol,
          assetClass,
          side: sideStr.includes('SELL') || sideStr === 'SHORT' ? 'SELL' : 'BUY',
          quantity: qty,
          price,
          commission: comm,
          executedAt,
          broker: 'CSV Import',
          setupTag: setupTag || undefined,
        });
      }
    } catch {
      errors.push(`Skipped malformed row ${i + 1}`);
    }
  }

  return { detectedFormat, fills, errors };
}

/**
 * Execution Grouping Engine:
 * Groups chronological buy/sell fills per symbol into completed round-trip trades.
 * Handles scale-ins, partial scale-outs, and position flips cleanly.
 */
export function groupExecutionsIntoTrades(fills: RawExecutionFill[]): Trade[] {
  const bySymbol = new Map<string, RawExecutionFill[]>();
  for (const fill of fills) {
    const list = bySymbol.get(fill.symbol) ?? [];
    list.push(fill);
    bySymbol.set(fill.symbol, list);
  }

  const trades: Trade[] = [];
  let seq = 1;

  for (const [symbol, symbolFills] of bySymbol.entries()) {
    const sorted = [...symbolFills].sort(
      (a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime()
    );

    let netPos = 0;
    let activeFills: RawExecutionFill[] = [];
    let currentSide: TradeSide | null = null;

    const finalizeTrade = (groupFills: RawExecutionFill[], side: TradeSide) => {
      if (groupFills.length < 2) return;
      const openFills = groupFills.filter((f) =>
        side === 'LONG' ? f.side === 'BUY' : f.side === 'SELL'
      );
      const closeFills = groupFills.filter((f) =>
        side === 'LONG' ? f.side === 'SELL' : f.side === 'BUY'
      );

      const totalOpenQty = openFills.reduce((acc, f) => acc + f.quantity, 0);
      const totalCloseQty = closeFills.reduce((acc, f) => acc + f.quantity, 0);
      const matchedQty = Math.min(totalOpenQty, totalCloseQty);
      if (matchedQty <= 0) return;

      const entryPrice =
        openFills.reduce((acc, f) => acc + f.price * f.quantity, 0) / totalOpenQty;
      const exitPrice =
        closeFills.reduce((acc, f) => acc + f.price * f.quantity, 0) / totalCloseQty;

      const assetClass = groupFills[0].assetClass;
      const multiplier = getContractMultiplier(symbol, assetClass);
      const priceDiff = side === 'LONG' ? exitPrice - entryPrice : entryPrice - exitPrice;
      const grossPnl = priceDiff * matchedQty * multiplier;
      const totalComm = groupFills.reduce((acc, f) => acc + f.commission, 0);
      const netPnl = Number((grossPnl - totalComm).toFixed(2));

      const capitalBasis =
        assetClass === 'FUTURES'
          ? matchedQty * 2500
          : assetClass === 'FOREX'
            ? matchedQty * 2000
            : entryPrice * matchedQty * multiplier;
      const netRoi = capitalBasis > 0 ? Number(((netPnl / capitalBasis) * 100).toFixed(2)) : 0;

      const openTime = groupFills[0].executedAt;
      const closeTime = groupFills[groupFills.length - 1].executedAt;
      const holdDurationSec = Math.max(
        60,
        Math.round((new Date(closeTime).getTime() - new Date(openTime).getTime()) / 1000)
      );

      // Estimate sensible 1R initial risk (~0.45% of notional or at least $150)
      const initialRisk = Math.max(
        150,
        Number(
          (
            (assetClass === 'FUTURES' || assetClass === 'FOREX'
              ? matchedQty * 300
              : entryPrice * matchedQty * multiplier * 0.0065)
          ).toFixed(2)
        )
      );
      const rMultiple = Number((netPnl / initialRisk).toFixed(2));
      const status: TradeStatus =
        Math.abs(netPnl) < 5 ? 'BREAKEVEN' : netPnl > 0 ? 'WIN' : 'LOSS';

      const tradeId = `trd_imp_${Date.now()}_${seq++}`;
      const executions: Execution[] = groupFills.map((f, idx) => ({
        id: `${tradeId}_ex_${idx + 1}`,
        tradeId,
        symbol,
        side: f.side,
        quantity: f.quantity,
        price: f.price,
        commission: Number(f.commission.toFixed(2)),
        executedAt: f.executedAt,
      }));

      const setupTags = Array.from(
        new Set(groupFills.map((f) => f.setupTag).filter((t): t is string => Boolean(t)))
      );

      trades.push({
        id: tradeId,
        symbol,
        assetClass,
        side,
        status,
        openTime,
        closeTime,
        entryPrice: Number(entryPrice.toFixed(assetClass === 'FOREX' ? 4 : 2)),
        exitPrice: Number(exitPrice.toFixed(assetClass === 'FOREX' ? 4 : 2)),
        quantity: Number(matchedQty.toFixed(2)),
        commission: Number(totalComm.toFixed(2)),
        grossPnl: Number(grossPnl.toFixed(2)),
        netPnl,
        netRoi,
        initialRisk,
        rMultiple,
        holdDurationSec,
        playbookId: null,
        setupTags: setupTags.length > 0 ? setupTags : ['Imported Setup'],
        mistakeTags: [],
        rating: status === 'WIN' ? 4 : 3,
        broker: groupFills[0].broker,
        executions,
        journal: null,
      });
    };

    for (const fill of sorted) {
      const signedQty = fill.side === 'BUY' ? fill.quantity : -fill.quantity;

      if (netPos === 0) {
        currentSide = signedQty > 0 ? 'LONG' : 'SHORT';
        netPos = signedQty;
        activeFills = [fill];
      } else {
        const prevSign = Math.sign(netPos);
        const nextPos = Number((netPos + signedQty).toFixed(6));

        if (nextPos === 0) {
          activeFills.push(fill);
          if (currentSide) finalizeTrade(activeFills, currentSide);
          netPos = 0;
          activeFills = [];
          currentSide = null;
        } else if (Math.sign(nextPos) !== prevSign) {
          // Position flipped: split fill into closing portion and new opening portion
          const closeQty = Math.abs(netPos);
          const openQty = Math.abs(nextPos);
          const ratioClose = closeQty / fill.quantity;

          activeFills.push({
            ...fill,
            quantity: closeQty,
            commission: fill.commission * ratioClose,
          });
          if (currentSide) finalizeTrade(activeFills, currentSide);

          currentSide = nextPos > 0 ? 'LONG' : 'SHORT';
          netPos = nextPos;
          activeFills = [
            {
              ...fill,
              quantity: openQty,
              commission: fill.commission * (1 - ratioClose),
            },
          ];
        } else {
          netPos = nextPos;
          activeFills.push(fill);
        }
      }
    }
  }

  return trades.sort(
    (a, b) => new Date(b.closeTime).getTime() - new Date(a.closeTime).getTime()
  );
}

export function generateSampleBrokerCsv(): string {
  const rows = [
    'symbol,side,quantity,price,commission,executed_at,asset_class,setup_tag',
    'NVDA,BUY,100,141.20,1.00,2026-11-19T09:42:00-05:00,STOCK,Opening Range Breakout',
    'NVDA,BUY,50,141.85,0.50,2026-11-19T09:54:00-05:00,STOCK,Opening Range Breakout',
    'NVDA,SELL,100,143.90,1.00,2026-11-19T10:18:00-05:00,STOCK,Opening Range Breakout',
    'NVDA,SELL,50,144.60,0.50,2026-11-19T10:34:00-05:00,STOCK,Opening Range Breakout',
    'TSLA,SELL,80,338.50,0.80,2026-11-19T11:05:00-05:00,STOCK,VWAP Reclaim',
    'TSLA,BUY,80,334.20,0.80,2026-11-19T11:47:00-05:00,STOCK,VWAP Reclaim',
    'ES,BUY,2,5962.50,4.20,2026-11-18T10:12:00-05:00,FUTURES,Liquidity Sweep',
    'ES,SELL,2,5971.25,4.20,2026-11-18T10:56:00-05:00,FUTURES,Liquidity Sweep',
    'AAPL,BUY,150,228.40,1.20,2026-11-18T13:15:00-05:00,STOCK,Momentum Pullback',
    'AAPL,SELL,150,227.35,1.20,2026-11-18T13:38:00-05:00,STOCK,Momentum Pullback',
  ];
  return rows.join('\n');
}
