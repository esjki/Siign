import {
  PaperTradingBotConfig,
  PaperTradePosition,
  PaperTradeHistoryItem,
  PaperBotStats,
  ScalpSignal,
  TradingPairInfo,
} from '../types';
import { isForexSymbol, getPairPrecision } from './signalEngine';

export const DEFAULT_BOT_CONFIG: PaperTradingBotConfig = {
  autoPilotEnabled: true,
  initialBalance: 10000,
  balance: 10000,
  strategy: 'HYBRID_QUANT',
  riskPercentPerTrade: 1,
  leverage: 500, // 1:500 Leverage (ضریب ۱ به ۵۰۰)
  maxOpenTrades: 2,
  trailingStopEnabled: true,
  autoNewsFilter: true,
  soundAlertsEnabled: true,
  selectedPairs: ['XAUUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'EURJPY', 'BTCUSDT', 'ETHUSDT'],
  minConfluenceScore: 80,
  strictSniperMode: true,
  requireMtfAlignment: true,
  minRiskReward: 1.25,
  cooldownMinutesAfterLoss: 15,
  maxConsecutiveLosses: 2,
};

// Seed realistic initial trade history for demo immersion
export function getInitialBotHistory(now: number = Date.now()): PaperTradeHistoryItem[] {
  return [
    {
      id: 'trade_seed_eur',
      symbol: 'EURUSD',
      assetNameFa: 'یورو / دلار (EURUSD)',
      side: 'LONG',
      entryPrice: 1.12350,
      exitPrice: 1.12620,
      stopLoss: 1.12180,
      takeProfit: 1.12620,
      leverage: 500,
      marginUsd: 200,
      positionSizeUsd: 100000,
      realizedPnlUsd: 240.30,
      realizedPnlPercent: 120.15,
      openedAt: now - 25 * 60 * 1000,
      closedAt: now - 12 * 60 * 1000,
      durationText: '۱۳ دقیقه',
      closeReason: 'TAKE_PROFIT_1',
      closeReasonFa: 'تاچ تارگت اول سود (TP1)',
      strategyNameFa: 'اسکلپ شکست سشن لندن EUR/USD (اهرم ۱:۵۰۰)',
    },
    {
      id: 'trade_seed_gbp',
      symbol: 'GBPUSD',
      assetNameFa: 'پوند / دلار (GBPUSD)',
      side: 'SHORT',
      entryPrice: 1.32150,
      exitPrice: 1.31820,
      stopLoss: 1.32320,
      takeProfit: 1.31820,
      leverage: 500,
      marginUsd: 150,
      positionSizeUsd: 75000,
      realizedPnlUsd: 187.50,
      realizedPnlPercent: 125.0,
      openedAt: now - 50 * 60 * 1000,
      closedAt: now - 32 * 60 * 1000,
      durationText: '۱۸ دقیقه',
      closeReason: 'TAKE_PROFIT_2',
      closeReasonFa: 'تاچ تارگت دوم گسترش روند (TP2)',
      strategyNameFa: 'شکار نقدینگی و ریجکت سقف پوند (Cable)',
    },
    {
      id: 'trade_seed_1',
      symbol: 'XAUUSD',
      assetNameFa: 'انس طلا (XAUUSD)',
      side: 'LONG',
      entryPrice: 4141.20,
      exitPrice: 4148.60,
      stopLoss: 4136.50,
      takeProfit: 4148.50,
      leverage: 25,
      marginUsd: 250,
      positionSizeUsd: 6250,
      realizedPnlUsd: 111.60,
      realizedPnlPercent: 44.64,
      openedAt: now - 38 * 60 * 1000,
      closedAt: now - 22 * 60 * 1000,
      durationText: '۱۶ دقیقه',
      closeReason: 'TAKE_PROFIT_1',
      closeReasonFa: 'تاچ تارگت اول سود (TP1)',
      strategyNameFa: 'سوئیپ نقدینگی کف و پولبک OTE (ICT)',
    },
    {
      id: 'trade_seed_2',
      symbol: 'BTCUSDT',
      assetNameFa: 'بیت‌کوین (BTCUSDT)',
      side: 'LONG',
      entryPrice: 77820.0,
      exitPrice: 78640.0,
      stopLoss: 77200.0,
      takeProfit: 78600.0,
      leverage: 15,
      marginUsd: 300,
      positionSizeUsd: 4500,
      realizedPnlUsd: 47.40,
      realizedPnlPercent: 15.80,
      openedAt: now - 72 * 60 * 1000,
      closedAt: now - 45 * 60 * 1000,
      durationText: '۲۷ دقیقه',
      closeReason: 'TAKE_PROFIT_2',
      closeReasonFa: 'تاچ تارگت دوم گسترش روند (TP2)',
      strategyNameFa: 'بریک‌اوت خط مقاومت و جهش دلتا (Orderflow)',
    },
    {
      id: 'trade_seed_3',
      symbol: 'SOLUSDT',
      assetNameFa: 'سولانا (SOLUSDT)',
      side: 'SHORT',
      entryPrice: 191.40,
      exitPrice: 193.10,
      stopLoss: 193.00,
      takeProfit: 187.50,
      leverage: 20,
      marginUsd: 200,
      positionSizeUsd: 4000,
      realizedPnlUsd: -35.50,
      realizedPnlPercent: -17.75,
      openedAt: now - 110 * 60 * 1000,
      closedAt: now - 94 * 60 * 1000,
      durationText: '۱۶ دقیقه',
      closeReason: 'STOP_LOSS',
      closeReasonFa: 'فعال‌شدن حد ضرر مجاز (SL)',
      strategyNameFa: 'اسکلپ واگرایی نزولی در سقف',
    },
    {
      id: 'trade_seed_4',
      symbol: 'XAUUSD',
      assetNameFa: 'انس طلا (XAUUSD)',
      side: 'LONG',
      entryPrice: 4132.80,
      exitPrice: 4142.10,
      stopLoss: 4127.50,
      takeProfit: 4142.00,
      leverage: 30,
      marginUsd: 220,
      positionSizeUsd: 6600,
      realizedPnlUsd: 148.40,
      realizedPnlPercent: 67.45,
      openedAt: now - 180 * 60 * 1000,
      closedAt: now - 150 * 60 * 1000,
      durationText: '۳۰ دقیقه',
      closeReason: 'TAKE_PROFIT_1',
      closeReasonFa: 'تاچ تارگت اول سود (TP1)',
      strategyNameFa: 'واکنش به اوردربلوک صعودی موسسات M1',
    },
    {
      id: 'trade_seed_5',
      symbol: 'ETHUSDT',
      assetNameFa: 'اتریوم (ETHUSDT)',
      side: 'LONG',
      entryPrice: 3450.0,
      exitPrice: 3496.0,
      stopLoss: 3415.0,
      takeProfit: 3495.0,
      leverage: 20,
      marginUsd: 250,
      positionSizeUsd: 5000,
      realizedPnlUsd: 66.70,
      realizedPnlPercent: 26.68,
      openedAt: now - 260 * 60 * 1000,
      closedAt: now - 215 * 60 * 1000,
      durationText: '۴۵ دقیقه',
      closeReason: 'TAKE_PROFIT_1',
      closeReasonFa: 'تاچ تارگت اول سود (TP1)',
      strategyNameFa: 'تثبیت بالای VWAP و تقاطع طلایی EMA',
    },
  ];
}

// Compute comprehensive statistics
export function calculateBotStats(
  config: PaperTradingBotConfig,
  positions: PaperTradePosition[],
  history: PaperTradeHistoryItem[]
): PaperBotStats {
  const unrealizedPnl = positions.reduce((acc, pos) => acc + pos.unrealizedPnlUsd, 0);
  const totalRealizedPnl = history.reduce((acc, item) => acc + item.realizedPnlUsd, 0);
  const balance = config.balance;
  const equity = Number((balance + unrealizedPnl).toFixed(2));
  const totalRealizedPnlPercent = Number(((totalRealizedPnl / Math.max(1, config.initialBalance)) * 100).toFixed(2));

  const winningTrades = history.filter(h => h.realizedPnlUsd > 0).length;
  const losingTrades = history.filter(h => h.realizedPnlUsd < 0).length;
  const totalTrades = history.length;
  const winRate = totalTrades > 0 ? Number(((winningTrades / totalTrades) * 100).toFixed(1)) : 0;

  const grossProfit = history.filter(h => h.realizedPnlUsd > 0).reduce((acc, h) => acc + h.realizedPnlUsd, 0);
  const grossLoss = Math.abs(history.filter(h => h.realizedPnlUsd < 0).reduce((acc, h) => acc + h.realizedPnlUsd, 0));
  const profitFactor = grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : grossProfit > 0 ? 9.99 : 1.0;

  const pnlList = history.map(h => h.realizedPnlUsd);
  const bestTradeUsd = pnlList.length > 0 ? Math.max(...pnlList) : 0;
  const worstTradeUsd = pnlList.length > 0 ? Math.min(...pnlList) : 0;

  // Approximate peak-to-trough drawdown
  let peak = config.initialBalance;
  let running = config.initialBalance;
  let maxDd = 0;
  for (const item of [...history].reverse()) {
    running += item.realizedPnlUsd;
    if (running > peak) peak = running;
    const dd = peak > 0 ? ((peak - running) / peak) * 100 : 0;
    if (dd > maxDd) maxDd = dd;
  }

  return {
    balance: Number(balance.toFixed(2)),
    equity,
    totalRealizedPnl: Number(totalRealizedPnl.toFixed(2)),
    totalRealizedPnlPercent,
    unrealizedPnl: Number(unrealizedPnl.toFixed(2)),
    winRate,
    totalTrades,
    winningTrades,
    losingTrades,
    profitFactor,
    maxDrawdownPercent: Number(maxDd.toFixed(2)),
    bestTradeUsd: Number(bestTradeUsd.toFixed(2)),
    worstTradeUsd: Number(worstTradeUsd.toFixed(2)),
  };
}

export interface AutoPilotBlockReason {
  blocked: boolean;
  reasonFa?: string;
}

// Check if circuit breaker or cooldown is currently active
export function checkAntiLossGuard(
  symbol: string,
  config: PaperTradingBotConfig,
  tradeHistory: PaperTradeHistoryItem[] = [],
  now: number = Date.now(),
  proposedSide?: 'LONG' | 'SHORT'
): AutoPilotBlockReason {
  const lossCooldownMs = Math.max(config.cooldownMinutesAfterLoss ?? 15, 10) * 60 * 1000;
  const flipCooldownMs = 30 * 60 * 1000; // Prevent immediate opposite-direction revenge flips after SL
  const winCooldownMs = 5 * 60 * 1000; // minimum 5m between trades on same symbol to avoid whipsaw

  // 1. Per-symbol anti-revenge & anti-flip cooldown
  const lastForSymbol = tradeHistory.find(t => t.symbol === symbol);
  if (lastForSymbol) {
    const elapsed = now - lastForSymbol.closedAt;
    if (lastForSymbol.realizedPnlUsd < 0) {
      if (elapsed < lossCooldownMs) {
        const remMin = Math.ceil((lossCooldownMs - elapsed) / 60000);
        return {
          blocked: true,
          reasonFa: `محافظ ضدضرر: توقف ${remMin} دقیقه‌ای روی ${symbol} پس از استاپ اخیر`,
        };
      }
      if (proposedSide && proposedSide !== lastForSymbol.side && elapsed < flipCooldownMs) {
        const remMin = Math.ceil((flipCooldownMs - elapsed) / 60000);
        return {
          blocked: true,
          reasonFa: `قفل ضدتله معکوس: جلوگیری از تغییر جهت فوری ${symbol} به مدت ${remMin} دقیقه`,
        };
      }
    }
    if (elapsed < winCooldownMs) {
      return {
        blocked: true,
        reasonFa: `صبر بین معاملات متوالی روی ${symbol}`,
      };
    }
  }

  // 2. Consecutive loss circuit breaker (within last 60 minutes)
  const maxConsecLosses = config.maxConsecutiveLosses ?? 2;
  let consecutiveLosses = 0;
  for (const item of tradeHistory) {
    if (now - item.closedAt > 60 * 60 * 1000) break;
    if (item.realizedPnlUsd < 0) {
      consecutiveLosses++;
    } else if (item.realizedPnlUsd > 0) {
      break;
    }
  }

  if (consecutiveLosses >= maxConsecLosses && tradeHistory[0]) {
    const pauseWindowMs = 15 * 60 * 1000;
    const elapsedSinceLastLoss = now - tradeHistory[0].closedAt;
    if (elapsedSinceLastLoss < pauseWindowMs) {
      const remMin = Math.ceil((pauseWindowMs - elapsedSinceLastLoss) / 60000);
      return {
        blocked: true,
        reasonFa: `ترمز اضطراری فعال (${consecutiveLosses} ضرر متوالی) — استراحت ایمن ${remMin} دقیقه`,
      };
    }
  }

  return { blocked: false };
}

// Evaluate signal and create new trade if strict anti-loss conditions are met
export function evaluateAutoPilotEntry(
  signal: ScalpSignal,
  pair: TradingPairInfo,
  config: PaperTradingBotConfig,
  currentPositions: PaperTradePosition[],
  tradeHistory: PaperTradeHistoryItem[] = []
): PaperTradePosition | null {
  if (!config.autoPilotEnabled) return null;
  if (currentPositions.length >= config.maxOpenTrades) return null;
  if (currentPositions.some(p => p.symbol === signal.pair)) return null;

  // Must be valid actionable signal
  const isBuy = signal.type === 'STRONG_BUY' || signal.type === 'BUY';
  const isSell = signal.type === 'STRONG_SELL' || signal.type === 'SELL';
  if (!isBuy && !isSell) return null;

  // Anti-chop & news checks
  if (signal.marketRegime === 'RANGING_CHOPPY' || signal.marketRegime === 'VOLATILE_NEWS') return null;
  if (config.autoNewsFilter && !signal.newsFilterStatus.safeToTrade) return null;

  // Minimum Confluence Threshold (enforced strictly)
  const effectiveMinScore = Math.max(config.minConfluenceScore, config.strictSniperMode !== false ? 74 : 60);
  if (signal.confluenceScore < effectiveMinScore) return null;

  // Strict Sniper Mode Guards
  const isStrict = config.strictSniperMode !== false;
  const requireMtf = config.requireMtfAlignment ?? true;
  const minRR = Math.min(config.minRiskReward ?? 1.15, 1.15);

  if (isStrict) {
    if (requireMtf && !signal.multiTimeframeStatus.aligned) return null;
    if (signal.riskRewardRatio < minRR) return null;
    const passedCount = signal.confluenceFactors.filter(f => f.passed).length;
    if (passedCount < 5) return null;
  }

  // Strategy-specific technical gate
  const hasFactor = (keyword: string) =>
    signal.confluenceFactors.some(f => f.passed && f.name.includes(keyword));

  if (config.strategy === 'ICT_SMC_SNIPER') {
    if (!hasFactor('اسمارت‌مانی')) return null;
  } else if (config.strategy === 'PRECISION_SCALP') {
    if (!hasFactor('EMA') || (!hasFactor('VWAP') && !hasFactor('ارزش میانگین'))) return null;
  } else if (config.strategy === 'WHALE_COPY_BOT') {
    if (!hasFactor('حجم') && !hasFactor('ایمپالس') && !hasFactor('اسمارت‌مانی')) return null;
  } else if (config.strategy === 'HYBRID_QUANT') {
    const passedCount = signal.confluenceFactors.filter(f => f.passed).length;
    if (isStrict && passedCount < 6 && signal.confluenceScore < 82) return null;
  }

  const side: 'LONG' | 'SHORT' = isBuy ? 'LONG' : 'SHORT';

  // Cooldown & Consecutive-Loss & Anti-Flip Circuit Breaker
  const guard = checkAntiLossGuard(signal.pair, config, tradeHistory, Date.now(), side);
  if (guard.blocked) return null;
  const precision = pair.precision ?? getPairPrecision(signal.pair, signal.entryPrice || signal.currentPrice);
  const entryPrice = Number((signal.entryPrice || signal.currentPrice).toFixed(precision));
  const stopLoss = Number(signal.stopLoss.toFixed(precision));
  const takeProfit1 = Number(signal.tp1.toFixed(precision));
  const takeProfit2 = Number(signal.tp2.toFixed(precision));

  // Position sizing based strictly on risk percentage
  const riskBudgetUsd = config.balance * (config.riskPercentPerTrade / 100);
  const slDeltaPercent = entryPrice > 0 ? Math.abs(entryPrice - stopLoss) / entryPrice : 0.002;
  const safeSlPercent = Math.max(0.0015, slDeltaPercent);

  const positionSizeUsd = Math.min(config.balance * config.leverage, riskBudgetUsd / safeSlPercent);
  const marginUsd = Number(Math.max(1, positionSizeUsd / config.leverage).toFixed(2));

  const isGold = signal.pair === 'XAUUSD' || signal.pair.includes('GOLD');
  const isForex = isForexSymbol(signal.pair);
  const rawUnits = entryPrice > 0 ? positionSizeUsd / entryPrice : 0;
  const lotQuantity = isGold
    ? Number((rawUnits / 100).toFixed(2))
    : isForex
      ? Number((rawUnits / 100000).toFixed(2))
      : Number(rawUnits.toFixed(4));

  const strategyNameFa = signal.confluenceFactors[0]?.name
    ? `اسنایپر ضدضرر • ${signal.confluenceFactors[0].name}`
    : 'سیگنال فوق‌دقیق اسنایپر الگوریتمی';

  return {
    id: `pos_bot_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    symbol: signal.pair,
    assetNameFa: pair.displayName || signal.pair,
    side,
    entryPrice,
    currentPrice: entryPrice,
    stopLoss,
    takeProfit1,
    takeProfit2,
    leverage: config.leverage,
    marginUsd,
    positionSizeUsd: Number((marginUsd * config.leverage).toFixed(2)),
    lotQuantity,
    unrealizedPnlUsd: 0,
    unrealizedPnlPercent: 0,
    openedAt: Date.now(),
    timeframe: signal.timeframe,
    strategyNameFa,
    rationaleFa: signal.aiAnalysisPersian || 'ورود طبق فیلتر فوق‌دقیق ضدضرر ربات',
    isRiskFree: false,
  };
}

// Update position prices, apply early Risk-Free shield & TP1 profit-locking, and detect TP / SL hits
export function updatePositionsOnPriceTick(
  positions: PaperTradePosition[],
  updatedPrices: Record<string, number>,
  trailingStopEnabled: boolean
): {
  updatedPositions: PaperTradePosition[];
  closedTrades: PaperTradeHistoryItem[];
} {
  const updatedPositions: PaperTradePosition[] = [];
  const closedTrades: PaperTradeHistoryItem[] = [];

  for (const pos of positions) {
    const curPrice = updatedPrices[pos.symbol] ?? pos.currentPrice;
    const isLong = pos.side === 'LONG';
    const precision = getPairPrecision(pos.symbol, pos.entryPrice);
    const roundP = (v: number) => Number(v.toFixed(precision));

    // Calculate live unrealized PnL
    const priceDelta = isLong ? (curPrice - pos.entryPrice) : (pos.entryPrice - curPrice);
    const pnlPercent = Number(((priceDelta / pos.entryPrice) * 100 * pos.leverage).toFixed(2));
    const pnlUsd = Number(((pos.marginUsd * pnlPercent) / 100).toFixed(2));

    let shouldClose = false;
    let closeReason: PaperTradeHistoryItem['closeReason'] = 'MANUAL_CLOSE';
    let closeReasonFa = 'بستن دستی';
    let exitPrice = curPrice;
    let updatedStopLoss = pos.stopLoss;
    let isRiskFree = pos.isRiskFree;

    const tp1Distance = Math.abs(pos.takeProfit1 - pos.entryPrice);
    const tp2Distance = Math.abs(pos.takeProfit2 - pos.entryPrice);

    if (isLong) {
      // 1. Check SL / Trailing Stop hit
      if (curPrice <= pos.stopLoss) {
        shouldClose = true;
        if (pos.isRiskFree && pos.stopLoss >= pos.entryPrice) {
          closeReason = 'TRAILING_STOP';
          closeReasonFa = 'بسته‌شدن با قفل سود / ریسک‌فری 🔒';
        } else {
          closeReason = 'STOP_LOSS';
          closeReasonFa = 'فعال‌شدن حد ضرر محافظتی (SL)';
        }
        exitPrice = pos.stopLoss;
      }
      // 2. Check TP2 hit (Full win)
      else if (curPrice >= pos.takeProfit2) {
        shouldClose = true;
        closeReason = 'TAKE_PROFIT_2';
        closeReasonFa = 'تاچ تارگت نهایی سود (TP2)';
        exitPrice = pos.takeProfit2;
      }
      // 3. Check TP1 hit
      else if (curPrice >= pos.takeProfit1) {
        if (trailingStopEnabled) {
          // Lock 45% of TP1 gain immediately; if >= 50% between TP1 & TP2, trail SL to TP1!
          const midwayTp1Tp2 = pos.entryPrice + tp1Distance + (tp2Distance - tp1Distance) * 0.5;
          const lockedLevel = curPrice >= midwayTp1Tp2
            ? pos.takeProfit1
            : roundP(pos.entryPrice + tp1Distance * 0.45);
          if (lockedLevel > updatedStopLoss) {
            updatedStopLoss = lockedLevel;
          }
          isRiskFree = true;
        } else {
          shouldClose = true;
          closeReason = 'TAKE_PROFIT_1';
          closeReasonFa = 'تاچ تارگت اول سود (TP1)';
          exitPrice = pos.takeProfit1;
        }
      }
      // 4. Early Risk-Free Shield at 60% progress toward TP1
      else if (trailingStopEnabled && !isRiskFree && tp1Distance > 0 && (curPrice - pos.entryPrice) >= tp1Distance * 0.6) {
        updatedStopLoss = roundP(pos.entryPrice + tp1Distance * 0.08); // slight profit above breakeven
        isRiskFree = true;
      }
    } else {
      // SHORT
      if (curPrice >= pos.stopLoss) {
        shouldClose = true;
        if (pos.isRiskFree && pos.stopLoss <= pos.entryPrice) {
          closeReason = 'TRAILING_STOP';
          closeReasonFa = 'بسته‌شدن با قفل سود / ریسک‌فری 🔒';
        } else {
          closeReason = 'STOP_LOSS';
          closeReasonFa = 'فعال‌شدن حد ضرر محافظتی (SL)';
        }
        exitPrice = pos.stopLoss;
      } else if (curPrice <= pos.takeProfit2) {
        shouldClose = true;
        closeReason = 'TAKE_PROFIT_2';
        closeReasonFa = 'تاچ تارگت نهایی سود (TP2)';
        exitPrice = pos.takeProfit2;
      } else if (curPrice <= pos.takeProfit1) {
        if (trailingStopEnabled) {
          const midwayTp1Tp2 = pos.entryPrice - tp1Distance - (tp2Distance - tp1Distance) * 0.5;
          const lockedLevel = curPrice <= midwayTp1Tp2
            ? pos.takeProfit1
            : roundP(pos.entryPrice - tp1Distance * 0.45);
          if (lockedLevel < updatedStopLoss) {
            updatedStopLoss = lockedLevel;
          }
          isRiskFree = true;
        } else {
          shouldClose = true;
          closeReason = 'TAKE_PROFIT_1';
          closeReasonFa = 'تاچ تارگت اول سود (TP1)';
          exitPrice = pos.takeProfit1;
        }
      } else if (trailingStopEnabled && !isRiskFree && tp1Distance > 0 && (pos.entryPrice - curPrice) >= tp1Distance * 0.6) {
        updatedStopLoss = roundP(pos.entryPrice - tp1Distance * 0.08);
        isRiskFree = true;
      }
    }

    if (shouldClose) {
      const finalPriceDelta = isLong ? (exitPrice - pos.entryPrice) : (pos.entryPrice - exitPrice);
      const finalPercent = Number(((finalPriceDelta / pos.entryPrice) * 100 * pos.leverage).toFixed(2));
      const rawFinalUsd = Number(((pos.marginUsd * finalPercent) / 100).toFixed(2));
      // Prevent negative slippage beyond margin
      const finalUsd = Math.max(-pos.marginUsd, rawFinalUsd);
      const durationMin = Math.max(1, Math.round((Date.now() - pos.openedAt) / 60000));

      closedTrades.push({
        id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        symbol: pos.symbol,
        assetNameFa: pos.assetNameFa,
        side: pos.side,
        entryPrice: pos.entryPrice,
        exitPrice,
        stopLoss: pos.stopLoss,
        takeProfit: pos.takeProfit1,
        leverage: pos.leverage,
        marginUsd: pos.marginUsd,
        positionSizeUsd: pos.positionSizeUsd,
        realizedPnlUsd: finalUsd,
        realizedPnlPercent: finalPercent,
        openedAt: pos.openedAt,
        closedAt: Date.now(),
        durationText: `${durationMin} دقیقه`,
        closeReason,
        closeReasonFa,
        strategyNameFa: pos.strategyNameFa,
      });
    } else {
      updatedPositions.push({
        ...pos,
        currentPrice: curPrice,
        unrealizedPnlUsd: pnlUsd,
        unrealizedPnlPercent: pnlPercent,
        stopLoss: updatedStopLoss,
        isRiskFree,
      });
    }
  }

  return { updatedPositions, closedTrades };
}
