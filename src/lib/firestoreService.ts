import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  Execution,
  JournalEntry,
  JournalMood,
  Playbook,
  Tag,
  Trade,
} from '../types/trading';
import { db, handleFirestoreError, OperationType } from './firebase';
import { buildSeedData, SEED_PLAYBOOKS, SEED_TAGS } from './seed';
import type { NormalizedExecution } from './tradeParser';

const BATCH_LIMIT = 400;
export const DEFAULT_STARTING_BALANCE = 50000;

export type TradeWithMeta = Trade & { isSample?: boolean };
export type DailyJournalWithMeta = JournalEntry & { isSample?: boolean };

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function clip(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function toIsoString(val: unknown, fallback = new Date().toISOString()): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.length > 0) {
    return val;
  }
  return fallback;
}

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

function sanitizeExecutions(executions: Execution[]): Execution[] {
  return executions.slice(0, 500).map((ex, idx) => ({
    id: sanitizeId(ex.id || `ex_${idx + 1}`, 'ex'),
    tradeId: sanitizeId(ex.tradeId || 'trd', 'trd'),
    symbol: clip(ex.symbol, 32),
    side: ex.side === 'SELL' ? 'SELL' : 'BUY',
    ...(ex.direction ? { direction: ex.direction } : {}),
    quantity: Number(ex.quantity) || 0,
    price: Number(ex.price) || 0,
    commission: Number(ex.commission) || 0,
    swap: Number(ex.swap ?? 0) || 0,
    ...(ex.orderId ? { orderId: clip(ex.orderId, 64) } : {}),
    executedAt: clip(ex.executedAt, 64),
  }));
}

function sanitizeTradeJournal(
  j: JournalEntry | null | undefined,
  tradeId: string,
  closeTime: string
): JournalEntry | null {
  if (!j) return null;
  const datePart = /^\d{4}-\d{2}-\d{2}$/.test(j.date)
    ? j.date
    : closeTime.slice(0, 10);
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? datePart : '2026-01-01';
  return {
    id: sanitizeId(j.id || `jrn_${tradeId}`, 'jrn'),
    tradeId,
    date: safeDate,
    preMarketPlan: clip(j.preMarketPlan, 10000),
    executionReview: clip(j.executionReview, 10000),
    psychologicalState: clip(j.psychologicalState, 10000),
    mood: j.mood || 'FOCUSED',
    screenshots: (j.screenshots || [])
      .filter((s) => typeof s === 'string' && s.length <= 250000)
      .slice(0, 5),
    checklistCompleted: (j.checklistCompleted || [])
      .map((c) => clip(c, 128))
      .filter(Boolean)
      .slice(0, 50),
    updatedAt: clip(j.updatedAt || new Date().toISOString(), 64),
  };
}

function buildTradeDoc(
  userId: string,
  t: Trade,
  safeId: string,
  isSample: boolean,
  isCreate: boolean
) {
  const safeTags = (arr: string[]) =>
    arr
      .map((s) => clip(s.trim(), 64))
      .filter(Boolean)
      .slice(0, 20);

  return {
    id: safeId,
    ownerId: userId,
    symbol: clip(t.symbol, 32) || 'UNKNOWN',
    assetClass: t.assetClass,
    side: t.side,
    status: t.status,
    openTime: clip(t.openTime, 64),
    closeTime: clip(t.closeTime, 64),
    entryPrice: Number(t.entryPrice) || 0,
    exitPrice: Number(t.exitPrice) || 0,
    quantity: Number(t.quantity) || 0,
    commission: Number(t.commission) || 0,
    swap: Number(t.swap ?? 0) || 0,
    grossPnl: Number(t.grossPnl) || 0,
    netPnl: Number(t.netPnl) || 0,
    netRoi: Number(t.netRoi) || 0,
    initialRisk: Number(t.initialRisk) || 0,
    rMultiple: Number(t.rMultiple) || 0,
    holdDurationSec: Number(t.holdDurationSec) || 0,
    playbookId: t.playbookId ? sanitizeId(t.playbookId, 'pb') : null,
    setupTags: safeTags(t.setupTags || []),
    mistakeTags: safeTags(t.mistakeTags || []),
    rating: Math.min(5, Math.max(0, Number(t.rating) || 0)),
    broker: clip(t.broker, 64) || 'Manual',
    isSample,
    executions: sanitizeExecutions(t.executions || []),
    journal: sanitizeTradeJournal(t.journal, safeId, t.closeTime),
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  };
}

