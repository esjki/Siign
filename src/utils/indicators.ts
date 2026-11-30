import { Candle, TechnicalIndicators } from '../types';

export function calculateEMA(data: number[], period: number): number[] {
  if (data.length === 0) return [];
  const k = 2 / (period + 1);
  const ema: number[] = [];
  
  // Initial SMA for first period
  let initialSum = 0;
  const initialPeriod = Math.min(period, data.length);
  for (let i = 0; i < initialPeriod; i++) {
    initialSum += data[i];
  }
  let currentEma = initialSum / initialPeriod;
  
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      ema.push(data[i]);
    } else if (i === period - 1) {
      ema.push(currentEma);
    } else {
      currentEma = data[i] * k + currentEma * (1 - k);
      ema.push(currentEma);
    }
  }
  return ema;
}

export function calculateRSI(closes: number[], period: number = 14): number[] {
  if (closes.length <= period) return closes.map(() => 50);
  const rsi: number[] = [];
  const gains: number[] = [];
  const losses: number[] = [];

  for (let i = 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    gains.push(diff > 0 ? diff : 0);
    losses.push(diff < 0 ? Math.abs(diff) : 0);
  }

  let avgGain = gains.slice(0, period).reduce((a, b) => a + b, 0) / period;
  let avgLoss = losses.slice(0, period).reduce((a, b) => a + b, 0) / period;

  // First values
  for (let i = 0; i < period; i++) {
    rsi.push(50);
  }

  const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  rsi.push(100 - (100 / (1 + rs)));

  for (let i = period; i < gains.length; i++) {
    avgGain = (avgGain * (period - 1) + gains[i]) / period;
    avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
    const currentRs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    const currentRsi = 100 - (100 / (1 + currentRs));
    rsi.push(Math.max(0, Math.min(100, currentRsi)));
  }

  return rsi;
}

export function calculateVWAP(candles: Candle[]): number[] {
  let cumulativeTypicalPriceVolume = 0;
  let cumulativeVolume = 0;
  const vwap: number[] = [];

  for (const c of candles) {
    const typicalPrice = (c.high + c.low + c.close) / 3;
    cumulativeTypicalPriceVolume += typicalPrice * c.volume;
    cumulativeVolume += c.volume;

    if (cumulativeVolume === 0) {
      vwap.push(typicalPrice);
    } else {
      vwap.push(cumulativeTypicalPriceVolume / cumulativeVolume);
    }
  }
  return vwap;
}

export function calculateMACD(closes: number[]): { macd: number[]; signal: number[]; histogram: number[] } {
  const ema12 = calculateEMA(closes, 12);
  const ema26 = calculateEMA(closes, 26);
  const macdLine: number[] = [];

  for (let i = 0; i < closes.length; i++) {
    macdLine.push(ema12[i] - ema26[i]);
  }

  const signalLine = calculateEMA(macdLine, 9);
  const histogram: number[] = [];

  for (let i = 0; i < closes.length; i++) {
    histogram.push(macdLine[i] - signalLine[i]);
  }

  return { macd: macdLine, signal: signalLine, histogram };
}

export function calculateBollingerBands(closes: number[], period: number = 20, multiplier: number = 2): {
  upper: number[];
  middle: number[];
  lower: number[];
  bandwidth: number[];
} {
  const middle = calculateEMA(closes, period);
  const upper: number[] = [];
  const lower: number[] = [];
  const bandwidth: number[] = [];

  for (let i = 0; i < closes.length; i++) {
    if (i < period - 1) {
      upper.push(closes[i]);
      lower.push(closes[i]);
      bandwidth.push(0);
      continue;
    }

    const slice = closes.slice(i - period + 1, i + 1);
    const mean = slice.reduce((a, b) => a + b, 0) / period;
    const variance = slice.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / period;
    const stdDev = Math.sqrt(variance);

    const up = middle[i] + multiplier * stdDev;
    const low = middle[i] - multiplier * stdDev;
    upper.push(up);
    lower.push(low);
    bandwidth.push(middle[i] !== 0 ? ((up - low) / middle[i]) * 100 : 0);
  }

  return { upper, middle, lower, bandwidth };
}

