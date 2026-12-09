import { Candle, ScalpSignal, SignalType, RiskManagementSettings, MarketNewsItem, Timeframe } from '../types';
import { computeAllIndicators, calculateADX, calculateChoppiness, aggregateCandles, calculateEMA } from './indicators';

export const FOREX_5_DECIMALS = new Set(['EURUSD', 'GBPUSD', 'AUDUSD', 'USDCAD', 'USDCHF']);
export const FOREX_3_DECIMALS = new Set(['USDJPY', 'EURJPY']);

export function isForexSymbol(pair: string): boolean {
  const sym = pair.toUpperCase();
  return FOREX_5_DECIMALS.has(sym) || FOREX_3_DECIMALS.has(sym);
}

export function getPairPrecision(pair: string, price: number = 0): number {
  const sym = pair.toUpperCase();
  if (FOREX_3_DECIMALS.has(sym)) return 3;
  if (FOREX_5_DECIMALS.has(sym)) return 5;
  if (price > 0 && price < 5) return 4;
  return 2;
}

export interface PositionMetrics {
  lotSize: number;
  formattedVolume: string;
  positionSizeUsd: number;
  requiredMarginUsd: number;
  riskAmountUsd: number;
  leverage: number;
  slAccountLossPct: number;
  tp1AccountProfitPct: number;
  tp2AccountProfitPct: number;
  slPriceMovePct: number;
  tp1PriceMovePct: number;
  tp2PriceMovePct: number;
  slMarginRoiPct: number;
  tp1MarginRoiPct: number;
  tp2MarginRoiPct: number;
}

export function calculatePositionMetrics(params: {
  pair: string;
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  accountBalance: number;
  riskPercentagePerTrade: number;
  leverage: number;
}): PositionMetrics {
  const sym = params.pair.toUpperCase();
  const entry = Math.max(1e-9, params.entryPrice);
  const balance = Math.max(10, params.accountBalance || 1000);
  const riskPct = Math.max(0.1, params.riskPercentagePerTrade || 1);
  const leverage = Math.max(1, Math.min(2000, Math.round(params.leverage || 500)));

  const slDist = Math.abs(entry - params.stopLoss);
  const tp1Dist = Math.abs(params.tp1 - entry);
  const tp2Dist = Math.abs(params.tp2 - entry);

  const slFrac = slDist > 0 ? slDist / entry : 0.002;
  const tp1Frac = tp1Dist / entry;
  const tp2Frac = tp2Dist / entry;

  const targetRiskUsd = balance * (riskPct / 100);
  const uncappedNotionalUsd = slFrac > 0 ? targetRiskUsd / slFrac : balance;
  const maxNotionalUsd = balance * leverage;
  const positionSizeUsd = Math.min(maxNotionalUsd, uncappedNotionalUsd);
  const requiredMarginUsd = positionSizeUsd / leverage;
  const actualRiskUsd = positionSizeUsd * slFrac;

  const isGold = sym === 'XAUUSD' || sym.includes('GOLD');
  const isForex = isForexSymbol(sym);

  let lotSize = 0;
  let formattedVolume = '';
  if (isGold) {
    const ounces = positionSizeUsd / entry;
    lotSize = Number(Math.max(0.01, ounces / 100).toFixed(2));
    formattedVolume = `${lotSize.toFixed(2)} Lot`;
  } else if (isForex) {
    let rawLots = 0;
    if (sym.endsWith('USD')) {
      rawLots = (positionSizeUsd / entry) / 100000;
    } else if (sym.startsWith('USD')) {
      rawLots = positionSizeUsd / 100000;
    } else {
      // Cross pair (e.g. EURJPY) -> approximate USD contract value via EURUSD ~1.09
      rawLots = positionSizeUsd / 109000;
    }
    lotSize = Number(Math.max(0.01, rawLots).toFixed(2));
    formattedVolume = `${lotSize.toFixed(2)} Lot`;
  } else {
    const units = positionSizeUsd / entry;
    lotSize = units < 1 ? Number(units.toFixed(4)) : Number(units.toFixed(2));
    const baseAsset = sym.replace(/USDT$|USD$/i, '');
    formattedVolume = `${lotSize} ${baseAsset || 'واحد'}`;
  }

  const slAccountLossPct = Number(((actualRiskUsd / balance) * 100).toFixed(2));
  const tp1AccountProfitPct = Number((((positionSizeUsd * tp1Frac) / balance) * 100).toFixed(2));
  const tp2AccountProfitPct = Number((((positionSizeUsd * tp2Frac) / balance) * 100).toFixed(2));

  const slPriceMovePct = Number((slFrac * 100).toFixed(2));
  const tp1PriceMovePct = Number((tp1Frac * 100).toFixed(2));
  const tp2PriceMovePct = Number((tp2Frac * 100).toFixed(2));

  return {
    lotSize,
    formattedVolume,
    positionSizeUsd: Number(positionSizeUsd.toFixed(2)),
    requiredMarginUsd: Number(requiredMarginUsd.toFixed(2)),
    riskAmountUsd: Number(actualRiskUsd.toFixed(2)),
    leverage,
    slAccountLossPct,
    tp1AccountProfitPct,
    tp2AccountProfitPct,
    slPriceMovePct,
    tp1PriceMovePct,
    tp2PriceMovePct,
    slMarginRoiPct: Number((slFrac * 100 * leverage).toFixed(1)),
    tp1MarginRoiPct: Number((tp1Frac * 100 * leverage).toFixed(1)),
    tp2MarginRoiPct: Number((tp2Frac * 100 * leverage).toFixed(1)),
  };
}

export interface HigherTimeframeContext {
  candles15m?: Candle[];
  candles1h?: Candle[];
}

