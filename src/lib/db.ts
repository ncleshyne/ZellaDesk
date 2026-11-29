import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type {
  Execution,
  JournalEntry,
  Playbook,
  Tag,
  Trade,
} from '../types/trading';
import { buildSeedData, SEED_PLAYBOOKS, SEED_TAGS } from './seed';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'zelladesk.db');

let dbInstance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (dbInstance) return dbInstance;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS playbooks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      market_type TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      rules_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      color TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trades (
      id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL,
      asset_class TEXT NOT NULL,
      side TEXT NOT NULL,
      status TEXT NOT NULL,
      open_time TEXT NOT NULL,
      close_time TEXT NOT NULL,
      entry_price REAL NOT NULL,
      exit_price REAL NOT NULL,
      quantity REAL NOT NULL,
      commission REAL NOT NULL,
      gross_pnl REAL NOT NULL,
      net_pnl REAL NOT NULL,
      net_roi REAL NOT NULL,
      initial_risk REAL NOT NULL,
      r_multiple REAL NOT NULL,
      hold_duration_sec INTEGER NOT NULL,
      playbook_id TEXT,
      setup_tags_json TEXT NOT NULL,
      mistake_tags_json TEXT NOT NULL,
      rating INTEGER NOT NULL DEFAULT 3,
      broker TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS executions (
      id TEXT PRIMARY KEY,
      trade_id TEXT NOT NULL,
      symbol TEXT NOT NULL,
      side TEXT NOT NULL,
      direction TEXT,
      quantity REAL NOT NULL,
      price REAL NOT NULL,
      commission REAL NOT NULL,
      swap REAL NOT NULL DEFAULT 0,
      order_id TEXT,
      executed_at TEXT NOT NULL,
      FOREIGN KEY (trade_id) REFERENCES trades(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS raw_executions (
      id TEXT PRIMARY KEY,
      dedup_key TEXT UNIQUE,
      symbol TEXT NOT NULL,
      side TEXT NOT NULL,
      direction TEXT,
      quantity REAL NOT NULL,
      price REAL NOT NULL,
      commission REAL NOT NULL,
      swap REAL NOT NULL DEFAULT 0,
      realized_profit REAL,
      executed_at TEXT NOT NULL,
      executed_at_norm TEXT NOT NULL,
      asset_class TEXT NOT NULL,
      setup_tag TEXT NOT NULL,
      order_id TEXT
    );

    CREATE TABLE IF NOT EXISTS journal_entries (
      id TEXT PRIMARY KEY,
      trade_id TEXT,
      date TEXT NOT NULL,
      pre_market_plan TEXT NOT NULL,
      execution_review TEXT NOT NULL,
      psychological_state TEXT NOT NULL,
      mood TEXT NOT NULL,
      screenshots_json TEXT NOT NULL,
      checklist_completed_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Safe schema migrations for existing SQLite databases
  const tradeCols = db.prepare('PRAGMA table_info(trades)').all() as Array<{ name: string }>;
  if (!tradeCols.some((c) => c.name === 'swap')) {
    db.exec('ALTER TABLE trades ADD COLUMN swap REAL NOT NULL DEFAULT 0');
  }
  const execCols = db.prepare('PRAGMA table_info(executions)').all() as Array<{ name: string }>;
  if (!execCols.some((c) => c.name === 'swap')) {
    db.exec('ALTER TABLE executions ADD COLUMN swap REAL NOT NULL DEFAULT 0');
  }
  if (!execCols.some((c) => c.name === 'direction')) {
    db.exec('ALTER TABLE executions ADD COLUMN direction TEXT');
  }
  if (!execCols.some((c) => c.name === 'order_id')) {
    db.exec('ALTER TABLE executions ADD COLUMN order_id TEXT');
  }
  const rawExecCols = db.prepare('PRAGMA table_info(raw_executions)').all() as Array<{ name: string }>;
  if (!rawExecCols.some((c) => c.name === 'dedup_key')) {
    // Rebuild raw_executions without the restrictive UNIQUE(symbol, executed_at_norm, quantity, price)
    db.exec(`
      ALTER TABLE raw_executions RENAME TO raw_executions_legacy;
      CREATE TABLE raw_executions (
        id TEXT PRIMARY KEY,
        dedup_key TEXT UNIQUE,
        symbol TEXT NOT NULL,
        side TEXT NOT NULL,
        direction TEXT,
        quantity REAL NOT NULL,
        price REAL NOT NULL,
        commission REAL NOT NULL,
        swap REAL NOT NULL DEFAULT 0,
        realized_profit REAL,
        executed_at TEXT NOT NULL,
        executed_at_norm TEXT NOT NULL,
        asset_class TEXT NOT NULL,
        setup_tag TEXT NOT NULL,
        order_id TEXT
      );
      INSERT INTO raw_executions (
        id, dedup_key, symbol, side, direction, quantity, price, commission, swap, realized_profit,
        executed_at, executed_at_norm, asset_class, setup_tag, order_id
      )
      SELECT
        id,
        symbol || '|' || executed_at_norm || '|' || printf('%.6f', quantity) || '|' || printf('%.6f', price) || '|' || COALESCE(order_id, id),
        symbol, side, direction, quantity, price, commission, swap, realized_profit,
        executed_at, executed_at_norm, asset_class, setup_tag, order_id
      FROM raw_executions_legacy;
      DROP TABLE raw_executions_legacy;
    `);
  }

  const seededRow = db.prepare("SELECT value FROM app_meta WHERE key = 'seeded'").get() as { value: string } | undefined;
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM trades').get() as { cnt: number };
  if (!seededRow) {
    if (countRow.cnt === 0) {
      seedDatabase(db);
    }
    db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded', '1')").run();
  }

  dbInstance = db;
  return db;
}

function seedDatabase(db: Database.Database) {
  const { trades, dailyJournals } = buildSeedData();

  const insertPlaybook = db.prepare(`
    INSERT INTO playbooks (id, name, description, market_type, timeframe, rules_json, created_at)
    VALUES (@id, @name, @description, @marketType, @timeframe, @rulesJson, @createdAt)
  `);

  const insertTag = db.prepare(`
    INSERT INTO tags (id, name, type, color) VALUES (@id, @name, @type, @color)
  `);

  const insertTrade = db.prepare(`
    INSERT INTO trades (
      id, symbol, asset_class, side, status, open_time, close_time,
      entry_price, exit_price, quantity, commission, gross_pnl, net_pnl,
      net_roi, initial_risk, r_multiple, hold_duration_sec, playbook_id,
      setup_tags_json, mistake_tags_json, rating, broker
    ) VALUES (
      @id, @symbol, @assetClass, @side, @status, @openTime, @closeTime,
      @entryPrice, @exitPrice, @quantity, @commission, @grossPnl, @netPnl,
      @netRoi, @initialRisk, @rMultiple, @holdDurationSec, @playbookId,
      @setupTagsJson, @mistakeTagsJson, @rating, @broker
    )
  `);

  const insertExecution = db.prepare(`
    INSERT INTO executions (id, trade_id, symbol, side, quantity, price, commission, executed_at)
    VALUES (@id, @tradeId, @symbol, @side, @quantity, @price, @commission, @executedAt)
  `);

  const insertJournal = db.prepare(`
    INSERT INTO journal_entries (
      id, trade_id, date, pre_market_plan, execution_review,
      psychological_state, mood, screenshots_json, checklist_completed_json, updated_at
    ) VALUES (
      @id, @tradeId, @date, @preMarketPlan, @executionReview,
      @psychologicalState, @mood, @screenshotsJson, @checklistCompletedJson, @updatedAt
    )
  `);

  const tx = db.transaction(() => {
    for (const pb of SEED_PLAYBOOKS) {
      insertPlaybook.run({
        id: pb.id,
        name: pb.name,
        description: pb.description,
        marketType: pb.marketType,
        timeframe: pb.timeframe,
        rulesJson: JSON.stringify(pb.rules),
        createdAt: pb.createdAt,
      });
    }

    for (const tag of SEED_TAGS) {
      insertTag.run(tag);
    }

    for (const t of trades) {
      insertTrade.run({
        id: t.id,
        symbol: t.symbol,
        assetClass: t.assetClass,
        side: t.side,
        status: t.status,
        openTime: t.openTime,
        closeTime: t.closeTime,
        entryPrice: t.entryPrice,
        exitPrice: t.exitPrice,
        quantity: t.quantity,
        commission: t.commission,
        grossPnl: t.grossPnl,
        netPnl: t.netPnl,
        netRoi: t.netRoi,
        initialRisk: t.initialRisk,
        rMultiple: t.rMultiple,
        holdDurationSec: t.holdDurationSec,
        playbookId: t.playbookId,
        setupTagsJson: JSON.stringify(t.setupTags),
        mistakeTagsJson: JSON.stringify(t.mistakeTags),
        rating: t.rating,
        broker: t.broker,
      });

      for (const ex of t.executions) {
        insertExecution.run(ex);
      }

      if (t.journal) {
        insertJournal.run({
          id: t.journal.id,
          tradeId: t.journal.tradeId,
          date: t.journal.date,
          preMarketPlan: t.journal.preMarketPlan,
          executionReview: t.journal.executionReview,
          psychologicalState: t.journal.psychologicalState,
          mood: t.journal.mood,
          screenshotsJson: JSON.stringify(t.journal.screenshots),
          checklistCompletedJson: JSON.stringify(t.journal.checklistCompleted),
          updatedAt: t.journal.updatedAt,
        });
      }
    }

    for (const dj of dailyJournals) {
      insertJournal.run({
        id: dj.id,
        tradeId: null,
        date: dj.date,
        preMarketPlan: dj.preMarketPlan,
        executionReview: dj.executionReview,
        psychologicalState: dj.psychologicalState,
        mood: dj.mood,
        screenshotsJson: JSON.stringify(dj.screenshots),
        checklistCompletedJson: JSON.stringify(dj.checklistCompleted),
        updatedAt: dj.updatedAt,
      });
    }
  });

  tx();
}

export function listTrades(): Trade[] {
  const db = getDb();
  const tradeRows = db.prepare('SELECT * FROM trades ORDER BY close_time DESC').all() as Array<Record<string, unknown>>;
  const execRows = db.prepare('SELECT * FROM executions ORDER BY executed_at ASC').all() as Array<Record<string, unknown>>;
  const journalRows = db.prepare('SELECT * FROM journal_entries WHERE trade_id IS NOT NULL').all() as Array<Record<string, unknown>>;

  const execMap = new Map<string, Execution[]>();
  for (const r of execRows) {
    const tradeId = String(r.trade_id);
    const list = execMap.get(tradeId) ?? [];
    list.push({
      id: String(r.id),
      tradeId,
      symbol: String(r.symbol),
      side: r.side as Execution['side'],
      direction: r.direction ? (String(r.direction) as Execution['direction']) : undefined,
      quantity: Number(r.quantity),
      price: Number(r.price),
      commission: Number(r.commission),
      swap: r.swap !== undefined ? Number(r.swap) : 0,
      orderId: r.order_id ? String(r.order_id) : undefined,
      executedAt: String(r.executed_at),
    });
    execMap.set(tradeId, list);
  }

  const journalMap = new Map<string, JournalEntry>();
  for (const j of journalRows) {
    const tradeId = String(j.trade_id);
    journalMap.set(tradeId, {
      id: String(j.id),
      tradeId,
      date: String(j.date),
      preMarketPlan: String(j.pre_market_plan),
      executionReview: String(j.execution_review),
      psychologicalState: String(j.psychological_state),
      mood: j.mood as JournalEntry['mood'],
      screenshots: JSON.parse(String(j.screenshots_json)),
      checklistCompleted: JSON.parse(String(j.checklist_completed_json)),
      updatedAt: String(j.updated_at),
    });
  }

  const mapped = tradeRows.map((r) => {
    const id = String(r.id);
    return {
      id,
      symbol: String(r.symbol),
      assetClass: r.asset_class as Trade['assetClass'],
      side: r.side as Trade['side'],
      status: r.status as Trade['status'],
      openTime: String(r.open_time),
      closeTime: String(r.close_time),
      entryPrice: Number(r.entry_price),
      exitPrice: Number(r.exit_price),
      quantity: Number(r.quantity),
      commission: Number(r.commission),
      swap: r.swap !== undefined ? Number(r.swap) : 0,
      grossPnl: Number(r.gross_pnl),
      netPnl: Number(r.net_pnl),
      netRoi: Number(r.net_roi),
      initialRisk: Number(r.initial_risk),
      rMultiple: Number(r.r_multiple),
      holdDurationSec: Number(r.hold_duration_sec),
      playbookId: r.playbook_id ? String(r.playbook_id) : null,
      setupTags: JSON.parse(String(r.setup_tags_json)),
      mistakeTags: JSON.parse(String(r.mistake_tags_json)),
      rating: Number(r.rating),
      broker: String(r.broker),
      executions: execMap.get(id) ?? [],
      journal: journalMap.get(id) ?? null,
    };
  });

  return mapped.sort(
    (a, b) => new Date(b.closeTime).getTime() - new Date(a.closeTime).getTime()
  );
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

export interface RawExecutionInput {
  symbol: string;
  side: 'BUY' | 'SELL';
  direction?: 'IN' | 'OUT';
  quantity: number;
  price: number;
  commission: number;
  swap?: number;
  realizedProfit?: number;
  executedAt: string;
  assetClass: string;
  setupTag?: string;
  orderId?: string;
}

export function insertTradesBatch(
  trades: Trade[],
  rawExecutions: RawExecutionInput[] = [],
  appliedSetupTag?: string
): {
  importedCount: number;
  skippedDuplicates: number;
  rawExecutionsSaved: number;
  trades: Trade[];
  tags: Tag[];
} {
  const db = getDb();

  // Build existing execution occurrence counts BEFORE inserting this batch so identical
  // same-second same-price scalping fills within one import batch are preserved, while
  // re-uploading an overlapping report still skips already-persisted executions cleanly.
  const existingExecCounts = new Map<string, number>();
  const existingExecRows = db
    .prepare('SELECT symbol, executed_at, quantity, price, order_id FROM executions')
    .all() as Array<{
      symbol: string;
      executed_at: string;
      quantity: number;
      price: number;
      order_id: string | null;
    }>;
  for (const row of existingExecRows) {
    const fp = normalizeExecFingerprint(
      row.symbol,
      row.executed_at,
      row.quantity,
      row.price,
      row.order_id
    );
    existingExecCounts.set(fp, (existingExecCounts.get(fp) ?? 0) + 1);
  }

  const existingRawCounts = new Map<string, number>();
  const existingRawRows = db
    .prepare('SELECT symbol, executed_at_norm, quantity, price, order_id FROM raw_executions')
    .all() as Array<{
      symbol: string;
      executed_at_norm: string;
      quantity: number;
      price: number;
      order_id: string | null;
    }>;
  for (const row of existingRawRows) {
    const fp = normalizeExecFingerprint(
      row.symbol,
      row.executed_at_norm,
      row.quantity,
      row.price,
      row.order_id
    );
    existingRawCounts.set(fp, (existingRawCounts.get(fp) ?? 0) + 1);
  }

  const existingTradeIds = new Set<string>(
    (db.prepare('SELECT id FROM trades').all() as Array<{ id: string }>).map((r) => r.id)
  );

  const insertTrade = db.prepare(`
    INSERT OR IGNORE INTO trades (
      id, symbol, asset_class, side, status, open_time, close_time,
      entry_price, exit_price, quantity, commission, swap, gross_pnl, net_pnl,
      net_roi, initial_risk, r_multiple, hold_duration_sec, playbook_id,
      setup_tags_json, mistake_tags_json, rating, broker
    ) VALUES (
      @id, @symbol, @assetClass, @side, @status, @openTime, @closeTime,
      @entryPrice, @exitPrice, @quantity, @commission, @swap, @grossPnl, @netPnl,
      @netRoi, @initialRisk, @rMultiple, @holdDurationSec, @playbookId,
      @setupTagsJson, @mistakeTagsJson, @rating, @broker
    )
  `);
  const insertExecution = db.prepare(`
    INSERT OR IGNORE INTO executions (
      id, trade_id, symbol, side, direction, quantity, price, commission, swap, order_id, executed_at
    ) VALUES (
      @id, @tradeId, @symbol, @side, @direction, @quantity, @price, @commission, @swap, @orderId, @executedAt
    )
  `);
  const insertRawExec = db.prepare(`
    INSERT OR IGNORE INTO raw_executions (
      id, dedup_key, symbol, side, direction, quantity, price, commission, swap, realized_profit,
      executed_at, executed_at_norm, asset_class, setup_tag, order_id
    ) VALUES (
      @id, @dedupKey, @symbol, @side, @direction, @quantity, @price, @commission, @swap, @realizedProfit,
      @executedAt, @executedAtNorm, @assetClass, @setupTag, @orderId
    )
  `);

  let importedCount = 0;
  let skippedDuplicates = 0;
  let rawExecutionsSaved = 0;

  const batchExecSeen = new Map<string, number>();
  const batchRawSeen = new Map<string, number>();

  const tx = db.transaction(() => {
    const newSetupTags = new Set<string>();
    if (appliedSetupTag?.trim()) newSetupTags.add(appliedSetupTag.trim());

    for (let tIdx = 0; tIdx < trades.length; tIdx++) {
      const t = trades[tIdx];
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

      let safeTradeId = t.id;
      if (existingTradeIds.has(safeTradeId)) {
        safeTradeId = `${t.id}_${Date.now().toString(36)}_${tIdx}`;
      }
      existingTradeIds.add(safeTradeId);

      insertTrade.run({
        id: safeTradeId,
        symbol: t.symbol,
        assetClass: t.assetClass,
        side: t.side,
        status: t.status,
        openTime: t.openTime,
        closeTime: t.closeTime,
        entryPrice: t.entryPrice,
        exitPrice: t.exitPrice,
        quantity: t.quantity,
        commission: t.commission,
        swap: t.swap ?? 0,
        grossPnl: t.grossPnl,
        netPnl: t.netPnl,
        netRoi: t.netRoi,
        initialRisk: t.initialRisk,
        rMultiple: t.rMultiple,
        holdDurationSec: t.holdDurationSec,
        playbookId: t.playbookId,
        setupTagsJson: JSON.stringify(t.setupTags),
        mistakeTagsJson: JSON.stringify(t.mistakeTags),
        rating: t.rating,
        broker: t.broker,
      });

      for (let i = 0; i < t.executions.length; i++) {
        const ex = t.executions[i];
        const safeExecId =
          safeTradeId === t.id ? ex.id : `${safeTradeId}_ex_${i + 1}`;

        insertExecution.run({
          id: safeExecId,
          tradeId: safeTradeId,
          symbol: ex.symbol,
          side: ex.side,
          direction: ex.direction ?? null,
          quantity: ex.quantity,
          price: ex.price,
          commission: ex.commission,
          swap: ex.swap ?? 0,
          orderId: ex.orderId ?? null,
          executedAt: ex.executedAt,
        });
      }

      importedCount++;
    }

    // Persist raw executions (multiset deduplicated by symbol, executedAt, quantity, price, orderId)
    for (let i = 0; i < rawExecutions.length; i++) {
      const rx = rawExecutions[i];
      const d = new Date(rx.executedAt);
      const isoNorm = Number.isNaN(d.getTime()) ? rx.executedAt.trim() : d.toISOString();
      const fp = normalizeExecFingerprint(
        rx.symbol,
        rx.executedAt,
        rx.quantity,
        rx.price,
        rx.orderId
      );
      const seenIdx = (batchRawSeen.get(fp) ?? 0) + 1;
      batchRawSeen.set(fp, seenIdx);
      if (seenIdx <= (existingRawCounts.get(fp) ?? 0)) continue;

      const dedupKey = `${fp}#${seenIdx}`;
      const res = insertRawExec.run({
        id: `rex_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
        dedupKey,
        symbol: rx.symbol.trim().toUpperCase(),
        side: rx.side,
        direction: rx.direction ?? null,
        quantity: rx.quantity,
        price: rx.price,
        commission: rx.commission,
        swap: rx.swap ?? 0,
        realizedProfit: rx.realizedProfit ?? null,
        executedAt: rx.executedAt,
        executedAtNorm: isoNorm,
        assetClass: rx.assetClass,
        setupTag: rx.setupTag || '',
        orderId: rx.orderId ?? null,
      });
      if (res.changes > 0) rawExecutionsSaved++;
    }

    // Ensure any newly batch-tagged setups exist in tags table for filtering
    const existingTagStmt = db.prepare('SELECT id FROM tags WHERE name = ? AND type = ?');
    const insertTagStmt = db.prepare('INSERT INTO tags (id, name, type, color) VALUES (?, ?, ?, ?)');
    for (const tagName of newSetupTags) {
      const found = existingTagStmt.get(tagName, 'SETUP');
      if (!found) {
        insertTagStmt.run(
          `tag_imp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tagName,
          'SETUP',
          '#6366F1'
        );
      }
    }
  });

  tx();
  return {
    importedCount,
    skippedDuplicates,
    rawExecutionsSaved,
    trades: listTrades(),
    tags: listTags(),
  };
}

export function updateTradeAndJournal(
  tradeId: string,
  payload: {
    playbookId?: string | null;
    setupTags?: string[];
    mistakeTags?: string[];
    rating?: number;
    journal?: Partial<JournalEntry>;
  }
): Trade | null {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM trades WHERE id = ?').get(tradeId) as Record<string, unknown> | undefined;
  if (!existing) return null;

  const tx = db.transaction(() => {
    if (
      payload.playbookId !== undefined ||
      payload.setupTags !== undefined ||
      payload.mistakeTags !== undefined ||
      payload.rating !== undefined
    ) {
      db.prepare(`
        UPDATE trades
        SET playbook_id = COALESCE(@playbookId, playbook_id),
            setup_tags_json = COALESCE(@setupTagsJson, setup_tags_json),
            mistake_tags_json = COALESCE(@mistakeTagsJson, mistake_tags_json),
            rating = COALESCE(@rating, rating)
        WHERE id = @id
      `).run({
        id: tradeId,
        playbookId: payload.playbookId === undefined ? null : payload.playbookId,
        setupTagsJson: payload.setupTags ? JSON.stringify(payload.setupTags) : null,
        mistakeTagsJson: payload.mistakeTags ? JSON.stringify(payload.mistakeTags) : null,
        rating: payload.rating ?? null,
      });
      if (payload.playbookId === null) {
        db.prepare('UPDATE trades SET playbook_id = NULL WHERE id = ?').run(tradeId);
      }
    }

    if (payload.journal) {
      const existingJ = db.prepare('SELECT * FROM journal_entries WHERE trade_id = ?').get(tradeId) as Record<string, unknown> | undefined;
      const nowIso = new Date().toISOString();
      const dateStr = String(existing.close_time).slice(0, 10);

      if (existingJ) {
        db.prepare(`
          UPDATE journal_entries
          SET pre_market_plan = @preMarketPlan,
              execution_review = @executionReview,
              psychological_state = @psychologicalState,
              mood = @mood,
              screenshots_json = @screenshotsJson,
              checklist_completed_json = @checklistCompletedJson,
              updated_at = @updatedAt
          WHERE trade_id = @tradeId
        `).run({
          tradeId,
          preMarketPlan: payload.journal.preMarketPlan ?? String(existingJ.pre_market_plan),
          executionReview: payload.journal.executionReview ?? String(existingJ.execution_review),
          psychologicalState: payload.journal.psychologicalState ?? String(existingJ.psychological_state),
          mood: payload.journal.mood ?? String(existingJ.mood),
          screenshotsJson: JSON.stringify(payload.journal.screenshots ?? JSON.parse(String(existingJ.screenshots_json))),
          checklistCompletedJson: JSON.stringify(
            payload.journal.checklistCompleted ?? JSON.parse(String(existingJ.checklist_completed_json))
          ),
          updatedAt: nowIso,
        });
      } else {
        db.prepare(`
          INSERT INTO journal_entries (
            id, trade_id, date, pre_market_plan, execution_review,
            psychological_state, mood, screenshots_json, checklist_completed_json, updated_at
          ) VALUES (
            @id, @tradeId, @date, @preMarketPlan, @executionReview,
            @psychologicalState, @mood, @screenshotsJson, @checklistCompletedJson, @updatedAt
          )
        `).run({
          id: `jrn_${tradeId}`,
          tradeId,
          date: dateStr,
          preMarketPlan: payload.journal.preMarketPlan ?? '',
          executionReview: payload.journal.executionReview ?? '',
          psychologicalState: payload.journal.psychologicalState ?? '',
          mood: payload.journal.mood ?? 'FOCUSED',
          screenshotsJson: JSON.stringify(payload.journal.screenshots ?? []),
          checklistCompletedJson: JSON.stringify(payload.journal.checklistCompleted ?? []),
          updatedAt: nowIso,
        });
      }
    }
  });

  tx();
  return listTrades().find((t) => t.id === tradeId) ?? null;
}

export function deleteTradeById(tradeId: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM trades WHERE id = ?').run(tradeId);
  db.prepare('DELETE FROM journal_entries WHERE trade_id = ?').run(tradeId);
  return res.changes > 0;
}

export function mergeTradesByIds(tradeIds: string[]): {
  mergedTrade: Trade;
  trades: Trade[];
} {
  const uniqueIds = Array.from(new Set(tradeIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length < 2) {
    throw new Error('Select at least 2 trades to merge.');
  }

  const db = getDb();
  const allTrades = listTrades();
  const selected = uniqueIds.map((id) => allTrades.find((t) => t.id === id)).filter((t): t is Trade => Boolean(t));

  if (selected.length !== uniqueIds.length) {
    throw new Error('One or more selected trades could not be found.');
  }

  const baseSymbol = selected[0].symbol.toUpperCase();
  const baseSide = selected[0].side;
  const mismatch = selected.some(
    (t) => t.symbol.toUpperCase() !== baseSymbol || t.side !== baseSide
  );
  if (mismatch) {
    throw new Error('Selected trades must share the same symbol and side (LONG/SHORT) to merge.');
  }

  const chronological = [...selected].sort(
    (a, b) => new Date(a.openTime).getTime() - new Date(b.openTime).getTime()
  );
  const primary = chronological[0];
  const otherIds = chronological.slice(1).map((t) => t.id);

  const combinedExecutions = chronological
    .flatMap((t) => t.executions)
    .sort((a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime());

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

  const fallbackInNotional = chronological.reduce((s, t) => s + t.entryPrice * t.quantity, 0);
  const fallbackOutNotional = chronological.reduce((s, t) => s + t.exitPrice * t.quantity, 0);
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
      new Date(t.closeTime).getTime() > new Date(latest).getTime() ? t.closeTime : latest,
    chronological[0].closeTime
  );

  const holdDurationSec = Math.max(
    0,
    Math.round((new Date(closeTime).getTime() - new Date(openTime).getTime()) / 1000)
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
  const netRoi = notional > 0 ? Number(((netPnl / notional) * 100).toFixed(2)) : 0;

  const initialRiskSum = Number(
    chronological.reduce((s, t) => s + t.initialRisk, 0).toFixed(2)
  );
  const initialRisk =
    initialRiskSum > 0
      ? initialRiskSum
      : Math.max(120, Number((Math.abs(netPnl) * 0.55).toFixed(2)));
  const rMultiple = initialRisk > 0 ? Number((netPnl / initialRisk).toFixed(2)) : 0;
  const status: Trade['status'] =
    Math.abs(netPnl) < 0.005 ? 'BREAKEVEN' : netPnl > 0 ? 'WIN' : 'LOSS';

  const setupTags = Array.from(
    new Set(chronological.flatMap((t) => t.setupTags).filter((s) => s.trim()))
  );
  const mistakeTags = Array.from(
    new Set(chronological.flatMap((t) => t.mistakeTags).filter((s) => s.trim()))
  );
  const playbookId = chronological.find((t) => t.playbookId)?.playbookId ?? null;
  const rating = Math.round(
    chronological.reduce((s, t) => s + t.rating, 0) / chronological.length
  );

  const tx = db.transaction(() => {
    const placeholders = otherIds.map(() => '?').join(',');

    // Reassign all child executions to the surviving primary trade ID
    db.prepare(
      `UPDATE executions SET trade_id = ? WHERE trade_id IN (${placeholders})`
    ).run(primary.id, ...otherIds);

    // Keep primary's journal if present, otherwise adopt first available journal from merged trades
    const primaryJournal = db
      .prepare('SELECT id FROM journal_entries WHERE trade_id = ?')
      .get(primary.id) as { id: string } | undefined;

    if (!primaryJournal) {
      const donorJournal = db
        .prepare(`SELECT id FROM journal_entries WHERE trade_id IN (${placeholders}) LIMIT 1`)
        .get(...otherIds) as { id: string } | undefined;
      if (donorJournal) {
        db.prepare('UPDATE journal_entries SET trade_id = ? WHERE id = ?').run(
          primary.id,
          donorJournal.id
        );
      }
    }

    db.prepare(`DELETE FROM journal_entries WHERE trade_id IN (${placeholders})`).run(
      ...otherIds
    );

    db.prepare(`
      UPDATE trades
      SET status = @status,
          open_time = @openTime,
          close_time = @closeTime,
          entry_price = @entryPrice,
          exit_price = @exitPrice,
          quantity = @quantity,
          commission = @commission,
          swap = @swap,
          gross_pnl = @grossPnl,
          net_pnl = @netPnl,
          net_roi = @netRoi,
          initial_risk = @initialRisk,
          r_multiple = @rMultiple,
          hold_duration_sec = @holdDurationSec,
          playbook_id = @playbookId,
          setup_tags_json = @setupTagsJson,
          mistake_tags_json = @mistakeTagsJson,
          rating = @rating
      WHERE id = @id
    `).run({
      id: primary.id,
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
      setupTagsJson: JSON.stringify(setupTags),
      mistakeTagsJson: JSON.stringify(mistakeTags),
      rating,
    });

    db.prepare(`DELETE FROM trades WHERE id IN (${placeholders})`).run(...otherIds);
  });

  tx();
  const refreshed = listTrades();
  const mergedTrade = refreshed.find((t) => t.id === primary.id);
  if (!mergedTrade) {
    throw new Error('Failed to retrieve merged trade.');
  }
  return { mergedTrade, trades: refreshed };
}

export function clearTradesData(scope: 'sample' | 'all'): {
  trades: Trade[];
  dailyJournals: JournalEntry[];
} {
  const db = getDb();
  const tx = db.transaction(() => {
    db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded', '1')").run();
    if (scope === 'sample') {
      db.prepare("DELETE FROM journal_entries WHERE trade_id GLOB 'trd_[0-9][0-9][0-9]'").run();
      db.prepare("DELETE FROM trades WHERE id GLOB 'trd_[0-9][0-9][0-9]'").run();
      db.prepare("DELETE FROM journal_entries WHERE trade_id IS NULL AND id LIKE 'daily_2026-%'").run();
    } else {
      db.prepare('DELETE FROM executions').run();
      db.prepare('DELETE FROM raw_executions').run();
      db.prepare('DELETE FROM journal_entries').run();
      db.prepare('DELETE FROM trades').run();
    }
  });
  tx();
  return {
    trades: listTrades(),
    dailyJournals: listDailyJournals(),
  };
}

export function listPlaybooks(): Playbook[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM playbooks ORDER BY created_at ASC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    description: String(r.description),
    marketType: String(r.market_type),
    timeframe: String(r.timeframe),
    rules: JSON.parse(String(r.rules_json)),
    createdAt: String(r.created_at),
  }));
}

export function createPlaybook(pb: Playbook): Playbook {
  const db = getDb();
  db.prepare(`
    INSERT INTO playbooks (id, name, description, market_type, timeframe, rules_json, created_at)
    VALUES (@id, @name, @description, @marketType, @timeframe, @rulesJson, @createdAt)
  `).run({
    id: pb.id,
    name: pb.name,
    description: pb.description,
    marketType: pb.marketType,
    timeframe: pb.timeframe,
    rulesJson: JSON.stringify(pb.rules),
    createdAt: pb.createdAt,
  });

  // Also ensure tag exists for filtering
  const existingTag = db.prepare('SELECT id FROM tags WHERE name = ? AND type = ?').get(pb.name, 'SETUP');
  if (!existingTag) {
    db.prepare('INSERT INTO tags (id, name, type, color) VALUES (?, ?, ?, ?)').run(
      `tag_pb_${Date.now()}`,
      pb.name,
      'SETUP',
      '#6366F1'
    );
  }
  return pb;
}

export function deletePlaybookById(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM playbooks WHERE id = ?').run(id);
  return res.changes > 0;
}

export function listTags(): Tag[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM tags ORDER BY type ASC, name ASC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    type: r.type as Tag['type'],
    color: String(r.color),
  }));
}

