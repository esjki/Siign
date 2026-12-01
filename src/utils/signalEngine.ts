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

export function generate1MinuteSignal(
  candles: Candle[],
  pair: string,
  riskSettings: RiskManagementSettings,
  recentNews: MarketNewsItem[] = [],
  timeframe: Timeframe = '1m'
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
    ? (closedCandle.close > closedIndicators.vwap && currentPrice > indicators.vwap)
    : (closedCandle.close > indicators.ema50 && currentPrice > indicators.ema50 && indicators.ema9 >= closedIndicators.ema9);

  const isPriceStrictlyBelowVwap = hasReliableVolume
    ? (closedCandle.close < closedIndicators.vwap && currentPrice < indicators.vwap)
    : (closedCandle.close < indicators.ema50 && currentPrice < indicators.ema50 && indicators.ema9 <= closedIndicators.ema9);

  // 2. Momentum & Oscillators (Strict AND gates instead of loose OR)
  const isRsiHealthyBull = indicators.rsi >= 50 && indicators.rsi <= 69;
  const isRsiOversoldBounce = closedIndicators.rsi < 42 && closedCandle.close > closedCandle.open && indicators.rsi > closedIndicators.rsi;
  const isRsiHealthyBear = indicators.rsi <= 50 && indicators.rsi >= 31;
  const isRsiOverboughtRejection = closedIndicators.rsi > 58 && closedCandle.close < closedCandle.open && indicators.rsi < closedIndicators.rsi;

  const isMacdBullish = indicators.macd.histogram > 0 && indicators.macd.macd > indicators.macd.signal && indicators.macd.histogram >= closedIndicators.macd.histogram * 0.85;
  const isMacdBearish = indicators.macd.histogram < 0 && indicators.macd.macd < indicators.macd.signal && indicators.macd.histogram <= closedIndicators.macd.histogram * 0.85;

  // 3. Stochastics + Directional Movement (DI+ vs DI-)
  const isStochBullish = indicators.stochK > indicators.stochD && indicators.stochK < 82;
  const isStochOversoldTurn = indicators.stochK < 36 && indicators.stochK > indicators.stochD;
  const isDiBullish = adxData.plusDI > adxData.minusDI + 2;

  const isStochBearish = indicators.stochK < indicators.stochD && indicators.stochK > 18;
  const isStochOverboughtTurn = indicators.stochK > 64 && indicators.stochK < indicators.stochD;
  const isDiBearish = adxData.minusDI > adxData.plusDI + 2;

  // 4. Closed-Candle Price Action & Volume / Impulse Confirmation
  const closedBody = Math.abs(closedCandle.close - closedCandle.open);
  const closedRange = Math.max(1e-9, closedCandle.high - closedCandle.low);
  const closedUpperWick = closedCandle.high - Math.max(closedCandle.open, closedCandle.close);
  const closedLowerWick = Math.min(closedCandle.open, closedCandle.close) - closedCandle.low;

  const avgVolume = recentClosed20.reduce((a, c) => a + c.volume, 0) / Math.max(1, recentClosed20.length);
  const isBullishImpulse = closedCandle.close > closedCandle.open && closedBody >= atr * 0.45 && closedUpperWick < closedBody * 0.65;
  const isBearishImpulse = closedCandle.close < closedCandle.open && closedBody >= atr * 0.45 && closedLowerWick < closedBody * 0.65;

  const isVolumeHealthyBull = hasReliableVolume
    ? (closedCandle.volume >= avgVolume * 1.0 || liveCandle.volume >= avgVolume * 1.05)
    : isBullishImpulse;
  const isVolumeHealthyBear = hasReliableVolume
    ? (closedCandle.volume >= avgVolume * 1.0 || liveCandle.volume >= avgVolume * 1.05)
    : isBearishImpulse;
  const isVolumeSurge = hasReliableVolume && (closedCandle.volume > avgVolume * 1.35 || liveCandle.volume > avgVolume * 1.45);

  const isBullishHammer = closedLowerWick > closedBody * 1.4 && closedUpperWick < closedBody * 0.6 && closedCandle.close >= (closedCandle.high + closedCandle.low) / 2;
  const isBearishPinBar = closedUpperWick > closedBody * 1.4 && closedLowerWick < closedBody * 0.6 && closedCandle.close <= (closedCandle.high + closedCandle.low) / 2;
  const isBullishEngulfing = closedCandle.close > closedCandle.open && prevClosedCandle.close < prevClosedCandle.open && closedCandle.close > prevClosedCandle.open && closedBody >= atr * 0.4;
  const isBearishEngulfing = closedCandle.close < closedCandle.open && prevClosedCandle.close > prevClosedCandle.open && closedCandle.close < prevClosedCandle.open && closedBody >= atr * 0.4;
  const isCleanBullishCandle = closedCandle.close > closedCandle.open && (closedBody / closedRange) >= 0.45 && closedUpperWick <= closedBody * 0.85 && liveCandle.close >= closedCandle.open;
  const isCleanBearishCandle = closedCandle.close < closedCandle.open && (closedBody / closedRange) >= 0.45 && closedLowerWick <= closedBody * 0.85 && liveCandle.close <= closedCandle.open;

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

  const nearBullishOb = indicators.orderBlocks.some(
    ob => ob.type === 'BULLISH' && currentPrice >= ob.low - atr * 0.5 && currentPrice <= ob.high + atr * 0.9 && closedCandle.close >= ob.low
  );
  const nearBearishOb = indicators.orderBlocks.some(
    ob => ob.type === 'BEARISH' && currentPrice <= ob.high + atr * 0.5 && currentPrice >= ob.low - atr * 0.9 && closedCandle.close <= ob.high
  );
  const nearBullishFvg = indicators.fairValueGaps.some(
    fvg => fvg.type === 'BULLISH' && currentPrice >= fvg.bottom - atr * 0.35 && currentPrice <= fvg.top + atr * 0.6
  );
  const nearBearishFvg = indicators.fairValueGaps.some(
    fvg => fvg.type === 'BEARISH' && currentPrice <= fvg.top + atr * 0.35 && currentPrice >= fvg.bottom - atr * 0.6
  );
  const hasBullishSmc = recentBullishSweep || nearBullishOb || nearBullishFvg;
  const hasBearishSmc = recentBearishSweep || nearBearishOb || nearBearishFvg;

  // 6. True Multi-Timeframe OHLCV Trend Aggregation (5m & 15m with slope verification)
  const candles5m = aggregateCandles(closedHistory, 5);
  const candles15m = aggregateCandles(closedHistory, 15);

  let tf5mTrend: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
  if (candles5m.length >= 8) {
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
  if (candles15m.length >= 6) {
    const closes15m = candles15m.map(c => c.close);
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

  // Anti-Chop, Anti-Chasing & Blow-off Exhaustion Safety Checks
  const isStrongTrendRegime = adxData.adx >= 18 && adxData.adx <= 56 && chopIndex <= 58;
  const isChoppyMarket = (chopIndex > 60 && adxData.adx < 20) || adxData.adx < 15;
  const isDeadVolatility = indicators.bollinger.bandwidth < (isForex ? 0.025 : 0.04) && !hasBullishSmc && !hasBearishSmc;
  const isBullishOverextended =
    indicators.rsi > 69 ||
    (currentPrice - indicators.ema21) > atr * 2.6 ||
    currentPrice > indicators.bollinger.upper;
  const isBearishOverextended =
    indicators.rsi < 31 ||
    (indicators.ema21 - currentPrice) > atr * 2.6 ||
    currentPrice < indicators.bollinger.lower;
  const hasBearishRejectionWick = closedUpperWick > closedBody * 1.15 && closedUpperWick > atr * 0.45;
  const hasBullishRejectionWick = closedLowerWick > closedBody * 1.15 && closedLowerWick > atr * 0.45;

  // Build Strict Confluence Factors for Bullish (BUY)
  const buyFactors = [
    {
      name: 'همگرایی روند EMA (9/21/50)',
      description: isEmaStrongBullish ? 'آرایش صعودی کامل ۳ گانه EMA 9/21/50' : 'شیب صعودی تاییدشده EMA 9 بالای EMA 21',
      passed: isEmaBullish && (indicators.ema21 >= indicators.ema50 || currentPrice > indicators.ema50),
      weight: isEmaStrongBullish ? 18 : 14,
    },
    {
      name: hasReliableVolume ? 'تثبیت قطعی بالای VWAP' : 'تثبیت بالای ارزش میانگین و EMA50',
      description: isPriceStrictlyAboveVwap
        ? (hasReliableVolume ? 'کلوز کندل و قیمت لحظه‌ای بالای خط ارزش VWAP' : 'کلوز کندل و قیمت بالای خط میانی EMA50 با شیب صعودی')
        : 'قیمت زیر محدوده ارزش و نیازمند تثبیت خریداران',
      passed: isPriceStrictlyAboveVwap,
      weight: 14,
    },
    {
      name: 'هم‌جهتی مومنتوم (RSI + MACD)',
      description: isRsiOversoldBounce ? 'بازگشت قوی RSI از اشباع فروش با تایید کندلی' : 'مومنتوم سالم RSI همراه با هیستوگرام صعودی MACD',
      passed: (isRsiHealthyBull && isMacdBullish) || (isRsiOversoldBounce && indicators.macd.histogram >= closedIndicators.macd.histogram),
      weight: 18,
    },
    {
      name: 'قدرت روند ADX و استوکاستیک',
      description: `ADX=${adxData.adx} | تسلط خریداران (+DI > -DI) و شیب استوکاستیک`,
      passed: (isStochBullish || isStochOversoldTurn) && isDiBullish && adxData.adx >= 18 && adxData.adx <= 56,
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
          ? 'حجم معاملاتی بالاتر از میانگین ۲۰ کندل اخیر'
          : 'ایمپالس بدنه صعودی تاییدشده نسبت به ATR بدون شدوی بالا',
      passed: isVolumeHealthyBull,
      weight: 10,
    },
    {
      name: 'اسمارت‌مانی و نقدینگی (SMC / Sweep)',
      description: recentBullishSweep ? 'شکار نقدینگی کف تاییدشده (Sell-Side Sweep)' : nearBullishOb ? 'واکنش دقیق درون Order Block حمایتی' : 'واکنش به گپ ارزش منصفانه صعودی (FVG)',
      passed: hasBullishSmc,
      weight: 10,
    },
    {
      name: 'هم‌سویی تایم‌فریم‌های بالاتر (5M + 15M)',
      description: `روند 5M: ${tf5mTrend} | روند 15M: ${tf15mTrend}`,
      passed: tf5mTrend === 'BULLISH' && tf15mTrend === 'BULLISH',
      weight: 18,
    },
  ];

  // Build Strict Confluence Factors for Bearish (SELL)
  const sellFactors = [
    {
      name: 'همگرایی روند EMA (9/21/50)',
      description: isEmaStrongBearish ? 'آرایش نزولی کامل ۳ گانه EMA 9/21/50' : 'شیب نزولی تاییدشده EMA 9 زیر EMA 21',
      passed: isEmaBearish && (indicators.ema21 <= indicators.ema50 || currentPrice < indicators.ema50),
      weight: isEmaStrongBearish ? 18 : 14,
    },
    {
      name: hasReliableVolume ? 'تثبیت قطعی زیر VWAP' : 'تثبیت زیر ارزش میانگین و EMA50',
      description: isPriceStrictlyBelowVwap
        ? (hasReliableVolume ? 'کلوز کندل و قیمت لحظه‌ای زیر خط ارزش VWAP' : 'کلوز کندل و قیمت زیر خط میانی EMA50 با شیب نزولی')
        : 'قیمت بالای محدوده ارزش و نیازمند شکست فروشندگان',
      passed: isPriceStrictlyBelowVwap,
      weight: 14,
    },
    {
      name: 'هم‌جهتی مومنتوم (RSI + MACD)',
      description: isRsiOverboughtRejection ? 'ریزش RSI از اشباع خرید با تایید کندلی' : 'مومنتوم نزولی RSI همراه با هیستوگرام منفی MACD',
      passed: (isRsiHealthyBear && isMacdBearish) || (isRsiOverboughtRejection && indicators.macd.histogram <= closedIndicators.macd.histogram),
      weight: 18,
    },
    {
      name: 'قدرت روند ADX و استوکاستیک',
      description: `ADX=${adxData.adx} | تسلط فروشندگان (-DI > +DI) و شیب استوکاستیک`,
      passed: (isStochBearish || isStochOverboughtTurn) && isDiBearish && adxData.adx >= 18 && adxData.adx <= 56,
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
          ? 'حجم معاملاتی فعال بالاتر از میانگین ۲۰ کندل اخیر'
          : 'ایمپالس بدنه نزولی تاییدشده نسبت به ATR بدون شدوی پایین',
      passed: isVolumeHealthyBear,
      weight: 10,
    },
    {
      name: 'اسمارت‌مانی و نقدینگی (SMC / Sweep)',
      description: recentBearishSweep ? 'شکار نقدینگی سقف تاییدشده (Buy-Side Sweep)' : nearBearishOb ? 'ریجکت دقیق از Order Block مقاومتی' : 'ریزش از گپ ارزش منصفانه نزولی (FVG)',
      passed: hasBearishSmc,
      weight: 10,
    },
    {
      name: 'هم‌سویی تایم‌فریم‌های بالاتر (5M + 15M)',
      description: `روند 5M: ${tf5mTrend} | روند 15M: ${tf15mTrend}`,
      passed: tf5mTrend === 'BEARISH' && tf15mTrend === 'BEARISH',
      weight: 18,
    },
  ];

  const totalBuyWeight = buyFactors.reduce((acc, f) => acc + f.weight, 0);
  const totalSellWeight = sellFactors.reduce((acc, f) => acc + f.weight, 0);

  const buyRawScore = buyFactors.filter(f => f.passed).reduce((acc, f) => acc + f.weight, 0);
  const sellRawScore = sellFactors.filter(f => f.passed).reduce((acc, f) => acc + f.weight, 0);

  // Apply regime penalty consistently (no bypasses)
  const regimePenalty = !isStrongTrendRegime ? 6 : 0;
  const buyScore = Math.max(0, Math.min(97, Math.round((buyRawScore / totalBuyWeight) * 100) - regimePenalty));
  const sellScore = Math.max(0, Math.min(97, Math.round((sellRawScore / totalSellWeight) * 100) - regimePenalty));

  let signalType: SignalType = 'WAIT_CHOPPY';
  let confluenceFactors = buyScore >= sellScore ? buyFactors : sellFactors;
  let finalScore = Math.max(buyScore, sellScore);
  let marketRegime: ScalpSignal['marketRegime'] = isChoppyMarket ? 'RANGING_CHOPPY' : 'TRENDING';
  let rejectionReasonFa: string | undefined;

  // Strict Institutional Anti-Loss Thresholds
  const SNIPER_ENTRY_THRESHOLD = 78;
  const STRONG_THRESHOLD = 86;
  const MIN_SCORE_LEAD = 18;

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
  } else if (buyScore >= SNIPER_ENTRY_THRESHOLD && buyScore >= sellScore + MIN_SCORE_LEAD) {
    // Hard Directional Integrity Lock (never buy into drops, rejection wicks, overextension, or opposing HTF)
    const isActivelyDropping = closedCandle.close <= closedCandle.open || liveCandle.close < closedCandle.open;
    const isBelowTrendEma = currentPrice < indicators.ema21;
    const isCounterHigherTf = tf5mTrend !== 'BULLISH' || tf15mTrend === 'BEARISH';

    if (isBullishOverextended) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: قیمت در ناحیه اشباع/جهش بیش‌ازحد است (جلوگیری از خرید در سقف).';
    } else if (hasBearishRejectionWick) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: شدوی برگشتی فروشندگان در سقف کندل قبلی دیده شد؛ خرید مسدود شد.';
    } else if (isActivelyDropping) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: کندل اخیر تثبیت صعودی ندارد؛ ورود خرید خلاف کندل مسدود شد.';
    } else if (isBelowTrendEma) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: قیمت زیر میانگین روند EMA21 قرار دارد؛ ورود خرید مسدود شد.';
    } else if (isCounterHigherTf) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: روند تایم‌فریم‌های 5M یا 15M با خرید هم‌راستا نیست.';
    } else {
      signalType = (buyScore >= STRONG_THRESHOLD && tf5mTrend === 'BULLISH' && tf15mTrend === 'BULLISH') ? 'STRONG_BUY' : 'BUY';
      confluenceFactors = buyFactors;
      finalScore = buyScore;
      marketRegime = recentBullishSweep ? 'REVERSAL_SWEEP' : 'TRENDING';
    }
  } else if (sellScore >= SNIPER_ENTRY_THRESHOLD && sellScore >= buyScore + MIN_SCORE_LEAD) {
    // Hard Directional Integrity Lock (never sell into pumps, rejection hammers, oversold bottoms, or opposing HTF)
    const isActivelyRising = closedCandle.close >= closedCandle.open || liveCandle.close > closedCandle.open;
    const isAboveTrendEma = currentPrice > indicators.ema21;
    const isCounterHigherTf = tf5mTrend !== 'BEARISH' || tf15mTrend === 'BULLISH';

    if (isBearishOverextended) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: قیمت در ناحیه اشباع فروش/ریزش شدید است (جلوگیری از فروش در کف).';
    } else if (hasBullishRejectionWick) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: شدوی برگشتی خریداران در کف کندل قبلی دیده شد؛ فروش مسدود شد.';
    } else if (isActivelyRising) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: کندل اخیر تثبیت نزولی ندارد؛ ورود فروش خلاف کندل مسدود شد.';
    } else if (isAboveTrendEma) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: قیمت بالای میانگین روند EMA21 قرار دارد؛ ورود فروش مسدود شد.';
    } else if (isCounterHigherTf) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: روند تایم‌فریم‌های 5M یا 15M با فروش هم‌راستا نیست.';
    } else {
      signalType = (sellScore >= STRONG_THRESHOLD && tf5mTrend === 'BEARISH' && tf15mTrend === 'BEARISH') ? 'STRONG_SELL' : 'SELL';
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

  // Calculate Precision Targets & Realistic Anti-Wick Stop Loss (prevents spread/noise stop-outs)
  const spreadBuffer = currentPrice * 0.00025;
  const minSlFloor = FOREX_5_DECIMALS.has(pair.toUpperCase())
    ? Math.max(atr * 1.85, 0.0011)
    : FOREX_3_DECIMALS.has(pair.toUpperCase())
      ? Math.max(atr * 1.85, 0.14)
      : pair.toUpperCase() === 'XAUUSD'
        ? Math.max(atr * 1.75, 2.2)
        : Math.max(atr * 1.8, currentPrice * 0.0022);

  const entryPrice = roundPrice(currentPrice);
  const entryRange: [number, number] = [roundPrice(currentPrice - spreadBuffer), roundPrice(currentPrice + spreadBuffer)];
  let stopLoss = entryPrice;
  let tp1 = entryPrice;
  let tp2 = entryPrice;
  let tp3 = entryPrice;

  if (signalType === 'STRONG_BUY' || signalType === 'BUY') {
    const recentLow = Math.min(...candles.slice(-12).map(c => c.low));
    const structureDist = Math.max(0, currentPrice - recentLow) + atr * 0.45;
    const maxSlCap = Math.max(atr * 3.4, minSlFloor * 1.45);
    const slDist = Math.min(maxSlCap, Math.max(structureDist, minSlFloor));
    stopLoss = roundPrice(currentPrice - slDist);

    tp1 = roundPrice(currentPrice + slDist * 1.65);
    tp2 = roundPrice(currentPrice + slDist * 2.75);
    tp3 = roundPrice(currentPrice + slDist * 4.0);
  } else if (signalType === 'STRONG_SELL' || signalType === 'SELL') {
    const recentHigh = Math.max(...candles.slice(-12).map(c => c.high));
    const structureDist = Math.max(0, recentHigh - currentPrice) + atr * 0.45;
    const maxSlCap = Math.max(atr * 3.4, minSlFloor * 1.45);
    const slDist = Math.min(maxSlCap, Math.max(structureDist, minSlFloor));
    stopLoss = roundPrice(currentPrice + slDist);

    tp1 = roundPrice(currentPrice - slDist * 1.65);
    tp2 = roundPrice(currentPrice - slDist * 2.75);
    tp3 = roundPrice(currentPrice - slDist * 4.0);
  } else {
    stopLoss = roundPrice(currentPrice - minSlFloor);
    tp1 = roundPrice(currentPrice + minSlFloor * 1.65);
    tp2 = roundPrice(currentPrice + minSlFloor * 2.75);
    tp3 = roundPrice(currentPrice + minSlFloor * 4.0);
  }

  const slDelta = Math.abs(entryPrice - stopLoss);
  const tp1Delta = Math.abs(tp1 - entryPrice);
  const rrRatio = slDelta > 0 ? Number((tp1Delta / slDelta).toFixed(2)) : 1.65;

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
        (isEmaBullish && tf5mTrend === 'BULLISH' && tf15mTrend === 'BULLISH') ||
        (isEmaBearish && tf5mTrend === 'BEARISH' && tf15mTrend === 'BEARISH'),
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