async function commitInChunks(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  opType: OperationType,
  path: string
) {
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const chunk = ops.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const apply of chunk) {
      apply(batch);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, opType, path);
    }
  }
}

export async function ensureWorkspaceAndSeed(userId: string): Promise<void> {
  const userPath = `users/${userId}`;
  const userRef = doc(db, 'users', userId);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!snap.exists()) {
    try {
      await setDoc(userRef, {
        uid: userId,
        seeded: false,
        startingBalance: DEFAULT_STARTING_BALANCE,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  } else if (snap.data()?.seeded === true) {
    return;
  }

  // Seed initial sample dataset so first-time users immediately see Delta Zero populated
  const { trades, dailyJournals } = buildSeedData();
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const pb of SEED_PLAYBOOKS) {
    const pbId = sanitizeId(pb.id, 'pb');
    ops.push((batch) =>
      batch.set(doc(db, 'users', userId, 'playbooks', pbId), {
        id: pbId,
        ownerId: userId,
        name: clip(pb.name, 100),
        description: clip(pb.description, 1000),
        marketType: clip(pb.marketType, 80),
        timeframe: clip(pb.timeframe, 64),
        rules: pb.rules.slice(0, 50),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  for (const tag of SEED_TAGS) {
    const tagId = sanitizeId(tag.id, 'tag');
    ops.push((batch) =>
      batch.set(doc(db, 'users', userId, 'tags', tagId), {
        id: tagId,
        ownerId: userId,
        name: clip(tag.name, 64),
        type: tag.type,
        color: clip(tag.color, 32),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  for (const t of trades) {
    const safeId = sanitizeId(t.id, 'trd');
    ops.push((batch) =>
      batch.set(
        doc(db, 'users', userId, 'trades', safeId),
        buildTradeDoc(userId, t, safeId, true, true)
      )
    );
  }

  for (const dj of dailyJournals) {
    const djId = sanitizeId(dj.id, 'daily');
    ops.push((batch) =>
      batch.set(doc(db, 'users', userId, 'dailyJournals', djId), {
        id: djId,
        ownerId: userId,
        date: dj.date,
        preMarketPlan: clip(dj.preMarketPlan, 10000),
        executionReview: clip(dj.executionReview, 10000),
        psychologicalState: clip(dj.psychologicalState, 10000),
        mood: dj.mood,
        screenshots: [],
        checklistCompleted: [],
        isSample: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  await commitInChunks(ops, OperationType.WRITE, `users/${userId}`);

  try {
    await updateDoc(userRef, {
      seeded: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export function subscribeWorkspaceData(
  userId: string,
  callbacks: {
    onTrades: (trades: TradeWithMeta[]) => void;
    onPlaybooks: (playbooks: Playbook[]) => void;
    onTags: (tags: Tag[]) => void;
    onDailyJournals: (journals: DailyJournalWithMeta[]) => void;
    onStartingBalance?: (startingBalance: number) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const unsubs: Unsubscribe[] = [];

  const userPath = `users/${userId}`;
  unsubs.push(
    onSnapshot(
      doc(db, 'users', userId),
      (snapshot) => {
        if (!snapshot.exists()) return;
        const data = snapshot.data();
        const raw = Number(data?.startingBalance);
        const safeBalance =
          Number.isFinite(raw) && raw >= 0 && raw <= 1000000000
            ? raw
            : DEFAULT_STARTING_BALANCE;
        callbacks.onStartingBalance?.(safeBalance);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, userPath);
        } catch (err) {
          callbacks.onError(err as Error);
        }
      }
    )
  );

  const tradesPath = `users/${userId}/trades`;
  unsubs.push(
    onSnapshot(
      query(collection(db, tradesPath), where('ownerId', '==', userId)),
      (snapshot) => {
        const list: TradeWithMeta[] = snapshot.docs.map((d) => {
          const r = d.data();
          return {
            id: String(r.id || d.id),
            symbol: String(r.symbol),
            assetClass: r.assetClass as Trade['assetClass'],
            side: r.side as Trade['side'],
            status: r.status as Trade['status'],
            openTime: String(r.openTime),
            closeTime: String(r.closeTime),
            entryPrice: Number(r.entryPrice),
            exitPrice: Number(r.exitPrice),
            quantity: Number(r.quantity),
            commission: Number(r.commission),
            swap: r.swap !== undefined ? Number(r.swap) : 0,
            grossPnl: Number(r.grossPnl),
            netPnl: Number(r.netPnl),
            netRoi: Number(r.netRoi),
            initialRisk: Number(r.initialRisk),
            rMultiple: Number(r.rMultiple),
            holdDurationSec: Number(r.holdDurationSec),
            playbookId: r.playbookId ? String(r.playbookId) : null,
            setupTags: Array.isArray(r.setupTags) ? r.setupTags : [],
            mistakeTags: Array.isArray(r.mistakeTags) ? r.mistakeTags : [],
            rating: Number(r.rating ?? 0),
            broker: String(r.broker),
            isSample: Boolean(r.isSample),
            executions: Array.isArray(r.executions) ? r.executions : [],
            journal: r.journal ? (r.journal as JournalEntry) : null,
          };
        });
        list.sort(
          (a, b) => new Date(b.closeTime).getTime() - new Date(a.closeTime).getTime()
        );
        callbacks.onTrades(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, tradesPath);
        } catch (err) {
          callbacks.onError(err as Error);
        }
      }
    )
  );

  const playbooksPath = `users/${userId}/playbooks`;
  unsubs.push(
    onSnapshot(
      query(collection(db, playbooksPath), where('ownerId', '==', userId)),
      (snapshot) => {
        const list: Playbook[] = snapshot.docs.map((d) => {
          const r = d.data();
          return {
            id: String(r.id || d.id),
            name: String(r.name),
            description: String(r.description || ''),
            marketType: String(r.marketType),
            timeframe: String(r.timeframe),
            rules: Array.isArray(r.rules) ? r.rules : [],
            createdAt: toIsoString(r.createdAt),
          };
        });
        list.sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
        callbacks.onPlaybooks(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, playbooksPath);
        } catch (err) {
          callbacks.onError(err as Error);
        }
      }
    )
  );

  const tagsPath = `users/${userId}/tags`;
  unsubs.push(
    onSnapshot(
      query(collection(db, tagsPath), where('ownerId', '==', userId)),
      (snapshot) => {
        const list: Tag[] = snapshot.docs.map((d) => {
          const r = d.data();
          return {
            id: String(r.id || d.id),
            name: String(r.name),
            type: r.type as Tag['type'],
            color: String(r.color),
          };
        });
        list.sort((a, b) =>
          a.type === b.type
            ? a.name.localeCompare(b.name)
            : a.type.localeCompare(b.type)
        );
        callbacks.onTags(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, tagsPath);
        } catch (err) {
          callbacks.onError(err as Error);
        }
      }
    )
  );

  const journalsPath = `users/${userId}/dailyJournals`;
  unsubs.push(
    onSnapshot(
      query(collection(db, journalsPath), where('ownerId', '==', userId)),
      (snapshot) => {
        const list: DailyJournalWithMeta[] = snapshot.docs.map((d) => {
          const r = d.data();
          return {
            id: String(r.id || d.id),
            tradeId: null,
            date: String(r.date),
            preMarketPlan: String(r.preMarketPlan || ''),
            executionReview: String(r.executionReview || ''),
            psychologicalState: String(r.psychologicalState || ''),
            mood: (r.mood || 'FOCUSED') as JournalMood,
            screenshots: Array.isArray(r.screenshots) ? r.screenshots : [],
            checklistCompleted: Array.isArray(r.checklistCompleted)
              ? r.checklistCompleted
              : [],
            isSample: Boolean(r.isSample),
            updatedAt: toIsoString(r.updatedAt),
          };
        });
        list.sort((a, b) => b.date.localeCompare(a.date));
        callbacks.onDailyJournals(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, journalsPath);
        } catch (err) {
          callbacks.onError(err as Error);
        }
      }
    )
  );

  return () => {
    for (const unsub of unsubs) unsub();
  };
}

export async function importTradesToFirestore(
  userId: string,
  existingTrades: Trade[],
  existingTags: Tag[],
  payload: {
    trades: Trade[];
    rawExecutions: NormalizedExecution[];
    appliedSetupTag: string;
  }
): Promise<{
  importedCount: number;
  skippedDuplicates: number;
  rawExecutionsSaved: number;
}> {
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
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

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

    let safeTradeId = sanitizeId(t.id, `trd_${tIdx}`);
    if (existingTradeIds.has(safeTradeId)) {
      safeTradeId = sanitizeId(
        `${safeTradeId}_${Date.now().toString(36)}_${tIdx}`,
        'trd'
      );
    }
    existingTradeIds.add(safeTradeId);

    const docData = buildTradeDoc(userId, t, safeTradeId, false, true);
    ops.push((batch) =>
      batch.set(doc(db, 'users', userId, 'trades', safeTradeId), docData)
    );

    importedCount++;
    rawExecutionsSaved += t.executions.length;
  }

  // Create any new SETUP tags
  let tagIdx = 0;
  for (const tagName of newSetupTags) {
    const exists = existingTags.some(
      (tg) => tg.name === tagName && tg.type === 'SETUP'
    );
    if (!exists) {
      const tagId = sanitizeId(
        `tag_imp_${Date.now().toString(36)}_${tagIdx++}`,
        'tag'
      );
      ops.push((batch) =>
        batch.set(doc(db, 'users', userId, 'tags', tagId), {
          id: tagId,
          ownerId: userId,
          name: clip(tagName, 64),
          type: 'SETUP',
          color: '#6366F1',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
  }

  if (ops.length > 0) {
    await commitInChunks(ops, OperationType.CREATE, `users/${userId}/trades`);
  }

  return {
    importedCount,
    skippedDuplicates,
    rawExecutionsSaved:
      importedCount === 0 ? 0 : Math.max(rawExecutionsSaved, importedCount),
  };
}

export async function updateTradeInFirestore(
  userId: string,
  trade: Trade,
  payload: {
    playbookId?: string | null;
    setupTags?: string[];
    mistakeTags?: string[];
    rating?: number;
    journal?: {
      preMarketPlan: string;
      executionReview: string;
      psychologicalState: string;
      mood: JournalMood;
      screenshots: string[];
      checklistCompleted: string[];
    };
  }
): Promise<void> {
  const path = `users/${userId}/trades/${trade.id}`;
  const ref = doc(db, 'users', userId, 'trades', trade.id);

  const nextPlaybookId =
    payload.playbookId === undefined
      ? trade.playbookId
      : payload.playbookId
        ? sanitizeId(payload.playbookId, 'pb')
        : null;

  const nextSetupTags = (payload.setupTags ?? trade.setupTags)
    .map((s) => clip(s.trim(), 64))
    .filter(Boolean)
    .slice(0, 20);

  const nextMistakeTags = (payload.mistakeTags ?? trade.mistakeTags)
    .map((s) => clip(s.trim(), 64))
    .filter(Boolean)
    .slice(0, 20);

  const nextRating = Math.min(
    5,
    Math.max(0, Number(payload.rating ?? trade.rating) || 0)
  );

  const nextJournal = payload.journal
    ? sanitizeTradeJournal(
        {
          id: trade.journal?.id || `jrn_${trade.id}`,
          tradeId: trade.id,
          date: trade.journal?.date || trade.closeTime.slice(0, 10),
          preMarketPlan: payload.journal.preMarketPlan,
          executionReview: payload.journal.executionReview,
          psychologicalState: payload.journal.psychologicalState,
          mood: payload.journal.mood,
          screenshots: payload.journal.screenshots,
          checklistCompleted: payload.journal.checklistCompleted,
          updatedAt: new Date().toISOString(),
        },
        trade.id,
        trade.closeTime
      )
    : sanitizeTradeJournal(trade.journal, trade.id, trade.closeTime);

  try {
    await updateDoc(ref, {
      playbookId: nextPlaybookId,
      setupTags: nextSetupTags,
      mistakeTags: nextMistakeTags,
      rating: nextRating,
      journal: nextJournal,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function mergeTradesInFirestore(
  userId: string,
  allTrades: Trade[],
  tradeIds: string[]
): Promise<void> {
  const uniqueIds = Array.from(
    new Set(tradeIds.map((id) => id.trim()).filter(Boolean))
  );
  if (uniqueIds.length < 2) {
    throw new Error('Select at least 2 trades to merge.');
  }

  const selected = uniqueIds
    .map((id) => allTrades.find((t) => t.id === id))
    .filter((t): t is Trade => Boolean(t));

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
  const otherIds = chronological.slice(1).map((t) => t.id);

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

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', userId, 'trades', primary.id), {
    status,
    openTime: clip(openTime, 64),
    closeTime: clip(closeTime, 64),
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
    playbookId: playbookId ? sanitizeId(playbookId, 'pb') : null,
    setupTags: setupTags.map((s) => clip(s, 64)),
    mistakeTags: mistakeTags.map((s) => clip(s, 64)),
    rating: Math.min(5, Math.max(0, rating)),
    executions: sanitizeExecutions(combinedExecutions),
    journal: sanitizeTradeJournal(adoptedJournal, primary.id, closeTime),
    updatedAt: serverTimestamp(),
  });

  for (const otherId of otherIds) {
    batch.delete(doc(db, 'users', userId, 'trades', otherId));
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `users/${userId}/trades/${primary.id}`
    );
  }
}

export async function deleteTradeInFirestore(
  userId: string,
  tradeId: string
): Promise<void> {
  const path = `users/${userId}/trades/${tradeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'trades', tradeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearTradesInFirestore(
  userId: string,
  trades: TradeWithMeta[],
  dailyJournals: DailyJournalWithMeta[],
  scope: 'sample' | 'all'
): Promise<void> {
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const t of trades) {
    const isSampleTrade = Boolean(t.isSample) || /^trd_\d{3}$/.test(t.id);
    if (scope === 'all' || isSampleTrade) {
      ops.push((batch) => batch.delete(doc(db, 'users', userId, 'trades', t.id)));
    }
  }

  for (const dj of dailyJournals) {
    const isSampleJournal =
      Boolean(dj.isSample) || /^daily_2026-/.test(dj.id);
    if (scope === 'all' || isSampleJournal) {
      ops.push((batch) =>
        batch.delete(doc(db, 'users', userId, 'dailyJournals', dj.id))
      );
    }
  }

  if (ops.length > 0) {
    await commitInChunks(ops, OperationType.DELETE, `users/${userId}/trades`);
  }
}

export async function createTagInFirestore(
  userId: string,
  name: string,
  type: 'SETUP' | 'MISTAKE'
): Promise<void> {
  const tagId = sanitizeId(
    `tag_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    'tag'
  );
  const path = `users/${userId}/tags/${tagId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'tags', tagId), {
      id: tagId,
      ownerId: userId,
      name: clip(name.trim(), 64),
      type,
      color: type === 'SETUP' ? '#6366F1' : '#EF4444',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createPlaybookInFirestore(
  userId: string,
  pb: Omit<Playbook, 'id' | 'createdAt'>,
  existingTags: Tag[]
): Promise<void> {
  const pbId = sanitizeId(`pb_${Date.now().toString(36)}`, 'pb');
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  ops.push((batch) =>
    batch.set(doc(db, 'users', userId, 'playbooks', pbId), {
      id: pbId,
      ownerId: userId,
      name: clip(pb.name.trim(), 100),
      description: clip(pb.description.trim(), 1000),
      marketType: clip(pb.marketType.trim(), 80) || 'All Markets',
      timeframe: clip(pb.timeframe.trim(), 64) || '5m / 15m',
      rules: pb.rules.slice(0, 50),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  const hasTag = existingTags.some(
    (t) => t.name === pb.name.trim() && t.type === 'SETUP'
  );
  if (!hasTag) {
    const tagId = sanitizeId(`tag_pb_${Date.now().toString(36)}`, 'tag');
    ops.push((batch) =>
      batch.set(doc(db, 'users', userId, 'tags', tagId), {
        id: tagId,
        ownerId: userId,
        name: clip(pb.name.trim(), 64),
        type: 'SETUP',
        color: '#6366F1',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  await commitInChunks(
    ops,
    OperationType.CREATE,
    `users/${userId}/playbooks/${pbId}`
  );
}

export async function deletePlaybookInFirestore(
  userId: string,
  id: string
): Promise<void> {
  const path = `users/${userId}/playbooks/${id}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'playbooks', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertDailyJournalInFirestore(
  userId: string,
  date: string,
  existingJournals: DailyJournalWithMeta[],
  payload: {
    preMarketPlan: string;
    executionReview: string;
    psychologicalState: string;
    mood: JournalMood;
  }
): Promise<void> {
  const existing = existingJournals.find((j) => j.date === date);
  const docId = sanitizeId(existing?.id || `daily_${date}`, 'daily');
  const path = `users/${userId}/dailyJournals/${docId}`;
  const ref = doc(db, 'users', userId, 'dailyJournals', docId);

  try {
    if (existing) {
      await updateDoc(ref, {
        preMarketPlan: clip(payload.preMarketPlan, 10000),
        executionReview: clip(payload.executionReview, 10000),
        psychologicalState: clip(payload.psychologicalState, 10000),
        mood: payload.mood,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: docId,
        ownerId: userId,
        date,
        preMarketPlan: clip(payload.preMarketPlan, 10000),
        executionReview: clip(payload.executionReview, 10000),
        psychologicalState: clip(payload.psychologicalState, 10000),
        mood: payload.mood,
        screenshots: [],
        checklistCompleted: [],
        isSample: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existing ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function updateStartingBalanceInFirestore(
  userId: string,
  startingBalance: number
): Promise<void> {
  const safeBalance = Number(
    Math.min(1000000000, Math.max(0, Number(startingBalance) || 0)).toFixed(2)
  );
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      startingBalance: safeBalance,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