export function createTag(tag: Tag): Tag {
  const db = getDb();
  db.prepare('INSERT OR IGNORE INTO tags (id, name, type, color) VALUES (@id, @name, @type, @color)').run(tag);
  return tag;
}

export function listDailyJournals(): JournalEntry[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM journal_entries WHERE trade_id IS NULL ORDER BY date DESC').all() as Array<Record<string, unknown>>;
  return rows.map((j) => ({
    id: String(j.id),
    tradeId: null,
    date: String(j.date),
    preMarketPlan: String(j.pre_market_plan),
    executionReview: String(j.execution_review),
    psychologicalState: String(j.psychological_state),
    mood: j.mood as JournalEntry['mood'],
    screenshots: JSON.parse(String(j.screenshots_json)),
    checklistCompleted: JSON.parse(String(j.checklist_completed_json)),
    updatedAt: String(j.updated_at),
  }));
}

export function upsertDailyJournal(entry: Partial<JournalEntry> & { date: string }): JournalEntry {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM journal_entries WHERE trade_id IS NULL AND date = ?').get(entry.date) as Record<string, unknown> | undefined;
  const nowIso = new Date().toISOString();

  if (existing) {
    const updated: JournalEntry = {
      id: String(existing.id),
      tradeId: null,
      date: entry.date,
      preMarketPlan: entry.preMarketPlan ?? String(existing.pre_market_plan),
      executionReview: entry.executionReview ?? String(existing.execution_review),
      psychologicalState: entry.psychologicalState ?? String(existing.psychological_state),
      mood: (entry.mood ?? String(existing.mood)) as JournalEntry['mood'],
      screenshots: entry.screenshots ?? JSON.parse(String(existing.screenshots_json)),
      checklistCompleted: entry.checklistCompleted ?? JSON.parse(String(existing.checklist_completed_json)),
      updatedAt: nowIso,
    };

    db.prepare(`
      UPDATE journal_entries
      SET pre_market_plan = @preMarketPlan,
          execution_review = @executionReview,
          psychological_state = @psychologicalState,
          mood = @mood,
          screenshots_json = @screenshotsJson,
          updated_at = @updatedAt
      WHERE id = @id
    `).run({
      id: updated.id,
      preMarketPlan: updated.preMarketPlan,
      executionReview: updated.executionReview,
      psychologicalState: updated.psychologicalState,
      mood: updated.mood,
      screenshotsJson: JSON.stringify(updated.screenshots),
      updatedAt: updated.updatedAt,
    });
    return updated;
  }

  const created: JournalEntry = {
    id: `daily_${entry.date}`,
    tradeId: null,
    date: entry.date,
    preMarketPlan: entry.preMarketPlan ?? '',
    executionReview: entry.executionReview ?? '',
    psychologicalState: entry.psychologicalState ?? '',
    mood: entry.mood ?? 'FOCUSED',
    screenshots: entry.screenshots ?? [],
    checklistCompleted: [],
    updatedAt: nowIso,
  };

  db.prepare(`
    INSERT INTO journal_entries (
      id, trade_id, date, pre_market_plan, execution_review,
      psychological_state, mood, screenshots_json, checklist_completed_json, updated_at
    ) VALUES (
      @id, NULL, @date, @preMarketPlan, @executionReview,
      @psychologicalState, @mood, @screenshotsJson, '[]', @updatedAt
    )
  `).run({
    id: created.id,
    date: created.date,
    preMarketPlan: created.preMarketPlan,
    executionReview: created.executionReview,
    psychologicalState: created.psychologicalState,
    mood: created.mood,
    screenshotsJson: JSON.stringify(created.screenshots),
    updatedAt: created.updatedAt,
  });
  return created;
}
