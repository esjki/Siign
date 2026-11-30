export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TechnicalIndicators {
  ema9: number;
  ema21: number;
  ema50: number;
  ema200: number;
  vwap: number;
  rsi: number;
  stochK: number;
  stochD: number;
  macd: {
    macd: number;
    signal: number;
    histogram: number;
  };
  bollinger: {
    upper: number;
    middle: number;
    lower: number;
    bandwidth: number;
  };
  atr: number;
  orderBlocks: Array<{
    type: 'BULLISH' | 'BEARISH';
    high: number;
    low: number;
    time: number;
  }>;
  fairValueGaps: Array<{
    type: 'BULLISH' | 'BEARISH';
    top: number;
    bottom: number;
    time: number;
  }>;
  liquiditySweeps: Array<{
    type: 'BUY_SIDE' | 'SELL_SIDE';
    price: number;
    time: number;
  }>;
}

export type SignalType = 'STRONG_BUY' | 'BUY' | 'STRONG_SELL' | 'SELL' | 'WAIT_CHOPPY' | 'HIGH_RISK_NEWS';
export type SignalStatus = 'ACTIVE' | 'HIT_TP1' | 'HIT_TP2' | 'HIT_TP3' | 'HIT_SL' | 'INVALIDATED';
export type Timeframe = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d';

export interface ScalpSignal {
  id: string;
  pair: string;
  timeframe: Timeframe;
  type: SignalType;
  timestamp: number;
  currentPrice: number;
  entryPrice: number;
  entryRange: [number, number];
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  riskRewardRatio: number;
  confluenceScore: number; // 0 - 100%
  confluenceFactors: Array<{
    name: string;
    description: string;
    passed: boolean;
    weight: number;
  }>;
  multiTimeframeStatus: {
    tf1m: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
    tf5m: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
    tf15m: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
    aligned: boolean;
  };
  newsFilterStatus: {
    safeToTrade: boolean;
    warningMessage?: string;
    sentimentScore: number; // -100 to +100
  };
  capitalRiskAdvice: {
    recommendedPositionSize: number;
    maxLossUsd: number;
    suggestedLeverage: number;
    liquidationBufferPercent: number;
    riskScore: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  };
  aiAnalysisPersian: string;
  aiAnalysisEnglish: string;
  status: SignalStatus;
  pnlPercentage?: number;
  closePrice?: number;
  marketRegime?: 'TRENDING' | 'RANGING_CHOPPY' | 'VOLATILE_NEWS' | 'REVERSAL_SWEEP';
  rejectionReasonFa?: string;
}

export interface MarketNewsItem {
  id: string;
  title: string;
  titleFa: string;
  source: string;
  timestamp: number;
  timeAgo: string;
  impact: 'HIGH' | 'MEDIUM' | 'LOW';
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  sentimentScore: number; // -100 to 100
  summary: string;
  summaryFa: string;
  relatedAssets: string[];
  isBreaking: boolean;
}

export interface RiskManagementSettings {
  accountBalance: number;
  riskPercentagePerTrade: number; // e.g. 1%
  leverage: number; // e.g. 5x
  maxOpenTrades: number;
  stopLossMode: 'ATR_DYNAMIC' | 'STRUCTURE_SWING' | 'TIGHT_SCALP';
  trailingStopEnabled: boolean;
  soundAlertsEnabled: boolean;
  autoNewsFilter: boolean;
}

export interface TradingPairInfo {
  symbol: string;
  displayName: string;
  baseAsset: string;
  quoteAsset: string;
  price: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  precision: number;
  category: 'CRYPTO' | 'COMMODITY' | 'FOREX';
}

export interface MetaTraderSyncConfig {
  enabled: boolean;
  brokerName: string; // 'GLOBAL' | 'EXNESS' | 'ALPARI' | 'ROBOFOREX' | 'AMARKETS' | 'LITEFINANCE' | 'ICMARKETS' | 'CUSTOM'
  brokerLabel: string;
  offset: number; // in USD (e.g. +0.20 or -0.35)
  priceMode: 'MID' | 'BID' | 'ASK';
  spreadPips: number; // e.g. 0.25$
  lastManualPrice?: number;
}

export interface TopTraderProfile {
  id: string;
  name: string;
  avatar: string;
  handle: string;
  badge: 'WHALE' | 'PROP_FIRM' | 'ICT_PRO' | 'INSTITUTION' | 'LEGEND';
  badgeTitleFa: string;
  winRate: number; // e.g. 84
  totalPnlUsd: number;
  styleFa: string;
  verifiedPlatform: string;
  followersCount: number;
  walletAddress: string;
  walletLabelFa?: string;
  blockchainNetwork?: string;
  explorerUrl?: string;
  activeTradesCount?: number;
  pastTradesCount?: number;
  investorStats?: {
    totalInvestors: number;
    buyersCount: number;
    sellersCount: number;
    totalVolumeUsd: number;
    buyVolumeUsd: number;
    sellVolumeUsd: number;
  };
}

export interface TraderPastTrade {
  id: string;
  traderId: string;
  traderName: string;
  traderAvatar?: string;
  traderBadge?: string;
  symbol: string;
  assetNameFa: string;
  side: 'LONG' | 'SHORT';
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  takeProfit: number;
  leverage: number;
  positionSizeUsd: number;
  lotSize?: number;
  realizedPnlUsd: number;
  realizedPnlPercent: number;
  outcome: 'WIN' | 'LOSS';
  openedAt: number;
  closedAt: number;
  openedTimeAgoFa: string;
  closedTimeAgoFa: string;
  durationTextFa: string;
  closeReasonFa: string;
  strategyFa: string;
  setupTypeFa?: string;
}

