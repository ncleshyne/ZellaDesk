export type AssetClass =
  | 'STOCK'
  | 'OPTIONS'
  | 'FUTURES'
  | 'FOREX'
  | 'COMMODITIES'
  | 'CRYPTO';
export type TradeSide = 'LONG' | 'SHORT';
export type TradeStatus = 'WIN' | 'LOSS' | 'BREAKEVEN';
export type ExecutionSide = 'BUY' | 'SELL';
export type TagType = 'SETUP' | 'MISTAKE';
export type JournalMood = 'FOCUSED' | 'CONFIDENT' | 'ANXIOUS' | 'TILTED' | 'DISCIPLINED';
export type DateRangeKey = 'TODAY' | '7D' | '30D' | 'YTD' | 'ALL';

export interface Execution {
  id: string;
  tradeId: string;
  symbol: string;
  side: ExecutionSide;
  direction?: 'IN' | 'OUT';
  quantity: number;
  price: number;
  commission: number;
  swap?: number;
  orderId?: string;
  executedAt: string;
}

export interface JournalEntry {
  id: string;
  tradeId: string | null;
  date: string; // YYYY-MM-DD
  preMarketPlan: string;
  executionReview: string;
  psychologicalState: string;
  mood: JournalMood;
  screenshots: string[];
  checklistCompleted: string[];
  updatedAt: string;
}

export interface Trade {
  id: string;
  symbol: string;
  assetClass: AssetClass;
  side: TradeSide;
  status: TradeStatus;
  openTime: string;
  closeTime: string;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  commission: number;
  swap?: number;
  grossPnl: number;
  netPnl: number;
  netRoi: number;
  initialRisk: number;
  rMultiple: number;
  holdDurationSec: number;
  playbookId: string | null;
  setupTags: string[];
  mistakeTags: string[];
  rating: number;
  broker: string;
  isSample?: boolean;
  executions: Execution[];
  journal: JournalEntry | null;
}

export interface PlaybookRule {
  id: string;
  text: string;
  category: 'ENTRY' | 'EXIT' | 'RISK';
}

export interface Playbook {
  id: string;
  name: string;
  description: string;
  marketType: string;
  timeframe: string;
  rules: PlaybookRule[];
  createdAt: string;
}

export interface Tag {
  id: string;
  name: string;
  type: TagType;
  color: string;
}

export interface DashboardFilters {
  dateRange: DateRangeKey;
  symbol: string;
  setupTag: string;
  side: 'ALL' | TradeSide;
}

export interface RawExecutionFill {
  symbol: string;
  assetClass: AssetClass;
  side: ExecutionSide;
  quantity: number;
  price: number;
  commission: number;
  executedAt: string;
  broker: string;
  setupTag?: string;
}
