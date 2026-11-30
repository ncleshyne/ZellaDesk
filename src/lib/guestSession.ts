import type {
  JournalMood,
  Playbook,
  Tag,
  Trade,
} from '../types/trading';
import type { DailyJournalWithMeta, TradeWithMeta } from './firestoreService';
import { buildSeedData, SEED_PLAYBOOKS, SEED_TAGS } from './seed';
import type { NormalizedExecution } from './tradeParser';

function normalizeExecFingerprint(
  symbol: string,
  executedAt: string,
  quantity: number,
  price: number,
  orderId?: string | null
): string {
  const d = new Date(executedAt);
  const isoNorm = Number.isNaN(d.getTime()) ? executedAt.trim() : d.toISOString();
  const base = `${symbol.trim().toUpperCase()}|${isoNorm}|${Number(quantity).toFixed(6)}|${Number(price).toFixed(6)}`;
  return orderId && orderId.trim() ? `${base}|${orderId.trim()}` : base;
}

export function createGuestSeedState(): {
  trades: TradeWithMeta[];
  playbooks: Playbook[];
  tags: Tag[];
  dailyJournals: DailyJournalWithMeta[];
  startingBalance: number;
} {
  const { trades, dailyJournals } = buildSeedData();
  return {
    trades: trades.map((t) => ({ ...t, isSample: true })),
    playbooks: SEED_PLAYBOOKS.map((pb) => ({
      ...pb,
      rules: pb.rules.map((r) => ({ ...r })),
    })),
    tags: SEED_TAGS.map((tg) => ({ ...tg })),
    dailyJournals: dailyJournals.map((dj) => ({ ...dj, isSample: true })),
    startingBalance: 50000,
  };
}

export function importTradesInMemory(
  existingTrades: TradeWithMeta[],
  existingTags: Tag[],
  payload: {
    trades: Trade[];
    rawExecutions: NormalizedExecution[];
    appliedSetupTag: string;
  }
): {
  nextTrades: TradeWithMeta[];
  nextTags: Tag[];
  result: {
    importedCount: number;
    skippedDuplicates: number;
    rawExecutionsSaved: number;
  };
} {
  const existingExecCounts = new Map<string, number>();
  for (const t of existingTrades) {
    for (const ex of t.executions) {
      const fp = normalizeExecFingerprint(
        ex.symbol,
        ex.executedAt,
        ex.quantity,
        ex.price,
        ex.orderId
      );
      existingExecCounts.set(fp, (existingExecCounts.get(fp) ?? 0) + 1);
    }
  }

  const existingTradeIds = new Set<string>(existingTrades.map((t) => t.id));
  const batchExecSeen = new Map<string, number>();
  const addedTrades: TradeWithMeta[] = [];

  let importedCount = 0;
  let skippedDuplicates = 0;
  let rawExecutionsSaved = 0;

  const newSetupTags = new Set<string>();
  if (payload.appliedSetupTag?.trim()) {
    newSetupTags.add(payload.appliedSetupTag.trim());
  }

  for (let tIdx = 0; tIdx < payload.trades.length; tIdx++) {
    const t = payload.trades[tIdx];
    const execFingerprints = t.executions.map((ex) => {
      const fp = normalizeExecFingerprint(
        ex.symbol,
        ex.executedAt,
        ex.quantity,
        ex.price,
        ex.orderId
      );
      const seenIdx = (batchExecSeen.get(fp) ?? 0) + 1;
      batchExecSeen.set(fp, seenIdx);
      return { fp, seenIdx };
    });

    const allAlreadyImported =
      execFingerprints.length > 0 &&
      execFingerprints.every(
        ({ fp, seenIdx }) => seenIdx <= (existingExecCounts.get(fp) ?? 0)
      );

    if (allAlreadyImported) {
      skippedDuplicates++;
      continue;
    }

    for (const s of t.setupTags) {
      if (s.trim()) newSetupTags.add(s.trim());
    }

    let safeTradeId = t.id || `trd_guest_${tIdx}`;
    if (existingTradeIds.has(safeTradeId)) {
      safeTradeId = `${safeTradeId}_${Date.now().toString(36)}_${tIdx}`;
    }
    existingTradeIds.add(safeTradeId);

    addedTrades.push({
      ...t,
      id: safeTradeId,
      isSample: false,
      executions: t.executions.map((ex) => ({ ...ex, tradeId: safeTradeId })),
      journal: t.journal ? { ...t.journal, tradeId: safeTradeId } : null,
    });

    importedCount++;
    rawExecutionsSaved += t.executions.length;
  }

  const addedTags: Tag[] = [];
  let tagIdx = 0;
  for (const tagName of newSetupTags) {
    const exists = existingTags.some(
      (tg) => tg.name === tagName && tg.type === 'SETUP'
    );
    if (!exists) {
      addedTags.push({
        id: `tag_imp_${Date.now().toString(36)}_${tagIdx++}`,
        name: tagName.slice(0, 64),
        type: 'SETUP',
        color: '#6366F1',
      });
    }
  }

  const nextTrades = [...addedTrades, ...existingTrades].sort(
    (a, b) => new Date(b.closeTime).getTime() - new Date(a.closeTime).getTime()
  );

  const nextTags = [...existingTags, ...addedTags].sort((a, b) =>
    a.type === b.type
      ? a.name.localeCompare(b.name)
      : a.type.localeCompare(b.type)
  );

  return {
    nextTrades,
    nextTags,
    result: {
      importedCount,
      skippedDuplicates,
      rawExecutionsSaved:
        importedCount === 0 ? 0 : Math.max(rawExecutionsSaved, importedCount),
    },
  };
}