export interface MarketVolumeBreakdown {
  totalVolumeUsd: number;
  buyVolumeUsd: number;
  sellVolumeUsd: number;
  buyPercentage: number;
  sellPercentage: number;
  totalLotsTraded: number;
  totalInvestorsCount: number;
  buyersCount: number;
  sellersCount: number;
  netDeltaUsd: number;
  dominantSide: 'BUYERS' | 'SELLERS' | 'BALANCED';
  volumeBySymbol: Array<{
    symbol: string;
    assetNameFa: string;
    totalVolumeUsd: number;
    buyVolumeUsd: number;
    sellVolumeUsd: number;
    totalLots: number;
    buyersCount: number;
    sellersCount: number;
    buyRatio: number;
  }>;
  recentLargeOrders: Array<{
    id: string;
    investorTypeFa: string;
    symbol: string;
    side: 'BUY' | 'SELL';
    amountUsd: number;
    lotSize: number;
    price: number;
    timeAgoFa: string;
  }>;
}

export interface TraderLivePosition {
  id: string;
  trader: TopTraderProfile;
  symbol: string;
  assetNameFa: string;
  side: 'LONG' | 'SHORT';
  entryPrice: number;
  currentPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2?: number;
  leverage: number;
  positionSizeUsd: number;
  lotSize?: number;
  pnlUsd: number;
  pnlPercent: number;
  status: 'OPEN' | 'CLOSING_TP1' | 'CLOSED_PROFIT' | 'CLOSED_SL';
  timeframe: string;
  openedAt: number;
  openedTimeAgoFa: string;
  rationaleFa: string;
  rationaleEn?: string;
  indicatorsUsed: string[];
  walletAddress: string;
  walletLabelFa?: string;
  blockchainNetwork?: string;
  explorerUrl?: string;
  setupTypeFa?: string;
}

export interface TraderMarketAnalysis {
  id: string;
  trader: TopTraderProfile;
  symbol: string;
  assetNameFa: string;
  titleFa: string;
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  timeframe: string;
  biasConfidence: number; // e.g. 88%
  keySupport: number;
  keyResistance: number;
  targetPrice: number;
  analysisTextFa: string;
  publishedAt: number;
  publishedTimeAgoFa: string;
  likesCount: number;
}

export interface WhaleOrderPrint {
  id: string;
  symbol: string;
  assetNameFa: string;
  side: 'BUY' | 'SELL';
  actionFa: string;
  amountUsd: number;
  assetQuantity: string;
  price: number;
  currentPrice?: number;
  exchange: string;
  whaleEntity: string;
  walletAddress: string;
  walletLabelFa?: string;
  blockchainNetwork?: string;
  explorerUrl?: string;
  timestamp: number;
  timeAgoFa: string;
  type: 'MARKET_ORDER' | 'LIMIT_ABSORPTION' | 'LIQUIDATION' | 'DARK_POOL' | 'STOP_HUNT';
  impactFa: string;
  slippagePips?: number;
}

// ==========================================
// PAPER TRADING BOT AUTOMATION INTERFACES
// ==========================================
export type BotStrategyType = 'PRECISION_SCALP' | 'ICT_SMC_SNIPER' | 'WHALE_COPY_BOT' | 'HYBRID_QUANT';

export interface PaperTradingBotConfig {
  autoPilotEnabled: boolean;
  initialBalance: number;
  balance: number;
  strategy: BotStrategyType;
  riskPercentPerTrade: number; // e.g. 2%
  leverage: number; // e.g. 20x
  maxOpenTrades: number; // e.g. 2
  trailingStopEnabled: boolean;
  autoNewsFilter: boolean;
  soundAlertsEnabled: boolean;
  selectedPairs: string[]; // e.g. ['XAUUSD', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT']
  minConfluenceScore: number; // e.g. 78
  strictSniperMode?: boolean;
  requireMtfAlignment?: boolean;
  minRiskReward?: number;
  cooldownMinutesAfterLoss?: number;
  maxConsecutiveLosses?: number;
}

export interface PaperTradePosition {
  id: string;
  symbol: string;
  assetNameFa: string;
  side: 'LONG' | 'SHORT';
  entryPrice: number;
  currentPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  leverage: number;
  marginUsd: number; // invested margin
  positionSizeUsd: number; // margin * leverage
  lotQuantity: number;
  unrealizedPnlUsd: number;
  unrealizedPnlPercent: number;
  openedAt: number;
  timeframe: string;
  strategyNameFa: string;
  rationaleFa: string;
  isRiskFree: boolean; // if SL moved to breakeven after TP1
}

export interface PaperTradeHistoryItem {
  id: string;
  symbol: string;
  assetNameFa: string;
  side: 'LONG' | 'SHORT';
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  takeProfit: number;
  leverage: number;
  marginUsd: number;
  positionSizeUsd: number;
  realizedPnlUsd: number;
  realizedPnlPercent: number;
  openedAt: number;
  closedAt: number;
  durationText: string;
  closeReason: 'TAKE_PROFIT_1' | 'TAKE_PROFIT_2' | 'STOP_LOSS' | 'MANUAL_CLOSE' | 'TRAILING_STOP';
  closeReasonFa: string;
  strategyNameFa: string;
}

export interface PaperBotStats {
  balance: number;
  equity: number;
  totalRealizedPnl: number;
  totalRealizedPnlPercent: number;
  unrealizedPnl: number;
  winRate: number; // e.g. 78.5
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  profitFactor: number;
  maxDrawdownPercent: number;
  bestTradeUsd: number;
  worstTradeUsd: number;
}