export function generate1MinuteSignal(
  candles: Candle[],
  pair: string,
  riskSettings: RiskManagementSettings,
  recentNews: MarketNewsItem[] = [],
  timeframe: Timeframe = '1m',
  higherTfContext?: HigherTimeframeContext
): ScalpSignal {
  if (candles.length < 30) {
    const currentPrice = candles[candles.length - 1]?.close || 65000;
    return createNeutralSignal(pair, currentPrice, riskSettings, `داده‌های ناکافی برای ساخت سیگنال تایم‌فریم ${timeframe}`, timeframe);
  }

  const precision = getPairPrecision(pair, candles[candles.length - 1].close);
  const roundPrice = (val: number) => Number(val.toFixed(precision));
  const isForex = isForexSymbol(pair);
  const fmtDisplay = (val: number) => (isForex ? val.toFixed(precision) : `$${val.toFixed(precision)}`);

  // Separate confirmed closed candles from the still-forming live candle to prevent wick fakeouts
  const liveCandle = candles[candles.length - 1];
  const closedCandle = candles[candles.length - 2];
  const prevClosedCandle = candles[candles.length - 3];
  const currentPrice = liveCandle.close;

  const closedHistory = candles.slice(0, -1);
  const recentClosed20 = closedHistory.slice(-20);
  const nonFlatCount = recentClosed20.filter(c => c.high > c.low || c.open !== c.close).length;

  // Reject illiquid / staircase / dead 1m feeds before indicators distort ADX or ATR
  if (recentClosed20.length >= 15 && nonFlatCount < Math.ceil(recentClosed20.length * 0.55)) {
    return createNeutralSignal(
      pair,
      currentPrice,
      riskSettings,
      `فیلتر ضدضرر فعال: دیتای کندلی اخیر ${pair} کم‌تحرک یا فلت است (${nonFlatCount}/${recentClosed20.length} کندل فعال)؛ ورود مسدود شد.`,
      timeframe
    );
  }

  const closedIndicators = computeAllIndicators(closedHistory);
  const indicators = computeAllIndicators(candles);

  // Market Regime & Trend-Strength Diagnostics (Anti-Chop Shield)
  const adxData = calculateADX(closedHistory, 14);
  const chopIndex = calculateChoppiness(closedHistory, 14);
  const atr = Math.max(indicators.atr, currentPrice * (isForex ? 0.00045 : 0.0008));

  // Check breaking news impact
  const breakingHighImpactNews = recentNews.find(
    n => n.impact === 'HIGH' && (Date.now() - n.timestamp) < 30 * 60 * 1000
  );

  const averageSentiment = recentNews.length > 0
    ? recentNews.reduce((acc, n) => acc + n.sentimentScore, 0) / recentNews.length
    : 0;

  // News Volatility Trap Check
  const isNewsTrap = breakingHighImpactNews !== undefined && riskSettings.autoNewsFilter;

  // 1. Trend & EMA Structure (confirmed on closed candle + live hold)
  const isEmaBullish = closedIndicators.ema9 > closedIndicators.ema21 && indicators.ema9 > indicators.ema21;
  const isEmaStrongBullish = isEmaBullish && indicators.ema21 > indicators.ema50 && currentPrice > indicators.ema21;
  const isEmaBearish = closedIndicators.ema9 < closedIndicators.ema21 && indicators.ema9 < indicators.ema21;
  const isEmaStrongBearish = isEmaBearish && indicators.ema21 < indicators.ema50 && currentPrice < indicators.ema21;

  // Strict directional VWAP / Value confirmation (Forex falls back to EMA50 + EMA9 slope if volume is synthetic/zero)
  const zeroVolCount = recentClosed20.filter(c => !Number.isFinite(c.volume) || c.volume <= 0).length;
  const hasReliableVolume = !isForex && zeroVolCount <= 4;

  const isPriceStrictlyAboveVwap = hasReliableVolume
    ? ((closedCandle.close > closedIndicators.vwap && currentPrice > indicators.vwap) ||
       (closedCandle.close > indicators.ema50 && currentPrice > indicators.ema50 && indicators.ema9 >= closedIndicators.ema9))
    : (closedCandle.close > indicators.ema50 && currentPrice > indicators.ema50 && indicators.ema9 >= closedIndicators.ema9);

  const isPriceStrictlyBelowVwap = hasReliableVolume
    ? ((closedCandle.close < closedIndicators.vwap && currentPrice < indicators.vwap) ||
       (closedCandle.close < indicators.ema50 && currentPrice < indicators.ema50 && indicators.ema9 <= closedIndicators.ema9))
    : (closedCandle.close < indicators.ema50 && currentPrice < indicators.ema50 && indicators.ema9 <= closedIndicators.ema9);

  // 2. Momentum & Oscillators (allow pullback continuation hooks & fresh histogram flips)
  const isRsiHealthyBull = indicators.rsi >= 45 && indicators.rsi <= 67;
  const isRsiOversoldBounce = closedIndicators.rsi < 46 && closedCandle.close > closedCandle.open && indicators.rsi > closedIndicators.rsi;
  const isRsiHealthyBear = indicators.rsi <= 55 && indicators.rsi >= 32;
  const isRsiOverboughtRejection = closedIndicators.rsi > 54 && closedCandle.close < closedCandle.open && indicators.rsi < closedIndicators.rsi;

  const isMacdBullish =
    (indicators.macd.histogram > 0 && (indicators.macd.macd >= indicators.macd.signal || indicators.macd.histogram > closedIndicators.macd.histogram)) ||
    (indicators.macd.macd > 0 && indicators.macd.histogram >= closedIndicators.macd.histogram);
  const isMacdBearish =
    (indicators.macd.histogram < 0 && (indicators.macd.macd <= indicators.macd.signal || indicators.macd.histogram < closedIndicators.macd.histogram)) ||
    (indicators.macd.macd < 0 && indicators.macd.histogram <= closedIndicators.macd.histogram);

  // 3. Stochastics + Directional Movement (DI+ vs DI-)
  const isStochBullish = (indicators.stochK > indicators.stochD || indicators.stochK > closedIndicators.stochK || indicators.stochK < 45) && indicators.stochK < 86;
  const isStochOversoldTurn = indicators.stochK < 42 && indicators.stochK >= closedIndicators.stochK;
  const isDiBullish = adxData.plusDI > adxData.minusDI + 0.5;

  const isStochBearish = (indicators.stochK < indicators.stochD || indicators.stochK < closedIndicators.stochK || indicators.stochK > 55) && indicators.stochK > 14;
  const isStochOverboughtTurn = indicators.stochK > 58 && indicators.stochK <= closedIndicators.stochK;
  const isDiBearish = adxData.minusDI > adxData.plusDI + 0.5;

  // 4. Closed-Candle Price Action & Volume / Impulse Confirmation
  const closedBody = Math.abs(closedCandle.close - closedCandle.open);
  const closedRange = Math.max(1e-9, closedCandle.high - closedCandle.low);
  const closedUpperWick = closedCandle.high - Math.max(closedCandle.open, closedCandle.close);
  const closedLowerWick = Math.min(closedCandle.open, closedCandle.close) - closedCandle.low;

  const avgVolume = recentClosed20.reduce((a, c) => a + c.volume, 0) / Math.max(1, recentClosed20.length);
  const isBullishImpulse =
    closedCandle.close > closedCandle.open &&
    ((closedBody >= atr * 0.28 && closedUpperWick <= closedBody * 0.85) || closedLowerWick >= closedBody * 1.1);
  const isBearishImpulse =
    closedCandle.close < closedCandle.open &&
    ((closedBody >= atr * 0.28 && closedLowerWick <= closedBody * 0.85) || closedUpperWick >= closedBody * 1.1);

  const isVolumeHealthyBull = hasReliableVolume
    ? (closedCandle.volume >= avgVolume * 0.9 || liveCandle.volume >= avgVolume * 0.95)
    : isBullishImpulse;
  const isVolumeHealthyBear = hasReliableVolume
    ? (closedCandle.volume >= avgVolume * 0.9 || liveCandle.volume >= avgVolume * 0.95)
    : isBearishImpulse;
  const isVolumeSurge = hasReliableVolume && (closedCandle.volume > avgVolume * 1.35 || liveCandle.volume > avgVolume * 1.45);

  const isBullishHammer = closedLowerWick > closedBody * 1.4 && closedUpperWick < closedBody * 0.6 && closedCandle.close >= (closedCandle.high + closedCandle.low) / 2;
  const isBearishPinBar = closedUpperWick > closedBody * 1.4 && closedLowerWick < closedBody * 0.6 && closedCandle.close <= (closedCandle.high + closedCandle.low) / 2;
  const isBullishEngulfing = closedCandle.close > closedCandle.open && prevClosedCandle.close < prevClosedCandle.open && closedCandle.close > prevClosedCandle.open && closedBody >= atr * 0.4;
  const isBearishEngulfing = closedCandle.close < closedCandle.open && prevClosedCandle.close > prevClosedCandle.open && closedCandle.close < prevClosedCandle.open && closedBody >= atr * 0.4;
  const isCleanBullishCandle =
    closedCandle.close > closedCandle.open &&
    (closedBody / closedRange) >= 0.36 &&
    closedUpperWick <= closedBody * 0.95 &&
    closedCandle.close >= (closedCandle.high + closedCandle.low) / 2;
  const isCleanBearishCandle =
    closedCandle.close < closedCandle.open &&
    (closedBody / closedRange) >= 0.36 &&
    closedLowerWick <= closedBody * 0.95 &&
    closedCandle.close <= (closedCandle.high + closedCandle.low) / 2;

  // 5. Smart Money Concept / Liquidity Sweeps (strictly ATR-normalized & invalidation-checked)
  const sweepWindowStartTime = candles[Math.max(0, candles.length - 7)]?.time || 0;
  const recentBullishSweep = indicators.liquiditySweeps.some(s => {
    if (s.type !== 'SELL_SIDE' || s.time < sweepWindowStartTime) return false;
    const sweepIdx = candles.findIndex(c => c.time === s.time);
    if (sweepIdx < 0) return false;
    const sweepCandle = candles[sweepIdx];
    const lowerWick = Math.min(sweepCandle.open, sweepCandle.close) - sweepCandle.low;
    if (lowerWick < atr * 0.35) return false;
    const invalidated = candles.slice(sweepIdx + 1).some(c => c.close < s.price);
    return !invalidated && currentPrice > s.price && closedCandle.close >= prevClosedCandle.low;
  });

  const recentBearishSweep = indicators.liquiditySweeps.some(s => {
    if (s.type !== 'BUY_SIDE' || s.time < sweepWindowStartTime) return false;
    const sweepIdx = candles.findIndex(c => c.time === s.time);
    if (sweepIdx < 0) return false;
    const sweepCandle = candles[sweepIdx];
    const upperWick = sweepCandle.high - Math.max(sweepCandle.open, sweepCandle.close);
    if (upperWick < atr * 0.35) return false;
    const invalidated = candles.slice(sweepIdx + 1).some(c => c.close > s.price);
    return !invalidated && currentPrice < s.price && closedCandle.close <= prevClosedCandle.high;
  });

  // Strictly validate Order Blocks (recent window & meaningful size)
  const smcWindowStart = candles[Math.max(0, candles.length - 25)]?.time || 0;
  const nearBullishOb = indicators.orderBlocks.some(
    ob =>
      ob.type === 'BULLISH' &&
      ob.time >= smcWindowStart &&
      (ob.high - ob.low) >= atr * 0.25 &&
      currentPrice >= ob.low &&
      currentPrice <= ob.high + atr * 0.45 &&
      closedCandle.close >= ob.low
  );
  const nearBearishOb = indicators.orderBlocks.some(
    ob =>
      ob.type === 'BEARISH' &&
      ob.time >= smcWindowStart &&
      (ob.high - ob.low) >= atr * 0.25 &&
      currentPrice <= ob.high &&
      currentPrice >= ob.low - atr * 0.45 &&
      closedCandle.close <= ob.high
  );
  const nearBullishFvg = indicators.fairValueGaps.some(
    fvg =>
      fvg.type === 'BULLISH' &&
      fvg.time >= smcWindowStart &&
      (fvg.top - fvg.bottom) >= atr * 0.2 &&
      currentPrice >= fvg.bottom - atr * 0.2 &&
      currentPrice <= fvg.top + atr * 0.35
  );
  const nearBearishFvg = indicators.fairValueGaps.some(
    fvg =>
      fvg.type === 'BEARISH' &&
      fvg.time >= smcWindowStart &&
      (fvg.top - fvg.bottom) >= atr * 0.2 &&
      currentPrice <= fvg.top + atr * 0.2 &&
      currentPrice >= fvg.bottom - atr * 0.35
  );
  const hasBullishSmc = recentBullishSweep || nearBullishOb || nearBullishFvg;
  const hasBearishSmc = recentBearishSweep || nearBearishOb || nearBearishFvg;

  // 6. True Multi-Timeframe OHLCV Trend Aggregation (5m, 15m & Macro 1H)
  const candles5m = aggregateCandles(closedHistory, 5);
  const candles15mAgg = aggregateCandles(closedHistory, 15);

  let tf5mTrend: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
  if (timeframe === '5m' || timeframe === '15m' || timeframe === '30m' || timeframe === '1h') {
    tf5mTrend = isEmaBullish ? 'BULLISH' : isEmaBearish ? 'BEARISH' : 'NEUTRAL';
  } else if (candles5m.length >= 8) {
    const closes5m = candles5m.map(c => c.close);
    const ema5_5m = calculateEMA(closes5m, 5);
    const ema12_5m = calculateEMA(closes5m, 12);
    const last5m = closes5m[closes5m.length - 1];
    const e5 = ema5_5m[ema5_5m.length - 1];
    const prevE5 = ema5_5m[ema5_5m.length - 2] ?? e5;
    const e12 = ema12_5m[ema12_5m.length - 1];
    if (e5 > e12 && e5 >= prevE5 && last5m >= e5 && currentPrice >= e12) tf5mTrend = 'BULLISH';
    else if (e5 < e12 && e5 <= prevE5 && last5m <= e5 && currentPrice <= e12) tf5mTrend = 'BEARISH';
  } else {
    tf5mTrend = isEmaStrongBullish ? 'BULLISH' : isEmaStrongBearish ? 'BEARISH' : 'NEUTRAL';
  }

  let tf15mTrend: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
  const ext15m = higherTfContext?.candles15m;
  if (ext15m && ext15m.length >= 35) {
    const ind15 = computeAllIndicators(ext15m.slice(0, -1));
    const adx15 = calculateADX(ext15m.slice(0, -1), 14);
    if (ind15.ema9 > ind15.ema21 && currentPrice > ind15.ema50 && adx15.plusDI > adx15.minusDI && adx15.adx >= 17) {
      tf15mTrend = 'BULLISH';
    } else if (ind15.ema9 < ind15.ema21 && currentPrice < ind15.ema50 && adx15.minusDI > adx15.plusDI && adx15.adx >= 17) {
      tf15mTrend = 'BEARISH';
    }
  } else if (timeframe === '15m') {
    tf15mTrend = (isEmaStrongBullish && isDiBullish && adxData.adx >= 17)
      ? 'BULLISH'
      : (isEmaStrongBearish && isDiBearish && adxData.adx >= 17)
        ? 'BEARISH'
        : 'NEUTRAL';
  } else if (candles15mAgg.length >= 6) {
    const closes15m = candles15mAgg.map(c => c.close);
    const ema3_15m = calculateEMA(closes15m, 3);
    const ema6_15m = calculateEMA(closes15m, 6);
    const last15m = closes15m[closes15m.length - 1];
    const e3 = ema3_15m[ema3_15m.length - 1];
    const prevE3 = ema3_15m[ema3_15m.length - 2] ?? e3;
    const e6 = ema6_15m[ema6_15m.length - 1];
    if (e3 > e6 && e3 >= prevE3 && last15m >= e6 && currentPrice >= indicators.ema50) tf15mTrend = 'BULLISH';
    else if (e3 < e6 && e3 <= prevE3 && last15m <= e6 && currentPrice <= indicators.ema50) tf15mTrend = 'BEARISH';
  } else {
    tf15mTrend = (isEmaStrongBullish && currentPrice > indicators.ema50)
      ? 'BULLISH'
      : (isEmaStrongBearish && currentPrice < indicators.ema50)
        ? 'BEARISH'
        : 'NEUTRAL';
  }

  let tf1hTrend: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
  let tf1hRsi = 50;
  let tf1hChop = 45;
  let tf1hAdxVal = 25;
  let tf4hTrend: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
  let wallHi1h = -Infinity;
  let wallLo1h = Infinity;
  const ext1h = higherTfContext?.candles1h;
  if (ext1h && ext1h.length >= 35) {
    const ext1hClosed = ext1h.slice(0, -1);
    const ind1h = computeAllIndicators(ext1hClosed);
    const prevInd1h = ext1hClosed.length >= 36 ? computeAllIndicators(ext1hClosed.slice(0, -1)) : ind1h;
    const adx1h = calculateADX(ext1hClosed, 14);
    tf1hChop = calculateChoppiness(ext1hClosed, 14);
    tf1hAdxVal = adx1h.adx;
    tf1hRsi = ind1h.rsi;
    const lookback24h = ext1hClosed.slice(-24);
    wallHi1h = Math.max(...lookback24h.map(c => c.high));
    wallLo1h = Math.min(...lookback24h.map(c => c.low));

    if (
      ind1h.ema9 > ind1h.ema21 &&
      ind1h.ema21 > ind1h.ema50 &&
      ind1h.ema21 >= prevInd1h.ema21 &&
      currentPrice > ind1h.ema50 &&
      currentPrice > ind1h.ema21 &&
      adx1h.plusDI > adx1h.minusDI + 1.0 &&
      adx1h.adx >= 21
    ) {
      tf1hTrend = 'BULLISH';
    } else if (
      ind1h.ema9 < ind1h.ema21 &&
      ind1h.ema21 < ind1h.ema50 &&
      ind1h.ema21 <= prevInd1h.ema21 &&
      currentPrice < ind1h.ema50 &&
      currentPrice < ind1h.ema21 &&
      adx1h.minusDI > adx1h.plusDI + 1.0 &&
      adx1h.adx >= 21
    ) {
      tf1hTrend = 'BEARISH';
    }

    // Aggregate 4H macro structure from 1H closed candles
    const candles4h = aggregateCandles(ext1hClosed, 4);
    if (candles4h.length >= 22) {
      const ind4h = computeAllIndicators(candles4h);
      if (ind4h.ema9 > ind4h.ema21 && closedCandle.close > ind4h.ema21) {
        tf4hTrend = 'BULLISH';
      } else if (ind4h.ema9 < ind4h.ema21 && closedCandle.close < ind4h.ema21) {
        tf4hTrend = 'BEARISH';
      }
    }
  }

  // 40-bar & 60-bar Swing Range Position & Pullback-to-Value Diagnostics (Anti-Top & Anti-Bottom Shield)
  const lookback40 = candles.slice(-41, -1);
  const hi40 = Math.max(...lookback40.map(c => c.high));
  const lo40 = Math.min(...lookback40.map(c => c.low));
  const lookback60 = closedHistory.slice(-60);
  const hi60 = Math.max(...lookback60.map(c => c.high));
  const lo60 = Math.min(...lookback60.map(c => c.low));
  const structuralWallHi = Number.isFinite(wallHi1h) && wallHi1h > 0 ? Math.max(hi60, wallHi1h) : hi60;
  const structuralWallLo = Number.isFinite(wallLo1h) && wallLo1h < Infinity ? Math.min(lo60, wallLo1h) : lo60;
  const rangePos40 = (closedCandle.close - lo40) / Math.max(1e-9, hi40 - lo40);

  const recent6Closed = closedHistory.slice(-6);
  const greenCount6 = recent6Closed.filter(c => c.close > c.open).length;
  const redCount6 = recent6Closed.filter(c => c.close < c.open).length;
  const hasPullbackToValueLong = closedHistory.slice(-4).some(c => c.low <= indicators.ema21 + atr * 0.45);
  const hasPullbackToValueShort = closedHistory.slice(-4).some(c => c.high >= indicators.ema21 - atr * 0.45);

  // EMA21 slope confirmation & blow-off climax candle guard
  const isEma21Rising = indicators.ema21 > closedIndicators.ema21;
  const isEma21Falling = indicators.ema21 < closedIndicators.ema21;
  const isClimaxCandle = closedRange > atr * 1.95 || closedBody > atr * 1.65;
  const isTinyDoji = closedBody < atr * 0.22;

  // Anti-Chop, Anti-Chasing & Blow-off Exhaustion Safety Checks (including 1H regime)
  const isStrongTrendRegime = adxData.adx >= 21 && adxData.adx <= 50 && chopIndex <= 54 && tf1hChop <= 55;
  const is1hRegimeBad = Boolean(ext1h && ext1h.length >= 35 && (tf1hChop > 56.5 || tf1hAdxVal < 21 || tf1hAdxVal > 56));
  const isChoppyMarket = (chopIndex > 55.5) || adxData.adx < 20 || adxData.adx > 52 || is1hRegimeBad;
  const isDeadVolatility = indicators.bollinger.bandwidth < (isForex ? 0.03 : 0.05) && !hasBullishSmc && !hasBearishSmc;
  const isBullishOverextended =
    indicators.rsi > 68 ||
    tf1hRsi > 70 ||
    (currentPrice - indicators.ema21) > atr * 1.65 ||
    (currentPrice - indicators.ema50) > atr * 2.8 ||
    greenCount6 >= 5 ||
    rangePos40 > 0.86 ||
    (rangePos40 > 0.78 && (currentPrice - indicators.ema21) > atr * 0.95);
  const isBearishOverextended =
    indicators.rsi < 32 ||
    tf1hRsi < 30 ||
    (indicators.ema21 - currentPrice) > atr * 1.65 ||
    (indicators.ema50 - currentPrice) > atr * 2.8 ||
    redCount6 >= 5 ||
    rangePos40 < 0.14 ||
    (rangePos40 < 0.22 && (indicators.ema21 - currentPrice) > atr * 0.95);
  const hasBearishRejectionWick = closedUpperWick > closedBody * 1.0 && closedUpperWick > atr * 0.4;
  const hasBullishRejectionWick = closedLowerWick > closedBody * 1.0 && closedLowerWick > atr * 0.4;

  // Build Strict Confluence Factors for Bullish (BUY) — exact 100-point scale
  const buyFactors = [
    {
      name: 'همگرایی روند EMA (9/21/50)',
      description: isEmaStrongBullish ? 'آرایش صعودی کامل ۳ گانه EMA 9/21/50' : 'شیب صعودی تاییدشده EMA 9 بالای EMA 21',
      passed: isEmaBullish && (indicators.ema21 >= indicators.ema50 || currentPrice > indicators.ema50),
      weight: isEmaStrongBullish ? 16 : 12,
    },
    {
      name: hasReliableVolume ? 'تثبیت قطعی بالای VWAP / EMA50' : 'تثبیت بالای ارزش میانگین و EMA50',
      description: isPriceStrictlyAboveVwap
        ? (hasReliableVolume ? 'کلوز کندل و قیمت لحظه‌ای بالای خط ارزش' : 'کلوز کندل و قیمت بالای خط میانی EMA50 با شیب صعودی')
        : 'قیمت زیر محدوده ارزش و نیازمند تثبیت خریداران',
      passed: isPriceStrictlyAboveVwap,
      weight: 12,
    },
    {
      name: 'هم‌جهتی مومنتوم (RSI + MACD)',
      description: isRsiOversoldBounce ? 'بازگشت قوی RSI از اشباع فروش با تایید کندلی' : 'مومنتوم سالم RSI همراه با شیب صعودی MACD',
      passed: (isRsiHealthyBull && isMacdBullish) || (isRsiOversoldBounce && indicators.macd.histogram >= closedIndicators.macd.histogram),
      weight: 16,
    },
    {
      name: 'قدرت روند ADX و استوکاستیک',
      description: `ADX=${adxData.adx} | تسلط خریداران (+DI > -DI) و شیب استوکاستیک`,
      passed: adxData.adx >= 18 && adxData.adx <= 54 && ((isDiBullish && (isStochBullish || isStochOversoldTurn)) || (adxData.adx >= 22 && isDiBullish) || isStochOversoldTurn),
      weight: 12,
    },
    {
      name: 'تایید کندل بسته‌شده (Price Action)',
      description: isBullishHammer ? 'چکش صعودی تاییدشده روی کندل بسته' : isBullishEngulfing ? 'کندل پوشای صعودی (Engulfing)' : 'کندل بسته قدرتمند صعودی بدون شدوی برگشتی',
      passed: (isBullishHammer || isBullishEngulfing || isCleanBullishCandle) && !hasBearishRejectionWick,
      weight: 12,
    },
    {
      name: hasReliableVolume ? 'تایید حجم واقعی معاملات (Volume)' : 'قدرت بادی و ایمپالس واقعی کندل',
      description: isVolumeSurge
        ? 'جهش سنگین حجم خرید بالاتر از ۱.۳۵ برابر میانگین'
        : hasReliableVolume
          ? 'حجم معاملاتی فعال هم‌راستا با میانگین ۲۰ کندل اخیر'
          : 'ایمپالس بدنه صعودی تاییدشده نسبت به ATR بدون شدوی بالا',
      passed: isVolumeHealthyBull,
      weight: 10,
    },
    {
      name: 'اسمارت‌مانی و نقدینگی (SMC / Pullback)',
      description: recentBullishSweep ? 'شکار نقدینگی کف تاییدشده (Sell-Side Sweep)' : nearBullishOb ? 'پولبک و واکنش دقیق به Order Block حمایتی' : hasPullbackToValueLong ? 'پولبک سالم به ناحیه ارزش EMA21' : 'واکنش به گپ ارزش منصفانه صعودی (FVG)',
      passed: hasBullishSmc || (hasPullbackToValueLong && rangePos40 >= 0.24 && rangePos40 <= 0.76),
      weight: 10,
    },
    {
      name: 'هم‌سویی تایم‌فریم‌های بالاتر (MTF + 1H)',
      description: `روند 5M: ${tf5mTrend} | 15M: ${tf15mTrend} | 1H: ${tf1hTrend}`,
      passed: tf5mTrend === 'BULLISH' && tf15mTrend === 'BULLISH' && tf1hTrend !== 'BEARISH',
      weight: 12,
    },
  ];

  // Build Strict Confluence Factors for Bearish (SELL) — exact 100-point scale
  const sellFactors = [
    {
      name: 'همگرایی روند EMA (9/21/50)',
      description: isEmaStrongBearish ? 'آرایش نزولی کامل ۳ گانه EMA 9/21/50' : 'شیب نزولی تاییدشده EMA 9 زیر EMA 21',
      passed: isEmaBearish && (indicators.ema21 <= indicators.ema50 || currentPrice < indicators.ema50),
      weight: isEmaStrongBearish ? 16 : 12,
    },
    {
      name: hasReliableVolume ? 'تثبیت قطعی زیر VWAP / EMA50' : 'تثبیت زیر ارزش میانگین و EMA50',
      description: isPriceStrictlyBelowVwap
        ? (hasReliableVolume ? 'کلوز کندل و قیمت لحظه‌ای زیر خط ارزش' : 'کلوز کندل و قیمت زیر خط میانی EMA50 با شیب نزولی')
        : 'قیمت بالای محدوده ارزش و نیازمند شکست فروشندگان',
      passed: isPriceStrictlyBelowVwap,
      weight: 12,
    },
    {
      name: 'هم‌جهتی مومنتوم (RSI + MACD)',
      description: isRsiOverboughtRejection ? 'ریزش RSI از اشباع خرید با تایید کندلی' : 'مومنتوم نزولی RSI همراه با شیب منفی MACD',
      passed: (isRsiHealthyBear && isMacdBearish) || (isRsiOverboughtRejection && indicators.macd.histogram <= closedIndicators.macd.histogram),
      weight: 16,
    },
    {
      name: 'قدرت روند ADX و استوکاستیک',
      description: `ADX=${adxData.adx} | تسلط فروشندگان (-DI > +DI) و شیب استوکاستیک`,
      passed: adxData.adx >= 18 && adxData.adx <= 54 && ((isDiBearish && (isStochBearish || isStochOverboughtTurn)) || (adxData.adx >= 22 && isDiBearish) || isStochOverboughtTurn),
      weight: 12,
    },
    {
      name: 'تایید کندل بسته‌شده (Price Action)',
      description: isBearishPinBar ? 'پین‌بار نزولی تاییدشده روی کندل بسته' : isBearishEngulfing ? 'کندل پوشای نزولی (Engulfing)' : 'کندل بسته قدرتمند نزولی بدون شدوی برگشتی',
      passed: (isBearishPinBar || isBearishEngulfing || isCleanBearishCandle) && !hasBullishRejectionWick,
      weight: 12,
    },
    {
      name: hasReliableVolume ? 'تایید حجم واقعی معاملات (Volume)' : 'قدرت بادی و ایمپالس واقعی کندل',
      description: isVolumeSurge
        ? 'جهش سنگین حجم فروش بالاتر از ۱.۳۵ برابر میانگین'
        : hasReliableVolume
          ? 'حجم معاملاتی فعال هم‌راستا با میانگین ۲۰ کندل اخیر'
          : 'ایمپالس بدنه نزولی تاییدشده نسبت به ATR بدون شدوی پایین',
      passed: isVolumeHealthyBear,
      weight: 10,
    },
    {
      name: 'اسمارت‌مانی و نقدینگی (SMC / Pullback)',
      description: recentBearishSweep ? 'شکار نقدینگی سقف تاییدشده (Buy-Side Sweep)' : nearBearishOb ? 'پولبک و ریجکت دقیق از Order Block مقاومتی' : hasPullbackToValueShort ? 'پولبک سالم به مقاومت EMA21' : 'ریزش از گپ ارزش منصفانه نزولی (FVG)',
      passed: hasBearishSmc || (hasPullbackToValueShort && rangePos40 >= 0.24 && rangePos40 <= 0.76),
      weight: 10,
    },
    {
      name: 'هم‌سویی تایم‌فریم‌های بالاتر (MTF + 1H)',
      description: `روند 5M: ${tf5mTrend} | 15M: ${tf15mTrend} | 1H: ${tf1hTrend}`,
      passed: tf5mTrend === 'BEARISH' && tf15mTrend === 'BEARISH' && tf1hTrend !== 'BULLISH',
      weight: 12,
    },
  ];

  const totalBuyWeight = buyFactors.reduce((acc, f) => acc + f.weight, 0);
  const totalSellWeight = sellFactors.reduce((acc, f) => acc + f.weight, 0);

  const buyRawScore = buyFactors.filter(f => f.passed).reduce((acc, f) => acc + f.weight, 0);
  const sellRawScore = sellFactors.filter(f => f.passed).reduce((acc, f) => acc + f.weight, 0);

  // Normalized 0..97 score with mild chop penalty when regime is borderline
  const regimePenalty = !isStrongTrendRegime ? 4 : 0;
  const buyScore = Math.max(0, Math.min(97, Math.round((buyRawScore / totalBuyWeight) * 100) - regimePenalty));
  const sellScore = Math.max(0, Math.min(97, Math.round((sellRawScore / totalSellWeight) * 100) - regimePenalty));

  let signalType: SignalType = 'WAIT_CHOPPY';
  let confluenceFactors = buyScore >= sellScore ? buyFactors : sellFactors;
  let finalScore = Math.max(buyScore, sellScore);
  let marketRegime: ScalpSignal['marketRegime'] = isChoppyMarket ? 'RANGING_CHOPPY' : 'TRENDING';
  let rejectionReasonFa: string | undefined;

  // Strict Institutional Anti-Loss Thresholds (Ultra-Precision Sniper Mode)
  const SNIPER_ENTRY_THRESHOLD = 84;
  const STRONG_THRESHOLD = 91;
  const MIN_SCORE_LEAD = 24;
  const buyPassedCount = buyFactors.filter(f => f.passed).length;
  const sellPassedCount = sellFactors.filter(f => f.passed).length;

  // Pre-compute realistic anti-wick Stop-Loss floors so we can also validate room-to-target
  const isHigherTf = timeframe === '15m' || timeframe === '30m' || timeframe === '1h';
  const spreadBuffer = currentPrice * 0.00025;
  const minSlFloor = FOREX_5_DECIMALS.has(pair.toUpperCase())
    ? Math.max(atr * 2.1, isHigherTf ? 0.0016 : 0.0010)
    : FOREX_3_DECIMALS.has(pair.toUpperCase())
      ? Math.max(atr * 2.1, isHigherTf ? 0.22 : 0.14)
      : pair.toUpperCase() === 'XAUUSD'
        ? Math.max(atr * 2.1, isHigherTf ? 5.5 : 3.2)
        : Math.max(atr * 2.1, currentPrice * (isHigherTf ? 0.0060 : 0.0032));

  const recentLow12 = Math.min(...closedHistory.slice(-12).map(c => c.low));
  const recentHigh12 = Math.max(...closedHistory.slice(-12).map(c => c.high));
  const maxSlCap = Math.max(atr * 3.4, minSlFloor * 1.65);
  const longSlDist = Math.min(maxSlCap, Math.max(Math.max(0, currentPrice - recentLow12) + atr * 0.55, minSlFloor));
  const shortSlDist = Math.min(maxSlCap, Math.max(Math.max(0, recentHigh12 - currentPrice) + atr * 0.55, minSlFloor));

  if (isNewsTrap) {
    signalType = 'HIGH_RISK_NEWS';
    finalScore = 18;
    marketRegime = 'VOLATILE_NEWS';
    rejectionReasonFa = 'توقف خودکار برای جلوگیری از تله نوسان و اسلیپیج اخبار داغ';
  } else if (isChoppyMarket || isDeadVolatility) {
    signalType = 'WAIT_CHOPPY';
    marketRegime = 'RANGING_CHOPPY';
    finalScore = Math.min(62, Math.max(buyScore, sellScore));
    rejectionReasonFa = `فیلتر ضدضرر فعال: بازار در حالت رنج/فرسایشی است (ADX=${adxData.adx} | Chop=${chopIndex}) و احتمال استاپ‌هانت بالاست.`;
  } else if (buyScore >= SNIPER_ENTRY_THRESHOLD && buyScore >= sellScore + MIN_SCORE_LEAD && buyPassedCount >= 6) {
    // Hard Directional Integrity Lock (never buy into drops, red live candles, rejection wicks, climax spikes, overextension, missing pullback, S/R walls, or opposing HTF/1H/4H)
    const isActivelyDropping =
      closedCandle.close <= closedCandle.open ||
      liveCandle.close < liveCandle.open ||
      liveCandle.close < closedCandle.open ||
      closedCandle.close < prevClosedCandle.close;
    const isBelowTrendEma = currentPrice < indicators.ema21 || closedCandle.close <= indicators.ema9 || !isEmaStrongBullish || !isEma21Rising;
    const isCounterHigherTf =
      tf5mTrend !== 'BULLISH' ||
      tf15mTrend !== 'BULLISH' ||
      tf1hTrend === 'BEARISH' ||
      tf4hTrend === 'BEARISH' ||
      Boolean(ext1h && ext1h.length >= 35 && tf1hTrend !== 'BULLISH');
    const missingCoreConfirm = !isPriceStrictlyAboveVwap || !isMacdBullish;
    const roomToWall = structuralWallHi - currentPrice;
    const tooCloseToResistance =
      ((hi40 - currentPrice) < atr * 0.65 && rangePos40 > 0.80) ||
      roomToWall < longSlDist * 0.68;

    if (isBullishOverextended) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: قیمت در ناحیه اشباع/جهش بیش‌ازحد است (جلوگیری از خرید در سقف).';
    } else if (isClimaxCandle || isTinyDoji) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: کندل اخیر اسپایک هیجانی یا دوجی بی‌قدرت است؛ صبر برای پولبک سالم.';
    } else if (hasBearishRejectionWick) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: شدوی برگشتی فروشندگان در سقف کندل قبلی دیده شد؛ خرید مسدود شد.';
    } else if (isActivelyDropping) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: کندل اخیر و کندل زنده تایید صعودی ندارند؛ ورود خرید خلاف مومنتوم مسدود شد.';
    } else if (isBelowTrendEma || missingCoreConfirm) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: آرایش کامل EMA/VWAP/MACD صعودی هنوز تایید نشده است.';
    } else if (!hasPullbackToValueLong && !recentBullishSweep) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: قیمت بدون پولبک به ناحیه ارزش EMA21 است؛ ورود در میانه موج مسدود شد.';
    } else if (tooCloseToResistance) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: فضای کافی تا مقاومت پیش‌رو برای رسیدن به TP1 وجود ندارد؛ خرید در زیر سقف مسدود شد.';
    } else if (isCounterHigherTf) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: روند تایم‌فریم‌های 5M، 15M، 1H یا 4H با خرید هم‌راستا نیست.';
    } else {
      signalType = (buyScore >= STRONG_THRESHOLD && buyPassedCount >= 7 && tf5mTrend === 'BULLISH' && tf15mTrend === 'BULLISH' && (tf1hTrend === 'BULLISH' || !ext1h || ext1h.length < 35))
        ? 'STRONG_BUY'
        : 'BUY';
      confluenceFactors = buyFactors;
      finalScore = buyScore;
      marketRegime = recentBullishSweep ? 'REVERSAL_SWEEP' : 'TRENDING';
    }
  } else if (sellScore >= SNIPER_ENTRY_THRESHOLD && sellScore >= buyScore + MIN_SCORE_LEAD && sellPassedCount >= 6) {
    // Hard Directional Integrity Lock (never sell into pumps, green live candles, rejection hammers, climax dumps, oversold bottoms, missing pullback, S/R walls, or opposing HTF/1H/4H)
    const isActivelyRising =
      closedCandle.close >= closedCandle.open ||
      liveCandle.close > liveCandle.open ||
      liveCandle.close > closedCandle.open ||
      closedCandle.close > prevClosedCandle.close;
    const isAboveTrendEma = currentPrice > indicators.ema21 || closedCandle.close >= indicators.ema9 || !isEmaStrongBearish || !isEma21Falling;
    const isCounterHigherTf =
      tf5mTrend !== 'BEARISH' ||
      tf15mTrend !== 'BEARISH' ||
      tf1hTrend === 'BULLISH' ||
      tf4hTrend === 'BULLISH' ||
      Boolean(ext1h && ext1h.length >= 35 && tf1hTrend !== 'BEARISH');
    const missingCoreConfirm = !isPriceStrictlyBelowVwap || !isMacdBearish;
    const roomToWall = currentPrice - structuralWallLo;
    const tooCloseToSupport =
      ((currentPrice - lo40) < atr * 0.65 && rangePos40 < 0.20) ||
      roomToWall < shortSlDist * 0.68;

    if (isBearishOverextended) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: قیمت در ناحیه اشباع فروش/ریزش شدید است (جلوگیری از فروش در کف).';
    } else if (isClimaxCandle || isTinyDoji) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: کندل اخیر ریزش هیجانی یا دوجی بی‌قدرت است؛ صبر برای پولبک سالم.';
    } else if (hasBullishRejectionWick) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: شدوی برگشتی خریداران در کف کندل قبلی دیده شد؛ فروش مسدود شد.';
    } else if (isActivelyRising) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: کندل اخیر و کندل زنده تثبیت نزولی ندارند؛ ورود فروش خلاف مومنتوم مسدود شد.';
    } else if (isAboveTrendEma || missingCoreConfirm) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: آرایش کامل EMA/VWAP/MACD نزولی هنوز تایید نشده است.';
    } else if (!hasPullbackToValueShort && !recentBearishSweep) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: قیمت بدون پولبک به مقاومت EMA21 است؛ ورود در میانه ریزش مسدود شد.';
    } else if (tooCloseToSupport) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: فضای کافی تا حمایت کف پیش‌رو برای رسیدن به TP1 وجود ندارد؛ فروش روی کف مسدود شد.';
    } else if (isCounterHigherTf) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: روند تایم‌فریم‌های 5M، 15M، 1H یا 4H با فروش هم‌راستا نیست.';
    } else {
      signalType = (sellScore >= STRONG_THRESHOLD && sellPassedCount >= 7 && tf5mTrend === 'BEARISH' && tf15mTrend === 'BEARISH' && (tf1hTrend === 'BEARISH' || !ext1h || ext1h.length < 35))
        ? 'STRONG_SELL'
        : 'SELL';
      confluenceFactors = sellFactors;
      finalScore = sellScore;
      marketRegime = recentBearishSweep ? 'REVERSAL_SWEEP' : 'TRENDING';
    }
  } else {
    signalType = 'WAIT_CHOPPY';
    finalScore = Math.max(buyScore, sellScore);
    rejectionReasonFa = finalScore >= 60
      ? `ضریب اطمینان (${finalScore}٪) هنوز به حد نصاب فوق‌دقیق (${SNIPER_ENTRY_THRESHOLD}٪) نرسیده است — در انتظار تاییدیه نهایی.`
      : 'عدم هم‌گرایی کافی اندیکاتورها — صبر برای ستاپ مطمئن جهت حفظ سرمایه.';
  }

  const entryPrice = roundPrice(currentPrice);
  const entryRange: [number, number] = [roundPrice(currentPrice - spreadBuffer), roundPrice(currentPrice + spreadBuffer)];
  let stopLoss = entryPrice;
  let tp1 = entryPrice;
  let tp2 = entryPrice;
  let tp3 = entryPrice;

  if (signalType === 'STRONG_BUY' || signalType === 'BUY') {
    stopLoss = roundPrice(currentPrice - longSlDist);
    tp1 = roundPrice(currentPrice + longSlDist * 1.05);
    tp2 = roundPrice(currentPrice + longSlDist * 2.0);
    tp3 = roundPrice(currentPrice + longSlDist * 3.0);
  } else if (signalType === 'STRONG_SELL' || signalType === 'SELL') {
    stopLoss = roundPrice(currentPrice + shortSlDist);
    tp1 = roundPrice(currentPrice - shortSlDist * 1.05);
    tp2 = roundPrice(currentPrice - shortSlDist * 2.0);
    tp3 = roundPrice(currentPrice - shortSlDist * 3.0);
  } else {
    stopLoss = roundPrice(currentPrice - minSlFloor);
    tp1 = roundPrice(currentPrice + minSlFloor * 1.05);
    tp2 = roundPrice(currentPrice + minSlFloor * 2.0);
    tp3 = roundPrice(currentPrice + minSlFloor * 3.0);
  }

  const slDelta = Math.abs(entryPrice - stopLoss);
  const tp1Delta = Math.abs(tp1 - entryPrice);
  const rrRatio = slDelta > 0 ? Number((tp1Delta / slDelta).toFixed(2)) : 1.05;

  // Strict Capital Management Calculator
  const riskAmountUsd = (riskSettings.accountBalance * (riskSettings.riskPercentagePerTrade / 100));
  const slPercent = entryPrice > 0 ? slDelta / entryPrice : 0.002;
  const recommendedPositionSizeUsd = slPercent > 0 ? (riskAmountUsd / slPercent) : 100;
  const recommendedPositionUnits = entryPrice > 0 ? recommendedPositionSizeUsd / entryPrice : 0;

  const maxLeverageSafe = Math.min(
    riskSettings.leverage,
    Math.max(1, Math.floor(1 / (Math.max(0.001, slPercent) * 3)))
  );

  const riskScoreLevel = isNewsTrap ? 'CRITICAL' : (finalScore >= 86 ? 'LOW' : finalScore >= 78 ? 'MEDIUM' : 'HIGH');

  // AI Summary generation (proper currency formatting for Forex vs Crypto/Gold)
  let aiPersian = '';
  let aiEnglish = '';

  const bullishSetupTitle = recentBullishSweep ? 'شکار نقدینگی کف (ICT Sell-Side Sweep)' : nearBullishOb ? 'واکنش به Order Block صعودی موسسات' : nearBullishFvg ? 'پرکردن FVG و پرتاب صعودی' : isEmaStrongBullish ? 'همگرایی کامل ترند صعودی EMA + MTF' : 'جهش تاییدشده از حمایت ارزش';
  const bearishSetupTitle = recentBearishSweep ? 'شکار نقدینگی سقف (ICT Buy-Side Sweep)' : nearBearishOb ? 'ریجکت از Order Block نزولی موسسات' : nearBearishFvg ? 'ریزش از FVG مقاومت' : isEmaStrongBearish ? 'همگرایی کامل روند نزولی EMA + MTF' : 'ریزش تاییدشده از مقاومت ارزش';

  if (signalType === 'STRONG_BUY' || signalType === 'BUY') {
    aiPersian = `سیگنال خرید ${signalType === 'STRONG_BUY' ? 'فوق‌دقیق' : 'تاییدشده'} بر پایه «${bullishSetupTitle}» با ضریب اطمینان ${finalScore}٪ و قدرت روند ADX=${adxData.adx}. ورود ایمن در ${fmtDisplay(entryPrice)} با حد ضرر ساختاریافته ${fmtDisplay(stopLoss)} و تارگت اول ${fmtDisplay(tp1)} (نسبت سود به ضرر ۱ به ${rrRatio}).`;
    aiEnglish = `High-precision ${signalType} (${finalScore}% score, ADX=${adxData.adx}) triggered by ${bullishSetupTitle}. Entry at ${fmtDisplay(entryPrice)}, SL ${fmtDisplay(stopLoss)}, TP1 ${fmtDisplay(tp1)} (R:R 1:${rrRatio}).`;
  } else if (signalType === 'STRONG_SELL' || signalType === 'SELL') {
    aiPersian = `سیگنال فروش ${signalType === 'STRONG_SELL' ? 'فوق‌دقیق' : 'تاییدشده'} بر پایه «${bearishSetupTitle}» با ضریب اطمینان ${finalScore}٪ و قدرت روند ADX=${adxData.adx}. ورود ایمن در ${fmtDisplay(entryPrice)} با حد ضرر ساختاریافته ${fmtDisplay(stopLoss)} و تارگت اول ${fmtDisplay(tp1)} (نسبت سود به ضرر ۱ به ${rrRatio}).`;
    aiEnglish = `High-precision ${signalType} (${finalScore}% score, ADX=${adxData.adx}) triggered by ${bearishSetupTitle}. Entry at ${fmtDisplay(entryPrice)}, SL ${fmtDisplay(stopLoss)}, TP1 ${fmtDisplay(tp1)} (R:R 1:${rrRatio}).`;
  } else if (signalType === 'HIGH_RISK_NEWS') {
    aiPersian = `هشدار تله نوسانی اخبار! با توجه به انتشار خبر داغ با درجه اهمیت بالا، ورود متوقف شد تا سرمایه در برابر اسپایک و اسلیپیج محافظت شود.`;
    aiEnglish = `High-Impact News Volatility Warning! Signal paused to prevent slippage traps and whipsaws.`;
  } else {
    aiPersian = rejectionReasonFa || `بازار در وضعیت انتظار (ضریب ${finalScore}٪). فیلتر حفاظتی ربات تا تشکیل ستاپ با اطمینان بالای ${SNIPER_ENTRY_THRESHOLD}٪ از ورود جلوگیری می‌کند.`;
    aiEnglish = `Capital preservation mode (${finalScore}% confluence). Waiting for >= ${SNIPER_ENTRY_THRESHOLD}% verified trend setup.`;
  }

  return {
    id: `sig_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    pair,
    timeframe,
    type: signalType,
    timestamp: Date.now(),
    currentPrice,
    entryPrice,
    entryRange,
    stopLoss,
    tp1,
    tp2,
    tp3,
    riskRewardRatio: rrRatio,
    confluenceScore: finalScore,
    confluenceFactors,
    multiTimeframeStatus: {
      tf1m: isEmaBullish ? 'BULLISH' : isEmaBearish ? 'BEARISH' : 'NEUTRAL',
      tf5m: tf5mTrend,
      tf15m: tf15mTrend,
      aligned:
        (isEmaBullish && tf5mTrend === 'BULLISH' && tf15mTrend === 'BULLISH' && tf1hTrend !== 'BEARISH') ||
        (isEmaBearish && tf5mTrend === 'BEARISH' && tf15mTrend === 'BEARISH' && tf1hTrend !== 'BULLISH'),
    },
    newsFilterStatus: {
      safeToTrade: !isNewsTrap,
      warningMessage: isNewsTrap ? breakingHighImpactNews?.titleFa || breakingHighImpactNews?.title : undefined,
      sentimentScore: Math.round(averageSentiment),
    },
    capitalRiskAdvice: {
      recommendedPositionSize: Number(recommendedPositionUnits.toFixed(4)),
      maxLossUsd: Number(riskAmountUsd.toFixed(2)),
      suggestedLeverage: maxLeverageSafe,
      liquidationBufferPercent: Number((slPercent * 100 * 2.5).toFixed(2)),
      riskScore: riskScoreLevel,
    },
    aiAnalysisPersian: aiPersian,
    aiAnalysisEnglish: aiEnglish,
    status: 'ACTIVE',
    marketRegime,
    rejectionReasonFa,
  };
}

function createNeutralSignal(pair: string, price: number, riskSettings: RiskManagementSettings, reason: string, timeframe: Timeframe = '1m'): ScalpSignal {
  const precision = getPairPrecision(pair, price);
  const roundPrice = (val: number) => Number(val.toFixed(precision));
  return {
    id: `sig_neutral_${Date.now()}`,
    pair,
    timeframe,
    type: 'WAIT_CHOPPY',
    timestamp: Date.now(),
    currentPrice: roundPrice(price),
    entryPrice: roundPrice(price),
    entryRange: [roundPrice(price * 0.9995), roundPrice(price * 1.0005)],
    stopLoss: roundPrice(price * 0.992),
    tp1: roundPrice(price * 1.01),
    tp2: roundPrice(price * 1.02),
    tp3: roundPrice(price * 1.03),
    riskRewardRatio: 1.5,
    confluenceScore: 40,
    confluenceFactors: [],
    multiTimeframeStatus: { tf1m: 'NEUTRAL', tf5m: 'NEUTRAL', tf15m: 'NEUTRAL', aligned: false },
    newsFilterStatus: { safeToTrade: true, sentimentScore: 0 },
    capitalRiskAdvice: {
      recommendedPositionSize: 0,
      maxLossUsd: 0,
      suggestedLeverage: 1,
      liquidationBufferPercent: 10,
      riskScore: 'MEDIUM',
    },
    aiAnalysisPersian: reason,
    aiAnalysisEnglish: reason,
    status: 'ACTIVE',
    marketRegime: 'RANGING_CHOPPY',
    rejectionReasonFa: reason,
  };
}