export function mergeTradesInMemory(
  allTrades: TradeWithMeta[],
  tradeIds: string[]
): TradeWithMeta[] {
  const uniqueIds = Array.from(
    new Set(tradeIds.map((id) => id.trim()).filter(Boolean))
  );
  if (uniqueIds.length < 2) {
    throw new Error('Select at least 2 trades to merge.');
  }

  const selected = uniqueIds
    .map((id) => allTrades.find((t) => t.id === id))
    .filter((t): t is TradeWithMeta => Boolean(t));

  if (selected.length !== uniqueIds.length) {
    throw new Error('One or more selected trades could not be found.');
  }

  const baseSymbol = selected[0].symbol.toUpperCase();
  const baseSide = selected[0].side;
  const mismatch = selected.some(
    (t) => t.symbol.toUpperCase() !== baseSymbol || t.side !== baseSide
  );
  if (mismatch) {
    throw new Error(
      'Selected trades must share the same symbol and side (LONG/SHORT) to merge.'
    );
  }

  const chronological = [...selected].sort(
    (a, b) => new Date(a.openTime).getTime() - new Date(b.openTime).getTime()
  );
  const primary = chronological[0];
  const otherIdSet = new Set(chronological.slice(1).map((t) => t.id));

  const combinedExecutions = chronological
    .flatMap((t) => t.executions)
    .sort(
      (a, b) =>
        new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime()
    )
    .slice(0, 500)
    .map((ex) => ({ ...ex, tradeId: primary.id }));

  let entryQty = 0;
  let entryNotional = 0;
  let exitQty = 0;
  let exitNotional = 0;

  for (const ex of combinedExecutions) {
    const isEntry =
      ex.direction === 'IN' ||
      (!ex.direction &&
        ((baseSide === 'LONG' && ex.side === 'BUY') ||
          (baseSide === 'SHORT' && ex.side === 'SELL')));
    if (isEntry) {
      entryQty += ex.quantity;
      entryNotional += ex.price * ex.quantity;
    } else {
      exitQty += ex.quantity;
      exitNotional += ex.price * ex.quantity;
    }
  }

  const totalQty =
    entryQty > 1e-8
      ? Number(entryQty.toFixed(4))
      : Number(chronological.reduce((s, t) => s + t.quantity, 0).toFixed(4));

  const fallbackInNotional = chronological.reduce(
    (s, t) => s + t.entryPrice * t.quantity,
    0
  );
  const fallbackOutNotional = chronological.reduce(
    (s, t) => s + t.exitPrice * t.quantity,
    0
  );
  const fallbackQty = chronological.reduce((s, t) => s + t.quantity, 0);

  const entryPrice =
    entryQty > 1e-8
      ? Number((entryNotional / entryQty).toFixed(5))
      : fallbackQty > 1e-8
        ? Number((fallbackInNotional / fallbackQty).toFixed(5))
        : primary.entryPrice;

  const exitPrice =
    exitQty > 1e-8
      ? Number((exitNotional / exitQty).toFixed(5))
      : fallbackQty > 1e-8
        ? Number((fallbackOutNotional / fallbackQty).toFixed(5))
        : primary.exitPrice;

  const openTime =
    combinedExecutions.length > 0
      ? combinedExecutions[0].executedAt
      : chronological[0].openTime;

  const closeTime = chronological.reduce(
    (latest, t) =>
      new Date(t.closeTime).getTime() > new Date(latest).getTime()
        ? t.closeTime
        : latest,
    chronological[0].closeTime
  );

  const holdDurationSec = Math.max(
    0,
    Math.round(
      (new Date(closeTime).getTime() - new Date(openTime).getTime()) / 1000
    )
  );

  const commission = Number(
    chronological.reduce((s, t) => s + t.commission, 0).toFixed(2)
  );
  const swap = Number(
    chronological.reduce((s, t) => s + (t.swap ?? 0), 0).toFixed(2)
  );
  const grossPnl = Number(
    chronological.reduce((s, t) => s + t.grossPnl, 0).toFixed(2)
  );
  const netPnl = Number(
    chronological.reduce((s, t) => s + t.netPnl, 0).toFixed(2)
  );
  const notional = entryPrice * totalQty;
  const netRoi =
    notional > 0 ? Number(((netPnl / notional) * 100).toFixed(2)) : 0;

  const initialRiskSum = Number(
    chronological.reduce((s, t) => s + t.initialRisk, 0).toFixed(2)
  );
  const initialRisk =
    initialRiskSum > 0
      ? initialRiskSum
      : Math.max(120, Number((Math.abs(netPnl) * 0.55).toFixed(2)));
  const rMultiple =
    initialRisk > 0 ? Number((netPnl / initialRisk).toFixed(2)) : 0;
  const status: Trade['status'] =
    Math.abs(netPnl) < 0.005 ? 'BREAKEVEN' : netPnl > 0 ? 'WIN' : 'LOSS';

  const setupTags = Array.from(
    new Set(chronological.flatMap((t) => t.setupTags).filter((s) => s.trim()))
  ).slice(0, 20);
  const mistakeTags = Array.from(
    new Set(chronological.flatMap((t) => t.mistakeTags).filter((s) => s.trim()))
  ).slice(0, 20);
  const playbookId =
    chronological.find((t) => t.playbookId)?.playbookId ?? null;
  const rating = Math.round(
    chronological.reduce((s, t) => s + t.rating, 0) / chronological.length
  );
  const adoptedJournal =
    primary.journal ?? chronological.find((t) => t.journal)?.journal ?? null;

  const mergedTrade: TradeWithMeta = {
    ...primary,
    status,
    openTime,
    closeTime,
    entryPrice,
    exitPrice,
    quantity: totalQty,
    commission,
    swap,
    grossPnl,
    netPnl,
    netRoi,
    initialRisk,
    rMultiple,
    holdDurationSec,
    playbookId,
    setupTags,
    mistakeTags,
    rating: Math.min(5, Math.max(0, rating)),
    executions: combinedExecutions,
    journal: adoptedJournal
      ? {
          ...adoptedJournal,
          tradeId: primary.id,
          updatedAt: new Date().toISOString(),
        }
      : null,
  };

  return allTrades
    .filter((t) => !otherIdSet.has(t.id))
    .map((t) => (t.id === primary.id ? mergedTrade : t))
    .sort(
      (a, b) => new Date(b.closeTime).getTime() - new Date(a.closeTime).getTime()
    );
}

export function upsertDailyJournalInMemory(
  existingJournals: DailyJournalWithMeta[],
  date: string,
  payload: {
    preMarketPlan: string;
    executionReview: string;
    psychologicalState: string;
    mood: JournalMood;
  }
): DailyJournalWithMeta[] {
  const existing = existingJournals.find((j) => j.date === date);
  if (existing) {
    return existingJournals.map((j) =>
      j.date === date
        ? {
            ...j,
            preMarketPlan: payload.preMarketPlan,
            executionReview: payload.executionReview,
            psychologicalState: payload.psychologicalState,
            mood: payload.mood,
            updatedAt: new Date().toISOString(),
          }
        : j
    );
  }
  const created: DailyJournalWithMeta = {
    id: `daily_${date}`,
    tradeId: null,
    date,
    preMarketPlan: payload.preMarketPlan,
    executionReview: payload.executionReview,
    psychologicalState: payload.psychologicalState,
    mood: payload.mood,
    screenshots: [],
    checklistCompleted: [],
    isSample: false,
    updatedAt: new Date().toISOString(),
  };
  return [created, ...existingJournals].sort((a, b) =>
    b.date.localeCompare(a.date)
  );
}