export function calculateStochastic(candles: Candle[], period: number = 14, smoothK: number = 3, smoothD: number = 3): {
  k: number[];
  d: number[];
} {
  const rawK: number[] = [];

  for (let i = 0; i < candles.length; i++) {
    if (i < period - 1) {
      rawK.push(50);
      continue;
    }
    const slice = candles.slice(i - period + 1, i + 1);
    const highestHigh = Math.max(...slice.map(c => c.high));
    const lowestLow = Math.min(...slice.map(c => c.low));
    const currentClose = candles[i].close;

    if (highestHigh === lowestLow) {
      rawK.push(50);
    } else {
      rawK.push(((currentClose - lowestLow) / (highestHigh - lowestLow)) * 100);
    }
  }

  const k = calculateEMA(rawK, smoothK);
  const d = calculateEMA(k, smoothD);

  return { k, d };
}

export function calculateATR(candles: Candle[], period: number = 14): number[] {
  if (candles.length === 0) return [];
  const trueRanges: number[] = [];

  for (let i = 0; i < candles.length; i++) {
    if (i === 0) {
      trueRanges.push(candles[i].high - candles[i].low);
      continue;
    }
    const high = candles[i].high;
    const low = candles[i].low;
    const prevClose = candles[i - 1].close;

    const tr = Math.max(
      high - low,
      Math.abs(high - prevClose),
      Math.abs(low - prevClose)
    );
    trueRanges.push(tr);
  }

  return calculateEMA(trueRanges, period);
}

export function detectSmartMoneyConcepts(candles: Candle[]) {
  const orderBlocks: TechnicalIndicators['orderBlocks'] = [];
  const fairValueGaps: TechnicalIndicators['fairValueGaps'] = [];
  const liquiditySweeps: TechnicalIndicators['liquiditySweeps'] = [];

  if (candles.length < 5) return { orderBlocks, fairValueGaps, liquiditySweeps };

  // Detect FVGs (3-candle patterns)
  for (let i = 2; i < candles.length; i++) {
    const c1 = candles[i - 2];
    const c3 = candles[i];

    // Bullish FVG: Low of candle 3 is higher than High of candle 1
    if (c3.low > c1.high) {
      fairValueGaps.push({
        type: 'BULLISH',
        top: c3.low,
        bottom: c1.high,
        time: candles[i - 1].time,
      });
    }
    // Bearish FVG: High of candle 3 is lower than Low of candle 1
    else if (c3.high < c1.low) {
      fairValueGaps.push({
        type: 'BEARISH',
        top: c1.low,
        bottom: c3.high,
        time: candles[i - 1].time,
      });
    }
  }

  // Detect Order Blocks (Last opposing candle before an impulsive move)
  for (let i = 3; i < candles.length; i++) {
    const cPrev = candles[i - 1];
    const cCurr = candles[i];
    const bodyCurr = Math.abs(cCurr.close - cCurr.open);
    const bodyPrev = Math.abs(cPrev.close - cPrev.open);

    // Bullish OB: Bearish candle followed by strong bullish expansion
    if (cPrev.close < cPrev.open && cCurr.close > cCurr.open && bodyCurr > bodyPrev * 1.8) {
      orderBlocks.push({
        type: 'BULLISH',
        high: cPrev.high,
        low: cPrev.low,
        time: cPrev.time,
      });
    }
    // Bearish OB: Bullish candle followed by strong bearish displacement
    else if (cPrev.close > cPrev.open && cCurr.close < cCurr.open && bodyCurr > bodyPrev * 1.8) {
      orderBlocks.push({
        type: 'BEARISH',
        high: cPrev.high,
        low: cPrev.low,
        time: cPrev.time,
      });
    }
  }

  // Detect Liquidity Sweeps
  for (let i = 5; i < candles.length; i++) {
    const prevHighs = Math.max(...candles.slice(i - 5, i - 1).map(c => c.high));
    const prevLows = Math.min(...candles.slice(i - 5, i - 1).map(c => c.low));
    const curr = candles[i];

    // Buy-side sweep: Wicks above previous swing high but closes back below
    if (curr.high > prevHighs && curr.close < prevHighs) {
      liquiditySweeps.push({
        type: 'BUY_SIDE',
        price: curr.high,
        time: curr.time,
      });
    }
    // Sell-side sweep: Wicks below previous swing low but closes back above
    if (curr.low < prevLows && curr.close > prevLows) {
      liquiditySweeps.push({
        type: 'SELL_SIDE',
        price: curr.low,
        time: curr.time,
      });
    }
  }

  return {
    orderBlocks: orderBlocks.slice(-6),
    fairValueGaps: fairValueGaps.slice(-6),
    liquiditySweeps: liquiditySweeps.slice(-6),
  };
}

