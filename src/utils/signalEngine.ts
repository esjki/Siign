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

  // Separate confirmed closed candles from the still-forming live candle to prevent wick fakeouts
  const liveCandle = candles[candles.length - 1];
  const closedCandle = candles[candles.length - 2];
  const prevClosedCandle = candles[candles.length - 3];
  const currentPrice = liveCandle.close;

  const closedHistory = candles.slice(0, -1);
  const closedIndicators = computeAllIndicators(closedHistory);
  const indicators = computeAllIndicators(candles);

  // Market Regime & Trend-Strength Diagnostics (Anti-Chop Shield)
  const adxData = calculateADX(closedHistory, 14);
  const chopIndex = calculateChoppiness(closedHistory, 14);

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

  // Strict directional VWAP confirmation (no overlap between buy & sell)
  const isPriceStrictlyAboveVwap = closedCandle.close > closedIndicators.vwap && currentPrice > indicators.vwap;
  const isPriceStrictlyBelowVwap = closedCandle.close < closedIndicators.vwap && currentPrice < indicators.vwap;

  // 2. Momentum & Oscillators (Strict AND gates instead of loose OR)
  const isRsiHealthyBull = indicators.rsi >= 49 && indicators.rsi <= 73;
  const isRsiOversoldBounce = closedIndicators.rsi < 42 && closedCandle.close > closedCandle.open && indicators.rsi > closedIndicators.rsi;
  const isRsiHealthyBear = indicators.rsi <= 51 && indicators.rsi >= 27;
  const isRsiOverboughtRejection = closedIndicators.rsi > 58 && closedCandle.close < closedCandle.open && indicators.rsi < closedIndicators.rsi;

  const isMacdBullish = indicators.macd.histogram > 0 && indicators.macd.macd > indicators.macd.signal;
  const isMacdBearish = indicators.macd.histogram < 0 && indicators.macd.macd < indicators.macd.signal;

  // 3. Stochastics + Directional Movement (DI+ vs DI-)
  const isStochBullish = indicators.stochK > indicators.stochD && (indicators.stochK < 85 || adxData.adx >= 20);
  const isStochOversoldTurn = indicators.stochK < 38 && indicators.stochK > indicators.stochD;
  const isDiBullish = adxData.plusDI > adxData.minusDI;

  const isStochBearish = indicators.stochK < indicators.stochD && (indicators.stochK > 15 || adxData.adx >= 20);
  const isStochOverboughtTurn = indicators.stochK > 62 && indicators.stochK < indicators.stochD;
  const isDiBearish = adxData.minusDI > adxData.plusDI;

  // 4. Volume & Closed-Candle Price Action Confirmation
  const avgVolume = closedHistory.slice(-20).reduce((a, c) => a + c.volume, 0) / 20;
  const isVolumeHealthy = closedCandle.volume >= avgVolume * 1.0 || liveCandle.volume >= avgVolume * 1.05;
  const isVolumeSurge = closedCandle.volume > avgVolume * 1.35 || liveCandle.volume > avgVolume * 1.45;

  // Closed-candle Price Action (prevents entering before candle confirms)
  const closedBody = Math.abs(closedCandle.close - closedCandle.open);
  const closedRange = Math.max(1e-9, closedCandle.high - closedCandle.low);
  const closedUpperWick = closedCandle.high - Math.max(closedCandle.open, closedCandle.close);
  const closedLowerWick = Math.min(closedCandle.open, closedCandle.close) - closedCandle.low;

  const isBullishHammer = closedLowerWick > closedBody * 1.4 && closedCandle.close >= (closedCandle.high + closedCandle.low) / 2;
  const isBearishPinBar = closedUpperWick > closedBody * 1.4 && closedCandle.close <= (closedCandle.high + closedCandle.low) / 2;
  const isBullishEngulfing = closedCandle.close > closedCandle.open && prevClosedCandle.close < prevClosedCandle.open && closedCandle.close > prevClosedCandle.open;
  const isBearishEngulfing = closedCandle.close < closedCandle.open && prevClosedCandle.close > prevClosedCandle.open && closedCandle.close < prevClosedCandle.open;
  const isCleanBullishCandle = closedCandle.close > closedCandle.open && (closedBody / closedRange) >= 0.40 && liveCandle.close >= closedCandle.low;
  const isCleanBearishCandle = closedCandle.close < closedCandle.open && (closedBody / closedRange) >= 0.40 && liveCandle.close <= closedCandle.high;

  // 5. Smart Money Concept / Liquidity Sweeps
  const recentBullishSweep = indicators.liquiditySweeps.some(s => s.type === 'SELL_SIDE' && (Date.now() - s.time) < 15 * 60 * 1000);
  const recentBearishSweep = indicators.liquiditySweeps.some(s => s.type === 'BUY_SIDE' && (Date.now() - s.time) < 15 * 60 * 1000);
  const nearBullishOb = indicators.orderBlocks.some(ob => ob.type === 'BULLISH' && Math.abs(currentPrice - ob.high) / currentPrice < 0.004);
  const nearBearishOb = indicators.orderBlocks.some(ob => ob.type === 'BEARISH' && Math.abs(currentPrice - ob.low) / currentPrice < 0.004);
  const nearBullishFvg = indicators.fairValueGaps.some(fvg => fvg.type === 'BULLISH' && currentPrice >= fvg.bottom && currentPrice <= fvg.top * 1.002);
  const nearBearishFvg = indicators.fairValueGaps.some(fvg => fvg.type === 'BEARISH' && currentPrice <= fvg.top && currentPrice >= fvg.bottom * 0.998);
  const hasBullishSmc = recentBullishSweep || nearBullishOb || nearBullishFvg;
  const hasBearishSmc = recentBearishSweep || nearBearishOb || nearBearishFvg;

  // 6. True Multi-Timeframe OHLCV Trend Aggregation (5m & 15m)
  const candles5m = aggregateCandles(closedHistory, 5);
  const candles15m = aggregateCandles(closedHistory, 15);

  let tf5mTrend: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
  if (candles5m.length >= 6) {
    const closes5m = candles5m.map(c => c.close);
    const ema5_5m = calculateEMA(closes5m, 5);
    const ema12_5m = calculateEMA(closes5m, 12);
    const last5m = closes5m[closes5m.length - 1];
    const e5 = ema5_5m[ema5_5m.length - 1];
    const e12 = ema12_5m[ema12_5m.length - 1];
    if (e5 > e12 && last5m >= e5 * 0.9995) tf5mTrend = 'BULLISH';
    else if (e5 < e12 && last5m <= e5 * 1.0005) tf5mTrend = 'BEARISH';
  } else {
    tf5mTrend = isEmaBullish ? 'BULLISH' : isEmaBearish ? 'BEARISH' : 'NEUTRAL';
  }

  let tf15mTrend: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
  if (candles15m.length >= 4) {
    const closes15m = candles15m.map(c => c.close);
    const ema3_15m = calculateEMA(closes15m, 3);
    const ema6_15m = calculateEMA(closes15m, 6);
    const e3 = ema3_15m[ema3_15m.length - 1];
    const e6 = ema6_15m[ema6_15m.length - 1];
    if (e3 > e6 && currentPrice >= indicators.ema50) tf15mTrend = 'BULLISH';
    else if (e3 < e6 && currentPrice <= indicators.ema50) tf15mTrend = 'BEARISH';
  } else {
    tf15mTrend = currentPrice > indicators.ema50 ? 'BULLISH' : currentPrice < indicators.ema50 ? 'BEARISH' : 'NEUTRAL';
  }

  // Anti-Chop & Anti-Chasing Safety Checks
  const isStrongTrendRegime = adxData.adx >= 18 && chopIndex <= 60;
  const isChoppyMarket = (chopIndex > 62 && adxData.adx < 19) || adxData.adx < 14;
  const isDeadVolatility = indicators.bollinger.bandwidth < 0.04 && !hasBullishSmc && !hasBearishSmc;
  const isBullishOverextended = (indicators.rsi > 74 || currentPrice > indicators.bollinger.upper * 1.0012) && !recentBullishSweep;
  const isBearishOverextended = (indicators.rsi < 26 || currentPrice < indicators.bollinger.lower * 0.9988) && !recentBearishSweep;

  // Build Strict Confluence Factors for Bullish (BUY)
  const buyFactors = [
    {
      name: 'همگرایی روند EMA (9/21/50)',
      description: isEmaStrongBullish ? 'آرایش صعودی کامل ۳ گانه EMA 9/21/50' : 'شیب صعودی تاییدشده EMA 9 بالای EMA 21',
      passed: isEmaBullish && (indicators.ema21 >= indicators.ema50 * 0.999 || currentPrice > indicators.ema50),
      weight: isEmaStrongBullish ? 18 : 14,
    },
    {
      name: 'تثبیت قطعی بالای VWAP',
      description: isPriceStrictlyAboveVwap ? 'کلوز کندل و قیمت لحظه‌ای بالای خط ارزش VWAP' : 'قیمت زیر محدوده VWAP و نیازمند تثبیت خریداران',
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
      passed: (isStochBullish || isStochOversoldTurn) && isDiBullish && adxData.adx >= 16,
      weight: 12,
    },
    {
      name: 'تایید کندل بسته‌شده (Price Action)',
      description: isBullishHammer ? 'چکش صعودی تاییدشده روی کندل بسته' : isBullishEngulfing ? 'کندل پوشای صعودی (Engulfing)' : 'کندل بسته قدرتمند صعودی بدون شدوی مخرب',
      passed: isBullishHammer || isBullishEngulfing || isCleanBullishCandle,
      weight: 12,
    },
    {
      name: 'تایید حجم واقعی معاملات (Volume)',
      description: isVolumeSurge ? 'جهش سنگین حجم خرید بالاتر از ۱.۳۵ برابر میانگین' : 'حجم معاملاتی بالاتر از میانگین ۲۰ کندل اخیر',
      passed: isVolumeHealthy,
      weight: 10,
    },
    {
      name: 'اسمارت‌مانی و نقدینگی (SMC / Sweep)',
      description: recentBullishSweep ? 'شکار استاپ‌های کف (Sell-Side Sweep)' : nearBullishOb ? 'برخورد به Order Block حمایتی موسسات' : 'واکنش به گپ ارزش منصفانه صعودی (FVG)',
      passed: hasBullishSmc,
      weight: 12,
    },
    {
      name: 'هم‌سویی تایم‌فریم‌های بالاتر (5M + 15M)',
      description: `روند 5M: ${tf5mTrend} | روند 15M: ${tf15mTrend}`,
      passed: tf5mTrend === 'BULLISH' && tf15mTrend !== 'BEARISH',
      weight: 16,
    },
  ];

  // Build Strict Confluence Factors for Bearish (SELL)
  const sellFactors = [
    {
      name: 'همگرایی روند EMA (9/21/50)',
      description: isEmaStrongBearish ? 'آرایش نزولی کامل ۳ گانه EMA 9/21/50' : 'شیب نزولی تاییدشده EMA 9 زیر EMA 21',
      passed: isEmaBearish && (indicators.ema21 <= indicators.ema50 * 1.001 || currentPrice < indicators.ema50),
      weight: isEmaStrongBearish ? 18 : 14,
    },
    {
      name: 'تثبیت قطعی زیر VWAP',
      description: isPriceStrictlyBelowVwap ? 'کلوز کندل و قیمت لحظه‌ای زیر خط ارزش VWAP' : 'قیمت بالای محدوده VWAP و نیازمند شکست فروشندگان',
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
      passed: (isStochBearish || isStochOverboughtTurn) && isDiBearish && adxData.adx >= 16,
      weight: 12,
    },
    {
      name: 'تایید کندل بسته‌شده (Price Action)',
      description: isBearishPinBar ? 'پین‌بار نزولی تاییدشده روی کندل بسته' : isBearishEngulfing ? 'کندل پوشای نزولی (Engulfing)' : 'کندل بسته قدرتمند نزولی با فشار فروش',
      passed: isBearishPinBar || isBearishEngulfing || isCleanBearishCandle,
      weight: 12,
    },
    {
      name: 'تایید حجم واقعی معاملات (Volume)',
      description: isVolumeSurge ? 'جهش سنگین حجم فروش بالاتر از ۱.۳۵ برابر میانگین' : 'حجم معاملاتی فعال بالاتر از میانگین ۲۰ کندل اخیر',
      passed: isVolumeHealthy,
      weight: 10,
    },
    {
      name: 'اسمارت‌مانی و نقدینگی (SMC / Sweep)',
      description: recentBearishSweep ? 'شکار استاپ‌های سقف (Buy-Side Sweep)' : nearBearishOb ? 'برخورد به Order Block مقاومتی موسسات' : 'ریجکت از گپ ارزش منصفانه نزولی (FVG)',
      passed: hasBearishSmc,
      weight: 12,
    },
    {
      name: 'هم‌سویی تایم‌فریم‌های بالاتر (5M + 15M)',
      description: `روند 5M: ${tf5mTrend} | روند 15M: ${tf15mTrend}`,
      passed: tf5mTrend === 'BEARISH' && tf15mTrend !== 'BULLISH',
      weight: 16,
    },
  ];

  const totalBuyWeight = buyFactors.reduce((acc, f) => acc + f.weight, 0);
  const totalSellWeight = sellFactors.reduce((acc, f) => acc + f.weight, 0);

  const buyRawScore = buyFactors.filter(f => f.passed).reduce((acc, f) => acc + f.weight, 0);
  const sellRawScore = sellFactors.filter(f => f.passed).reduce((acc, f) => acc + f.weight, 0);

  // Apply regime bonus/penalty cleanly
  const regimePenalty = !isStrongTrendRegime ? 4 : 0;
  const buyScore = Math.max(0, Math.min(97, Math.round((buyRawScore / totalBuyWeight) * 100) - (recentBullishSweep ? 0 : regimePenalty)));
  const sellScore = Math.max(0, Math.min(97, Math.round((sellRawScore / totalSellWeight) * 100) - (recentBearishSweep ? 0 : regimePenalty)));

  let signalType: SignalType = 'WAIT_CHOPPY';
  let confluenceFactors = buyScore >= sellScore ? buyFactors : sellFactors;
  let finalScore = Math.max(buyScore, sellScore);
  let marketRegime: ScalpSignal['marketRegime'] = isChoppyMarket ? 'RANGING_CHOPPY' : 'TRENDING';
  let rejectionReasonFa: string | undefined;

  // Strict Anti-Loss Thresholds (no more weak 54% or 58% coin-flip signals!)
  const SNIPER_ENTRY_THRESHOLD = 74;
  const STRONG_THRESHOLD = 84;
  const MIN_SCORE_LEAD = 14;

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
    // Directional Integrity Lock: never BUY against falling candles, below EMA21, or against higher TF
    const isActivelyDropping = closedCandle.close < closedCandle.open && liveCandle.close <= liveCandle.open;
    const isBelowTrendEma = currentPrice < indicators.ema21 * 0.9997 && !recentBullishSweep;
    const isCounterHigherTf = (tf5mTrend === 'BEARISH' || tf15mTrend === 'BEARISH') && !recentBullishSweep;

    if (isBullishOverextended) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: قیمت در ناحیه اشباع خرید است (جلوگیری از ورود در سقف و اصلاح ناگهانی).';
    } else if (isActivelyDropping) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: کندل‌های اخیر نزولی و در حال ریزش هستند؛ ورود خرید خلاف جهت کندل مسدود شد.';
    } else if (isBelowTrendEma) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: قیمت زیر میانگین روند EMA21 قرار دارد؛ ورود خرید خلاف روند مسدود شد.';
    } else if (isCounterHigherTf) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, buyScore);
      rejectionReasonFa = 'فیلتر ضدضرر: روند تایم‌فریم‌های 5M یا 15M نزولی است؛ ورود خرید خلاف روند مسدود شد.';
    } else {
      signalType = buyScore >= STRONG_THRESHOLD ? 'STRONG_BUY' : 'BUY';
      confluenceFactors = buyFactors;
      finalScore = buyScore;
      marketRegime = recentBullishSweep ? 'REVERSAL_SWEEP' : 'TRENDING';
    }
  } else if (sellScore >= SNIPER_ENTRY_THRESHOLD && sellScore >= buyScore + MIN_SCORE_LEAD) {
    // Directional Integrity Lock: never SELL against rising green candles, above EMA21, or against higher TF
    const isActivelyRising = closedCandle.close > closedCandle.open && liveCandle.close >= liveCandle.open;
    const isAboveTrendEma = currentPrice > indicators.ema21 * 1.0003 && !recentBearishSweep;
    const isCounterHigherTf = (tf5mTrend === 'BULLISH' || tf15mTrend === 'BULLISH') && !recentBearishSweep;

    if (isBearishOverextended) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: قیمت در ناحیه اشباع فروش است (جلوگیری از فروش در کف و برگشت سریع).';
    } else if (isActivelyRising) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(68, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: کندل‌های اخیر صعودی و در حال رشد هستند؛ ورود فروش خلاف جهت کندل مسدود شد.';
    } else if (isAboveTrendEma) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: قیمت بالای میانگین روند EMA21 قرار دارد؛ ورود فروش خلاف روند مسدود شد.';
    } else if (isCounterHigherTf) {
      signalType = 'WAIT_CHOPPY';
      finalScore = Math.min(69, sellScore);
      rejectionReasonFa = 'فیلتر ضدضرر: روند تایم‌فریم‌های 5M یا 15M صعودی است؛ ورود فروش خلاف روند مسدود شد.';
    } else {
      signalType = sellScore >= STRONG_THRESHOLD ? 'STRONG_SELL' : 'SELL';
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

  // Calculate Precision Targets & Dynamic Stop Loss (Structure + 1.45 ATR anti-wick buffer)
  const atr = Math.max(indicators.atr, currentPrice * 0.0008);
  const spreadBuffer = currentPrice * 0.00025;

  const entryPrice = roundPrice(currentPrice);
  const entryRange: [number, number] = [roundPrice(currentPrice - spreadBuffer), roundPrice(currentPrice + spreadBuffer)];
  let stopLoss = entryPrice;
  let tp1 = entryPrice;
  let tp2 = entryPrice;
  let tp3 = entryPrice;

  if (signalType === 'STRONG_BUY' || signalType === 'BUY') {
    const recentLow = Math.min(...candles.slice(-10).map(c => c.low));
    const structureDist = Math.max(0, currentPrice - recentLow) + atr * 0.35;
    // Bound SL between 1.45*ATR (anti-wick) and 2.8*ATR (anti-overwide)
    const slDist = Math.min(atr * 2.8, Math.max(structureDist, atr * 1.45));
    stopLoss = roundPrice(currentPrice - slDist);

    tp1 = roundPrice(currentPrice + slDist * 1.65);
    tp2 = roundPrice(currentPrice + slDist * 2.8);
    tp3 = roundPrice(currentPrice + slDist * 4.2);
  } else if (signalType === 'STRONG_SELL' || signalType === 'SELL') {
    const recentHigh = Math.max(...candles.slice(-10).map(c => c.high));
    const structureDist = Math.max(0, recentHigh - currentPrice) + atr * 0.35;
    const slDist = Math.min(atr * 2.8, Math.max(structureDist, atr * 1.45));
    stopLoss = roundPrice(currentPrice + slDist);

    tp1 = roundPrice(currentPrice - slDist * 1.65);
    tp2 = roundPrice(currentPrice - slDist * 2.8);
    tp3 = roundPrice(currentPrice - slDist * 4.2);
  } else {
    stopLoss = roundPrice(currentPrice - atr * 1.5);
    tp1 = roundPrice(currentPrice + atr * 2.4);
    tp2 = roundPrice(currentPrice + atr * 4.0);
    tp3 = roundPrice(currentPrice + atr * 6.0);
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

  const riskScoreLevel = isNewsTrap ? 'CRITICAL' : (finalScore >= 84 ? 'LOW' : finalScore >= 74 ? 'MEDIUM' : 'HIGH');

  // AI Summary generation
  let aiPersian = '';
  let aiEnglish = '';

  const bullishSetupTitle = recentBullishSweep ? 'شکار نقدینگی کف (ICT Sell-Side Sweep)' : nearBullishOb ? 'واکنش به Order Block صعودی موسسات' : nearBullishFvg ? 'پرکردن FVG و پرتاب صعودی' : isEmaStrongBullish ? 'همگرایی کامل ترند صعودی EMA + MTF' : 'جهش تاییدشده از حمایت ارزش';
  const bearishSetupTitle = recentBearishSweep ? 'شکار نقدینگی سقف (ICT Buy-Side Sweep)' : nearBearishOb ? 'ریجکت از Order Block نزولی موسسات' : nearBearishFvg ? 'ریزش از FVG مقاومت' : isEmaStrongBearish ? 'همگرایی کامل روند نزولی EMA + MTF' : 'ریزش تاییدشده از مقاومت ارزش';

  if (signalType === 'STRONG_BUY' || signalType === 'BUY') {
    aiPersian = `سیگنال خرید ${signalType === 'STRONG_BUY' ? 'فوق‌دقیق' : 'تاییدشده'} بر پایه «${bullishSetupTitle}» با ضریب اطمینان ${finalScore}٪ و قدرت روند ADX=${adxData.adx}. ورود ایمن در $${entryPrice} با حد ضرر ساختاریافته $${stopLoss} و تارگت اول $${tp1} (نسبت سود به ضرر ۱ به ${rrRatio}).`;
    aiEnglish = `High-precision ${signalType} (${finalScore}% score, ADX=${adxData.adx}) triggered by ${bullishSetupTitle}. Entry at $${entryPrice}, SL $${stopLoss}, TP1 $${tp1} (R:R 1:${rrRatio}).`;
  } else if (signalType === 'STRONG_SELL' || signalType === 'SELL') {
    aiPersian = `سیگنال فروش ${signalType === 'STRONG_SELL' ? 'فوق‌دقیق' : 'تاییدشده'} بر پایه «${bearishSetupTitle}» با ضریب اطمینان ${finalScore}٪ و قدرت روند ADX=${adxData.adx}. ورود ایمن در $${entryPrice} با حد ضرر ساختاریافته $${stopLoss} و تارگت اول $${tp1} (نسبت سود به ضرر ۱ به ${rrRatio}).`;
    aiEnglish = `High-precision ${signalType} (${finalScore}% score, ADX=${adxData.adx}) triggered by ${bearishSetupTitle}. Entry at $${entryPrice}, SL $${stopLoss}, TP1 $${tp1} (R:R 1:${rrRatio}).`;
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
        (isEmaBullish && tf5mTrend === 'BULLISH' && tf15mTrend !== 'BEARISH') ||
        (isEmaBearish && tf5mTrend === 'BEARISH' && tf15mTrend !== 'BULLISH'),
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
