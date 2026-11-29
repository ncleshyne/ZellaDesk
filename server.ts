import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  clearTradesData,
  createPlaybook,
  createTag,
  deletePlaybookById,
  deleteTradeById,
  getDb,
  insertTradesBatch,
  listDailyJournals,
  listPlaybooks,
  listTags,
  listTrades,
  mergeTradesByIds,
  updateTradeAndJournal,
  upsertDailyJournal,
} from './src/lib/db';
import type { Playbook, Tag, Trade } from './src/types/trading';

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  // Initialize SQLite & seed 60+ trades on first run
  getDb();

  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Bootstrap endpoint returning all initial domain data in one call
  app.get('/api/bootstrap', (_req, res) => {
    try {
      res.json({
        trades: listTrades(),
        playbooks: listPlaybooks(),
        tags: listTags(),
        dailyJournals: listDailyJournals(),
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Trades
  app.get('/api/trades', (_req, res) => {
    res.json(listTrades());
  });

  app.post('/api/trades/import', (req, res) => {
    try {
      const { trades, rawExecutions, appliedSetupTag } = req.body as {
        trades: Trade[];
        rawExecutions?: Array<{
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
        }>;
        appliedSetupTag?: string;
      };
      if ((!Array.isArray(trades) || trades.length === 0) && (!Array.isArray(rawExecutions) || rawExecutions.length === 0)) {
        res.status(400).json({ error: 'No trades or executions provided for import.' });
        return;
      }
      const result = insertTradesBatch(trades || [], rawExecutions || [], appliedSetupTag);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/trades/merge', (req, res) => {
    try {
      const { tradeIds } = req.body as { tradeIds?: string[] };
      if (!Array.isArray(tradeIds) || tradeIds.length < 2) {
        res.status(400).json({ error: 'Select at least 2 trades to merge.' });
        return;
      }
      const result = mergeTradesByIds(tradeIds);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/trades/:id', (req, res) => {
    try {
      const updated = updateTradeAndJournal(req.params.id, req.body);
      if (!updated) {
        res.status(404).json({ error: 'Trade not found' });
        return;
      }
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/trades/:id', (req, res) => {
    const ok = deleteTradeById(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Trade not found' });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/trades', (req, res) => {
    try {
      const scope = req.query.scope === 'all' ? 'all' : 'sample';
      const result = clearTradesData(scope);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Playbooks
  app.get('/api/playbooks', (_req, res) => {
    res.json(listPlaybooks());
  });

  app.post('/api/playbooks', (req, res) => {
    try {
      const pb = req.body as Playbook;
      if (!pb?.name?.trim()) {
        res.status(400).json({ error: 'Playbook name is required.' });
        return;
      }
      const created = createPlaybook({
        ...pb,
        id: pb.id || `pb_${Date.now()}`,
        createdAt: pb.createdAt || new Date().toISOString(),
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/playbooks/:id', (req, res) => {
    const ok = deletePlaybookById(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Playbook not found' });
      return;
    }
    res.json({ ok: true });
  });

  // Tags
  app.get('/api/tags', (_req, res) => {
    res.json(listTags());
  });

  app.post('/api/tags', (req, res) => {
    try {
      const tag = req.body as Tag;
      if (!tag?.name?.trim()) {
        res.status(400).json({ error: 'Tag name is required.' });
        return;
      }
      const created = createTag({
        id: tag.id || `tag_${Date.now()}`,
        name: tag.name.trim(),
        type: tag.type || 'SETUP',
        color: tag.color || (tag.type === 'MISTAKE' ? '#EF4444' : '#6366F1'),
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Daily Journals
  app.get('/api/daily-journals', (_req, res) => {
    res.json(listDailyJournals());
  });

  app.put('/api/daily-journals/:date', (req, res) => {
    try {
      const entry = upsertDailyJournal({
        ...req.body,
        date: req.params.date,
      });
      res.json(entry);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Delta Zero server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