export interface IndicatorSeries {
  ema9: number[];
  ema21: number[];
  ema50: number[];
  ema200: number[];
  vwap: number[];
  rsi: number[];
  bollinger: {
    upper: number[];
    middle: number[];
    lower: number[];
    bandwidth: number[];
  };
  orderBlocks: TechnicalIndicators['orderBlocks'];
  fairValueGaps: TechnicalIndicators['fairValueGaps'];
  liquiditySweeps: TechnicalIndicators['liquiditySweeps'];
  current: TechnicalIndicators;
}

export function computeIndicatorSeries(candles: Candle[]): IndicatorSeries {
  if (candles.length === 0) {
    const emptyCurrent: TechnicalIndicators = {
      ema9: 0, ema21: 0, ema50: 0, ema200: 0, vwap: 0, rsi: 50, stochK: 50, stochD: 50,
      macd: { macd: 0, signal: 0, histogram: 0 },
      bollinger: { upper: 0, middle: 0, lower: 0, bandwidth: 0 },
      atr: 0, orderBlocks: [], fairValueGaps: [], liquiditySweeps: []
    };
    return {
      ema9: [], ema21: [], ema50: [], ema200: [], vwap: [], rsi: [],
      bollinger: { upper: [], middle: [], lower: [], bandwidth: [] },
      orderBlocks: [], fairValueGaps: [], liquiditySweeps: [],
      current: emptyCurrent
    };
  }

  const closes = candles.map(c => c.close);
  const ema9Arr = calculateEMA(closes, 9);
  const ema21Arr = calculateEMA(closes, 21);
  const ema50Arr = calculateEMA(closes, 50);
  const ema200Arr = calculateEMA(closes, 200);
  const vwapArr = calculateVWAP(candles);
  const rsiArr = calculateRSI(closes, 14);
  const stoch = calculateStochastic(candles);
  const macdData = calculateMACD(closes);
  const bollingerData = calculateBollingerBands(closes);
  const atrArr = calculateATR(candles, 14);
  const smc = detectSmartMoneyConcepts(candles);

  const lastIdx = candles.length - 1;

  const current: TechnicalIndicators = {
    ema9: ema9Arr[lastIdx] ?? (closes[lastIdx] || 0),
    ema21: ema21Arr[lastIdx] ?? (closes[lastIdx] || 0),
    ema50: ema50Arr[lastIdx] ?? (closes[lastIdx] || 0),
    ema200: ema200Arr[lastIdx] ?? (closes[lastIdx] || 0),
    vwap: vwapArr[lastIdx] ?? (closes[lastIdx] || 0),
    rsi: rsiArr[lastIdx] ?? 50,
    stochK: stoch.k[lastIdx] ?? 50,
    stochD: stoch.d[lastIdx] ?? 50,
    macd: {
      macd: macdData.macd[lastIdx] ?? 0,
      signal: macdData.signal[lastIdx] ?? 0,
      histogram: macdData.histogram[lastIdx] ?? 0,
    },
    bollinger: {
      upper: bollingerData.upper[lastIdx] ?? (closes[lastIdx] || 0),
      middle: bollingerData.middle[lastIdx] ?? (closes[lastIdx] || 0),
      lower: bollingerData.lower[lastIdx] ?? (closes[lastIdx] || 0),
      bandwidth: bollingerData.bandwidth[lastIdx] ?? 0,
    },
    atr: atrArr[lastIdx] ?? (closes[lastIdx] * 0.001),
    orderBlocks: smc.orderBlocks,
    fairValueGaps: smc.fairValueGaps,
    liquiditySweeps: smc.liquiditySweeps,
  };

  return {
    ema9: ema9Arr,
    ema21: ema21Arr,
    ema50: ema50Arr,
    ema200: ema200Arr,
    vwap: vwapArr,
    rsi: rsiArr,
    bollinger: bollingerData,
    orderBlocks: smc.orderBlocks,
    fairValueGaps: smc.fairValueGaps,
    liquiditySweeps: smc.liquiditySweeps,
    current,
  };
}

export function computeAllIndicators(candles: Candle[]): TechnicalIndicators {
  return computeIndicatorSeries(candles).current;
}

export function calculateADX(candles: Candle[], period: number = 14): { adx: number; plusDI: number; minusDI: number } {
  if (candles.length < period * 2) {
    return { adx: 20, plusDI: 20, minusDI: 20 };
  }

  const trList: number[] = [];
  const plusDmList: number[] = [];
  const minusDmList: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const curr = candles[i];
    const prev = candles[i - 1];
    const upMove = curr.high - prev.high;
    const downMove = prev.low - curr.low;

    plusDmList.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDmList.push(downMove > upMove && downMove > 0 ? downMove : 0);

    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low - prev.close)
    );
    trList.push(tr);
  }

  const smoothedTr = calculateEMA(trList, period);
  const smoothedPlusDm = calculateEMA(plusDmList, period);
  const smoothedMinusDm = calculateEMA(minusDmList, period);

  const dxList: number[] = [];
  let lastPlusDI = 0;
  let lastMinusDI = 0;

  for (let i = 0; i < smoothedTr.length; i++) {
    const trVal = smoothedTr[i] || 1e-9;
    const pDi = (smoothedPlusDm[i] / trVal) * 100;
    const mDi = (smoothedMinusDm[i] / trVal) * 100;
    lastPlusDI = pDi;
    lastMinusDI = mDi;
    const sum = pDi + mDi;
    dxList.push(sum > 0 ? (Math.abs(pDi - mDi) / sum) * 100 : 0);
  }

  const adxSeries = calculateEMA(dxList, period);
  const adx = adxSeries[adxSeries.length - 1] ?? 20;

  return {
    adx: Number(adx.toFixed(2)),
    plusDI: Number(lastPlusDI.toFixed(2)),
    minusDI: Number(lastMinusDI.toFixed(2)),
  };
}

export function calculateChoppiness(candles: Candle[], period: number = 14): number {
  if (candles.length < period + 1) return 50;
  const slice = candles.slice(-(period + 1));

  let trSum = 0;
  let highestHigh = -Infinity;
  let lowestLow = Infinity;

  for (let i = 1; i < slice.length; i++) {
    const curr = slice[i];
    const prev = slice[i - 1];
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low - prev.close)
    );
    trSum += tr;
    if (curr.high > highestHigh) highestHigh = curr.high;
    if (curr.low < lowestLow) lowestLow = curr.low;
  }

  const range = highestHigh - lowestLow;
  if (range <= 0 || trSum <= 0) return 100;

  const chop = (100 * Math.log10(trSum / range)) / Math.log10(period);
  return Number(Math.max(0, Math.min(100, chop)).toFixed(2));
}

export function aggregateCandles(candles: Candle[], factor: number): Candle[] {
  if (factor <= 1 || candles.length < factor) return candles;
  const aggregated: Candle[] = [];
  // Align from the end so the most recent block includes the latest candles
  const remainder = candles.length % factor;
  for (let i = remainder; i + factor <= candles.length; i += factor) {
    const chunk = candles.slice(i, i + factor);
    aggregated.push({
      time: chunk[0].time,
      open: chunk[0].open,
      high: Math.max(...chunk.map(c => c.high)),
      low: Math.min(...chunk.map(c => c.low)),
      close: chunk[chunk.length - 1].close,
      volume: chunk.reduce((acc, c) => acc + c.volume, 0),
    });
  }
  return aggregated;
}

